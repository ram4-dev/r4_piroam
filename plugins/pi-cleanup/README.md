# Cleanup

Las carpetas de las sesiones terminadas quedan en la máquina y llenan el disco. Este plugin muestra cuáles se podrían borrar, cuánto ocupan y por qué las demás se conservan.

**Por ahora solo muestra.** No borra, no mueve ni cambia ningún archivo, y no tiene un modo que lo haga. **Viene apagado:** se enciende en Plugins.

![La lista](docs/claro.webp)

## Uso

Abrí **Cleanup** entre las cosas de tu Pi. La lista la ven solo los dueños del Pi, porque nombra sesiones y carpetas. Ningún agente la puede leer.

| Grupo | Qué tiene |
| --- | --- |
| **Se borrarían** | Nada de lo que hay ahí se perdería |
| **Se conservarían** | Algo lo impide, y dice qué |
| **En espera** | La sesión terminó hace menos de 24 horas, o falta comprobar la carpeta |

**Cada fila es una foto del momento en que se miró la carpeta.** Las de «Se borrarían» dicen cuándo fue. **Comprobar de nuevo** vuelve a mirar todas.

## Qué pasa si algo cambia después

El plugin guarda solo lo que vio, con su hora. Qué se haría con cada carpeta lo calcula cada vez, con lo que Pi sabe en ese momento.

| Qué cambia | Qué dice la fila |
| --- | --- |
| Otra sesión, o un subagente, se muda ahí o adentro | Se conserva, enseguida |
| Se va de ahí, o de adentro | Falta comprobarla, y se mira de nuevo |
| Llega a una carpeta de más arriba, o se va | Falta comprobarla |
| Hace algo en una de más arriba, por debajo de la personal | Falta comprobarla |
| Hace algo en la carpeta personal o más arriba | No cambia: todas las carpetas están ahí adentro |
| Se crea un proyecto ahí o adentro | Se conserva, enseguida |
| La sesión se restaura | Sale de la lista. Si sus PRs ya terminaron, sigue las reglas de una sin archivar |
| Le llega un mensaje | Sale de la lista mientras trabaja. Después espera otras 24 horas y se mira de nuevo |
| Reabren su PR | Una sin archivar sale de la lista cuando GitHub lo dice, en alrededor de una hora |
| Sus commits se van de GitHub, por un push forzado o una rama borrada | Se conserva cuando GitHub lo dice, en alrededor de una hora |
| La máquina se desconecta, vuelve o es otra | Falta comprobarla |
| Pi se reinicia, o el plugin se apaga y se enciende | Falta comprobarla |
| **Alguien escribe ahí por fuera de Pi** | **No se entera** hasta que la vuelve a mirar |

**Lo que cuenta Pi también vence.** Si el plugin no puede leer las sesiones, dónde trabaja cada una, los proyectos, el archivo, las máquinas o sus propias notas, ninguna carpeta queda en «Se borrarían»: dicen que falta comprobarlas, y arriba figura qué no se pudo leer. Lo mismo si lo último que leyó tiene más de 2 minutos, en la lista de sesiones, o de 12, en lo demás. Cuando vuelve a leer todo, mira de nuevo cada carpeta.

Aunque nada cambie, mira cada carpeta cada 6 horas, de a una, y le pregunta a GitHub cada hora. Si no puede, lo que vio vence a las 8 horas, y lo que dijo GitHub, a las 2. Si la máquina o GitHub no respondieron, prueba de nuevo en una hora.

## Cuándo entra una sesión

- **Archivada** hace más de 24 horas.
- **Sin archivar, con sus PRs terminadas:** todas mergeadas o cerradas, y la sesión quieta hace más de 24 horas. Una que trabaja o espera una respuesta no entra.

Restaurarla o seguir trabajando la saca de la lista, y la espera empieza de nuevo.

El plugin anota dónde trabaja cada sesión mientras está abierta, porque Pi no lo dice de una archivada. **Las que archivaste antes de encenderlo no aparecen.** Lo anotado sobrevive a un reinicio, y al arrancar busca lo que se archivó mientras Pi estaba apagado.

## Qué carpeta se podría borrar

Solo la carpeta temporal que Pi creó para esa sesión. Tiene que cumplir todo esto:

- su ruta termina en el id de la sesión y está en la carpeta `scratch` de Pi en esa máquina;
- la ruta real, sin enlaces simbólicos, es esa misma;
- no es la raíz, la carpeta personal ni la de un proyecto, ni contiene a ninguna;
- ninguna otra sesión abierta trabaja ahí o adentro.

En cualquier otra no entra ni a mirar.

## Qué se comprueba

Un script de solo lectura corre en la máquina, en Linux o macOS, con un límite de 3 minutos. **Lo que no se puede comprobar, se conserva.**

- **Programas:** ninguno trabaja ahí ni tiene un archivo de ahí abierto.
- **Hooks y Git LFS:** un repo con hooks propios o con archivos de LFS se conserva.
- **Repos,** a cualquier profundidad: sin cambios, archivos nuevos, stashes, submódulos ni un rebase a medias.
- **Archivos ignorados:** solo pasan `node_modules`, `.next`, `.turbo`, `.vite`, `.parcel-cache`, `__pycache__`, `.pytest_cache`, `.mypy_cache` y `.ruff_cache`. Un `.env` o un `dist` la conservan.
- **Commits:** el de cada rama y el de un HEAD suelto están en GitHub, en su rama, en la principal o en una PR mergeada. También los que se trajeron de GitHub, porque allá la rama pudo borrarse o reescribirse. Con más de 2.000 ramas, o más de 40 commits por los que preguntar, se conserva. En un worktree alcanza con que estén en una rama de su repo.
- **Fuera de los repos:** ningún archivo.

**Mirar un repo no ejecuta nada de lo que diga su configuración.** Git corre sin la del usuario ni la de la máquina, y sin red. Si el repo configura filtros propios, o tiene submódulos, se conserva y no se le pregunta qué cambió.

A GitHub le pregunta Pi, con el `gh` de la máquina donde corre. Si esa cuenta no ve el repo, o el repo está en otro lado, la carpeta se conserva.

## Qué no ve

- **Los programas de otros usuarios** de la máquina, `root` incluido: el sistema no los muestra.
- **Los de tu usuario que no se dejan mirar** la conservan. No cuentan `sshd`, `ssh-agent`, `gpg-agent` y `(sd-pam)`, que nunca trabajan en una carpeta, ni `timeout`, porque sí se ve lo que ejecuta.
- **Commits que solo tiene el reflog,** de una rama borrada o reescrita.
- **La configuración propia de un repo,** en `.git/config`, y lo demás que se escriba a mano ahí adentro, salvo los hooks.
- **Otro repo que usa los objetos de esta carpeta,** hecho con `git clone --shared` o `--reference`.
- **Los worktrees que crea Pi:** se suman cuando exista su registro.
- **Una sesión sin archivar en la carpeta de un proyecto:** no se comprueba, porque esa carpeta nunca se borraría.
