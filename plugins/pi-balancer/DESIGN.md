# Balancer: diseño

El uso está en el [README](README.md). Acá, cómo le deja un worktree a cada sesión y por qué así.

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

**Se actualiza por apertura:** pregunta a GitHub la rama principal y baja solo lo que falta. En cada máquina y repo va de a una; crear el worktree va en paralelo. Entre dos Pi en la misma máquina alcanza con los candados de git, reintentando: uno propio podría quedar puesto después de un corte.

## Cuándo se crea

La sesión abre como siempre, en su carpeta vacía, y el worktree se hace aparte. El primer pedido al modelo lo espera hasta un minuto. Si no llegó, el agente lee que todavía se está haciendo y recibe un mensaje al terminar.

**Aparece entero o no aparece.** Se arma al lado y se mueve a la carpeta de la sesión, que tiene que seguir vacía. Si algo falla, queda vacía. La rama se crea al lado, antes de mover: **mover la carpeta es lo último que se hace**, y solo entra si está vacía. Un intento viejo que siga vivo no puede cambiarle la rama ni los archivos a una carpeta donde alguien ya trabajó. Lo que se cortó se retoma, también después de reiniciar Pi.

**Todo final se lee de la carpeta.** El commit, la rama y el estado salen de mirarla, nunca de lo que se quiso poner. Vale también si un intento anterior la dejó puesta y se perdió su respuesta, y al agotarse los intentos. Sin poder mirar, el estado es `unknown`. Antes de decir que quedó vacía, se marca que no se intenta más, y un intento que siguiera corriendo allá lo ve y no pone nada. Al agente se le dice en qué rama y commit estaba la carpeta y, aparte, qué se pidió. De dónde salió se dice solo si lo hizo ese mismo intento.

**Lo que puede quedar suelto:** un corte justo entre crear la rama y ponerla en su worktree, dos comandos seguidos, deja en el clon base una rama sin uso, en el commit de partida. La próxima se llama `-2`.

## Git

- **Credenciales:** las que ya usa git en esa máquina. HTTPS si tiene con qué, si no SSH. Nunca pregunta, y no copia ni muestra nada.
- **Rama:** `agent/issue-N-nombre-corto`; sin issue, `agent/nombre-corto-` y el final del id de la sesión. Si ya existe, ahí o en GitHub, sigue con `-2`: nunca la pisa.
- **Un verifier,** o quien pida un `commit` o una `pr`, queda en ese commit y sin rama.
- **Git LFS:** baja los archivos si la máquina lo tiene; si no, avisa. **Submódulos:** avisa y no los baja, porque git no deja sacar sin forzar un worktree que los tiene.
- **Nunca** escribe en la configuración de git de la persona ni corre sus hooks.

## El registro

En la base del Pi, una fila por sesión: sesión, máquina, carpeta, clon, repo, rama, commit de partida, rama principal, PR y quién creó la carpeta. Se publica como `Worktrees`, versión 1, en `contract.server.ts`. El plugin que lo lea tiene que pedir `ram4.balancer` en su `requires`: sin quien sirve un registro, el que lo lee espera para siempre. No se borra al borrar la sesión: la carpeta sigue en el disco y la limpieza (#171) la necesita. La PR la avisa Collies cuando la sesión la abre; si no, sale de la rama. El balanceador no borra carpetas ni ramas de nadie.

## Apagarlo

**De fábrica, encendido:** solo actúa cuando el pedido nombra un repo, y sin eso el agente clona lo mismo a mano. Se apaga para todo el Pi en Ajustes, o en un pedido con `worktree: false`. Quien pide una `folder` se queda con la suya.
