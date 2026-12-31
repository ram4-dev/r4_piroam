# Balancer: diseño

El uso está en el [README](README.md). Acá, cómo le deja el repo a cada sesión y por qué así.

## El clon base

Uno por repo y por máquina, en la carpeta de datos de Pi de esa máquina, al lado de `scratch`: `ram4.balancer/repos/<owner>/<nombre>.git`. Es un clon sin archivos de trabajo (bare), que nadie abre para trabajar. No busca ni toca clones que ya estén en la máquina.

**Entero, sin `--filter=blob:none`.** Medido con django/django en una máquina Linux de 8 GB, solo la rama principal:

| | Hasta poder trabajar | Disco |
| --- | --- | --- |
| Clonar entero, como hoy, cada sesión | 22 a 27 s | 373 MB |
| Primera sesión, base entero | 22 a 23 s | 244 MB + 74 por worktree |
| Primera sesión, base parcial | 8 a 9,5 s | 63 MB + 74 por worktree |
| Las siguientes, con cualquiera | 1 a 1,4 s | 74 MB |

El parcial gana unos 14 segundos una sola vez. Después `git log -p -200` tarda 24 s en vez de 0,3, y `git blame` de un archivo pasa los 2 minutos en vez de 0,6 s: baja cada versión de a una. Los agentes miran la historia todo el tiempo.

**Se actualiza por apertura:** pregunta a GitHub la rama principal y baja solo lo que falta. En cada máquina y repo va de a una; armar cada carpeta va en paralelo. Lo que dejó una bajada cortada se borra a la hora, si ningún programa lo tiene abierto.

**Solo crece.** Las sesiones leen sus objetos sin que él lo sepa: un `push --force` en GitHub más un `git gc --prune=now` ahí dejaba una carpeta con «bad object HEAD». Con `extensions.preciousObjects`, git se niega a borrar. También se apagan ahí `gc.auto` y `maintenance.auto`. Un git que no conoce la extensión no abriría el clon: en ese caso se saca y se dice.

## Un git propio, no un worktree

Balancer 0.4.0 hacía worktrees del clon base. Escribían todos ahí, así que una sesión podía romper a las demás, y encerrarla en su carpeta pedía convertirla. Ahora cada carpeta nace con un git propio que lee los objetos del base (`objects/info/alternates`). Medido con django: 0,6 a 1 s contra 0,6 a 0,75, y 75 MB contra 74.

- **A cambio,** lo que la sesión no subió está solo en su carpeta: quien la limpie tiene que mirarlo antes.
- **Los nombres de rama** ya no chocan en el clon. Los reparte el registro, que ve las sesiones de todas las máquinas, más las ramas que hay en GitHub en ese momento. Sin red no hay repo, así que nunca se elige a ciegas.
- **Si el clon se daña,** cada sesión se arregla sola con el programa que lleva en `.git/pi-mend`. Baja todo aparte, en `.git/pi-mend.d`, y lo comprueba ahí contra lo que la sesión necesita. Hasta que está entero no toca nada, así que una falla no tiene qué deshacer. Después entran los objetos, se corrigen las referencias a GitHub que quedarían apuntando a nada, y al final, en un solo paso, sale `alternates`. No usa `--refetch`: git se apoyaría en lo dañado, y esas mismas referencias lo hacen fallar.
- **Las que ya tenían un worktree** siguen igual: no se convierten.

## Cuándo se crea

La sesión abre como siempre, en su carpeta vacía, y el repo se arma aparte. El primer pedido al modelo lo espera hasta un minuto. Si no llegó, el agente lee que todavía se está haciendo y recibe un mensaje al terminar.

**Aparece entero o no aparece.** Se arma al lado y se mueve a la carpeta de la sesión, que tiene que seguir vacía. Si algo falla, queda vacía. La carpeta se arma al lado, en su mismo disco: **mover la carpeta es lo último que se hace**, y solo entra si está vacía. Un intento viejo que siga vivo no puede cambiarle la rama ni los archivos a una carpeta donde alguien ya trabajó. Lo que se cortó se retoma, también después de reiniciar Pi.

**Todo final se lee de la carpeta.** El commit, la rama y el estado salen de mirarla, nunca de lo que se quiso poner. Vale también si un intento anterior la dejó puesta y se perdió su respuesta, y al agotarse los intentos. Sin poder mirar, el estado es `unknown`. Antes de decir que quedó vacía, se marca que no se intenta más, y un intento que siguiera corriendo allá lo ve y no pone nada. Al agente se le dice en qué rama y commit estaba la carpeta y, aparte, qué se pidió. De dónde salió se dice solo si lo hizo ese mismo intento.

**Dos instantes que no se cierran,** y ninguno pierde trabajo. Un intento viejo frenado entre vaciar la carpeta y mover la suya puede dejar un `<sesión>.1` dentro, si alguien clona ahí justo entonces. Y una sesión que 0.4.0 estaba preparando al actualizar puede recibir `-2` y leer que la otra rama es ajena.

**El reintento** espera 2 minutos. `pi-env` mata lo que corría 30 segundos después de perder a Pi, y una máquina de Radius a los 60: el doble de lo peor. Lo que dejó un intento cortado lo borra el siguiente, o el de otra sesión.

## Git

- **Credenciales:** las que ya usa git en esa máquina. HTTPS si tiene con qué, si no SSH. Nunca pregunta, y no copia ni muestra nada.
- **Rama:** `agent/issue-N-nombre-corto`; sin issue, `agent/nombre-corto-` y el final del id de la sesión. Si ya existe, ahí o en GitHub, sigue con `-2`: nunca la pisa.
- **Un verifier,** o quien pida un `commit` o una `pr`, queda en ese commit y sin rama.
- **Git LFS:** baja los archivos si la máquina lo tiene; si no, avisa. **Submódulos:** avisa y no los baja, porque pueden ser grandes y no siempre hacen falta.
- **Nunca** escribe en la configuración de git de la persona ni corre sus hooks.

## El registro

En la base del Pi, una fila por sesión: sesión, máquina, carpeta, clon, repo, rama, commit de partida, rama principal, PR y quién creó la carpeta. Se publica como `Worktrees`, versión 1, en `contract.server.ts`. El plugin que lo lea tiene que pedir `ram4.balancer` en su `requires`: sin quien sirve un registro, el que lo lee espera para siempre. No se borra al borrar la sesión: la carpeta sigue en el disco y la limpieza (#171) la necesita. La PR la avisa Collies cuando la sesión la abre; si no, sale de la rama. El balanceador no borra carpetas ni ramas de nadie.

## Apagarlo

**De fábrica, encendido:** solo actúa cuando el pedido nombra un repo, y sin eso el agente clona lo mismo a mano. Se apaga para todo el Pi en Ajustes, o en un pedido con `worktree: false`. Quien pide una `folder` se queda con la suya.
