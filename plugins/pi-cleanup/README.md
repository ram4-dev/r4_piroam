# Cleanup

Las carpetas de las sesiones terminadas quedan en la máquina y llenan el disco. Este plugin muestra cuáles se podrían borrar, cuánto ocupan y por qué las demás se conservan.

**Por ahora solo muestra.** No borra, no mueve ni cambia ningún archivo, y no tiene un modo que lo haga. **Viene apagado:** se enciende en Plugins.

![La lista](docs/claro.webp)

## Uso

Abrí **Cleanup** entre las cosas de tu Pi. La lista la ven solo los dueños del Pi, porque nombra sesiones y carpetas. Ningún agente la puede leer.

| Grupo | Qué tiene |
| --- | --- |
| **Se borrarían** | No se encontró nada que se perdería |
| **Se conservarían** | Algo lo impide, y dice qué |
| **En espera** | Todavía no pasaron sus 24 horas, o falta comprobar la carpeta |

**Cada fila es una foto del momento en que se miró la carpeta.** Las de «Se borrarían» dicen cuándo fue. **Comprobar de nuevo** vuelve a mirar las que ya esperaron.

## Cuándo entra una sesión

- **Archivada** hace más de 24 horas.
- **Sin archivar,** con todas sus PRs mergeadas o cerradas, si nadie la usó en 24 horas. Una que trabaja, espera una respuesta o alguien tiene abierta no figura.

Una archivada hace menos de 24 horas aparece en «En espera». Una sin archivar aparece cuando el plugin ya sabe que sus PRs terminaron: le pregunta a GitHub recién después de 24 horas sin uso.

El plugin anota dónde trabaja cada sesión mientras está abierta, porque Pi no lo dice de una archivada. **Las que archivaste antes de encenderlo no aparecen.** Lo anotado sobrevive a un reinicio, y al encenderlo busca las anotadas que se archivaron mientras estaba apagado.

### Qué hace que espere 24 horas de nuevo

| Señal de que alguien la quiere | Qué pasa |
| --- | --- |
| Restaurarla | Sale de la lista, y sus 24 horas empiezan de nuevo |
| Mandarle un mensaje | No figura mientras trabaja. Después, 24 horas de nuevo |
| Cambiarle el nombre, el lugar, el modelo o la carpeta | 24 horas de nuevo |
| Abrirla, si no está archivada | No figura mientras alguien la tiene abierta. Al cerrarla, vuelve como estaba |

Lo que se hizo con el plugin apagado cuenta desde que se nota.

**No se puede saber:** un mensaje escrito sin mandar, que queda en el navegador, aunque la sesión está abierta mientras tanto; y una que se archivó y se restauró con el plugin apagado. **No cuentan** fijarla ni compartirla.

## Qué pasa si algo cambia después de mirar

De cada carpeta, el plugin guarda solo lo que vio, con su hora. Qué se haría con cada carpeta lo calcula cada vez, con lo que Pi sabe en ese momento.

| Qué cambia | Qué dice la fila |
| --- | --- |
| Otra sesión, o un subagente suyo, se muda ahí o adentro | Se conserva, enseguida |
| Se va de ahí, o de adentro | Falta comprobarla, y se mira de nuevo enseguida, o después de un rato si ya se miró hace poco |
| Llega a una carpeta de más arriba, o se va | Falta comprobarla |
| Hace algo en una de más arriba, por debajo de la personal | Falta comprobarla |
| Hace algo en la carpeta personal o más arriba | No cambia: todas las carpetas están ahí adentro |
| Se crea un proyecto ahí o adentro | Se conserva, enseguida |
| Reabren su PR | Una sin archivar sale de la lista cuando GitHub lo dice: en alrededor de una hora si se borraría, y en hasta 6 si no |
| Sus commits se van de GitHub, por un push forzado o una rama borrada | Se conserva cuando GitHub lo dice, en alrededor de una hora |
| La máquina se desconecta, vuelve o es otra | Falta comprobarla. Si no responde, se conserva |
| Pi se reinicia, o el plugin se apaga y se enciende | Falta comprobarla |
| **Alguien escribe ahí por fuera de Pi** | **No se entera** hasta que la vuelve a mirar |

**Lo que cuenta Pi también vence.** Si el plugin no puede leer las sesiones, dónde trabaja cada una, los proyectos, el archivo o sus propias notas, ninguna carpeta queda en «Se borrarían», y arriba figura qué no se pudo leer. Lo mismo si lo último que leyó tiene más de 2 minutos, en la lista de sesiones, o de 12, en lo demás. Si no puede comprobar una máquina, eso vale solo para las carpetas de esa, y la nombra. Cuando vuelve a leer, mira de nuevo las carpetas que quedaron en duda.

**Entre dos miradas a la misma carpeta** espera al menos un minuto, y el doble cada vez si se repite, hasta una hora. **Comprobar de nuevo** no espera.

**Aunque nada cambie,** vuelve a mirar cada 6 horas las carpetas que ya esperaron, de a una. Si no puede, lo que vio vence a las 8 horas. Si la máquina no respondió, prueba de nuevo en una hora, o antes si Pi avisa que volvió.

## Qué carpeta se podría borrar

Solo la carpeta temporal que Pi creó para esa sesión. Tiene que cumplir todo esto:

- su ruta termina en el id de la sesión y está en la carpeta `scratch` de Pi en esa máquina;
- la ruta real, sin enlaces simbólicos, es esa misma;
- no es la raíz, la carpeta personal ni la de un proyecto, ni contiene a ninguna;
- ninguna otra sesión abierta trabaja ahí o adentro.

El worktree que Balancer le deja a una sesión está en esa misma carpeta, así que se comprueba igual. El clon del que sale está en otro lado y nunca entra.

Si por su ruta no cumple, se conserva sin mirar qué tiene. Que otra sesión o un proyecto lleguen ahí por un enlace simbólico se sabe recién al mirarla, y también la conserva.

## Qué se comprueba

Un script de solo lectura corre en la máquina, en Linux o macOS, con un límite de 3 minutos. **Lo que no se puede comprobar, se conserva.**

- **Programas:** ninguno trabaja ahí ni tiene un archivo de ahí abierto.
- **Repos,** a cualquier profundidad: sin cambios, archivos nuevos, stashes, submódulos ni un rebase a medias.
- **Lo que git guarda en `.git`:** solo pasa lo conocido. Cualquier otra referencia, archivo o carpeta la conserva, en el repo o en uno de sus worktrees. [La lista](#qué-se-conoce-de-git).
- **Archivos ignorados:** solo pasan `node_modules`, `.next`, `.turbo`, `.vite`, `.parcel-cache`, `__pycache__`, `.pytest_cache`, `.mypy_cache` y `.ruff_cache`. Un `.env` o un `dist` la conservan.
- **Commits:** el de cada rama y el de un HEAD suelto están en GitHub, en su rama, en la principal o en una PR mergeada. También los que se trajeron de GitHub, porque allá la rama pudo borrarse o reescribirse. Si un repo tiene más de 2.000 ramas, o más de 40 commits por los que preguntar, se conserva. En un worktree alcanza con que estén en una rama de su repo.
- **Fuera de los repos:** ningún archivo.

### Qué se conoce de `.git`

| | En un clon | En lo propio de cada worktree |
| --- | --- | --- |
| Referencias | Ramas, ramas remotas, tags de un commit y el HEAD. Un stash se conoce, y conserva | Solo el HEAD |
| Archivos | `HEAD`, `index`, `COMMIT_EDITMSG`, `FETCH_HEAD`, `ORIG_HEAD`, `REBASE_HEAD`, `config`, `description`, `packed-refs` y `shallow` | Los seis primeros, `commondir` y `gitdir` |
| Carpetas | `objects`, `refs`, `logs`, `worktrees`, `info` con `exclude` y `refs`, `hooks` con los ejemplos de git, y `branches` vacía | `logs`, y `refs` vacía |

Todo lo demás conserva la carpeta: un merge, un rebase o un bisect a medias, hooks propios, archivos de Git LFS, notas de git, `config.worktree`, o lo que deje ahí otro programa.

**Mirar un repo no ejecuta nada de lo que diga su configuración.** Git corre sin la del usuario ni la de la máquina, y sin red. Si el repo configura filtros propios, o tiene submódulos, se conserva y no se le pregunta qué cambió.

## Qué se le pregunta a GitHub

Pi pregunta con el `gh` de la máquina donde corre, y solo lo que puede cambiar una fila:

- **Las PRs** de una sin archivar que nadie usó en 24 horas: cada 6 horas mientras no tenga ninguna o siga abierta, o si algo de la carpeta la conserva; si no, cada hora.
- **Los commits,** solo de las que ya esperaron y no tienen otra cosa que las conserve: cada hora si están todos, y cada 6 si falta alguno. Con ellos pide las PRs recientes del repo, para mostrar el enlace.

Lo que sirve para varias carpetas del mismo repo se pregunta una vez. **Como mucho son 500 preguntas por hora** para todo el plugin; al reiniciar Pi, la cuenta empieza de cero. Al llegar al tope, lo que falta dice «Falta comprobarla» y sigue más tarde.

Lo que dijo GitHub de una carpeta que se borraría vence a las 2 horas. Si no responde, prueba de nuevo en una hora. Si la cuenta no ve el repo, o el repo no tiene un remoto en GitHub, la carpeta se conserva.

## Qué no ve

- **Los programas de otros usuarios** de la máquina, `root` incluido: el sistema no los muestra.
- **Los de tu usuario que no se dejan mirar** la conservan. No cuentan `sshd`, `ssh-agent`, `gpg-agent` y `(sd-pam)`, que nunca trabajan en una carpeta, ni `timeout`, porque sí se ve lo que ejecuta.
- **Commits que solo tiene el reflog,** `ORIG_HEAD`, `REBASE_HEAD` o `FETCH_HEAD`: de una rama borrada o reescrita, o traídos sin guardarlos en una rama.
- **Un tag que nunca se subió,** si su commit sí está en GitHub.
- **La configuración propia de un repo,** en `.git/config` e `info/exclude`.
- **Otro repo que usa los objetos de esta carpeta,** hecho con `git clone --shared` o `--reference`.
- **Una sesión sin archivar en la carpeta de un proyecto:** no se comprueba, porque esa carpeta nunca se borraría.
