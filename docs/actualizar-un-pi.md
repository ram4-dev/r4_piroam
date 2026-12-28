# Actualizar un Pi

Mergear no actualiza ningún Pi: es otro paso, con el permiso del dueño. Conviene juntar varias PRs, porque cada actualización recarga el servidor y todas las sesiones, y [puede tirar alguna](sesiones-grandes/README.md#si-todas-las-sesiones-se-caen-a-la-vez-al-actualizar-un-plugin). Con `@stable` llega solo lo publicado; [los otros casos](../README.md#versiones).

## 0. Fijá cuál

En la máquina donde corre ese Pi y con su mismo usuario. `pi-roam list` muestra los que hay; cambiá `NOMBRE` por el suyo, o `--pi NOMBRE` por `--dir <carpeta>` si no está en la lista.

```sh
pi-roam list
roam() { pi-roam "$@" --pi NOMBRE; }
NODO=
for n in "$(dirname "$(readlink -f "$(command -v pi-roam)")")/../node/bin/node" "$(command -v node)"; do
	[ -z "$NODO" ] && "$n" --input-type=module -e 'import { backup } from "node:sqlite"' 2>/dev/null && NODO=$n
done
[ -n "$NODO" ] || echo "FRENÁ: hace falta Node 26.15.1 o posterior en el PATH, el que pide Pi"
DATA=$(roam paths --json | "$NODO" -p 'JSON.parse(require("fs").readFileSync(0, "utf8")).data')
[ -n "$DATA" ] || echo "FRENÁ: no sé dónde están los datos de ese Pi"
roam status
```

`NODO` es el Node que trae Pi; si no está ahí, el de tu PATH. **Frená si algo dice `FRENÁ`, si `roam status` no dice `running`, o si la carpeta o el puerto no son los del Pi que te pidieron.** Si sos un agente y te pidieron el Pi donde vivís, `ls -d "$DATA/workers/<id de tu sesión>"` tiene que encontrar la carpeta: si no, es otro Pi.

Todo lo que sigue usa `roam`, `$NODO` y `$DATA`. En una terminal nueva, o en cada comando de un agente, pegá antes este bloque: sin él fallan, en vez de ir al Pi `default`.

## 1. Copiá la base

Con Pi andando. **Un agente nunca para el Pi donde vive:** se apaga a sí mismo y nadie lo vuelve a arrancar.

```sh
COPIA="$HOME/pi-antes-$(basename "$DATA")-$(date +%Y%m%d-%H%M%S).sqlite"
(umask 077; "$NODO" --input-type=module -e '
import { backup, DatabaseSync } from "node:sqlite";
const [from, to] = process.argv.slice(1);
setTimeout(() => process.kill(process.pid, "SIGKILL"), 300_000).unref();
await backup(new DatabaseSync(from, { readOnly: true }), to, { rate: 1_000_000 });
const copy = new DatabaseSync(to, { readOnly: true });
const tables = copy.prepare("SELECT count(*) AS n FROM sqlite_master").get().n;
const check = copy.prepare("PRAGMA quick_check").get().quick_check;
if (check !== "ok" || tables === 0) throw new Error(`la copia no sirve: ${check}, ${tables} tablas`);
' "$DATA/server/store.sqlite" "$COPIA") && rm -f "$COPIA-shm" "$COPIA-wal" && echo "COPIA BUENA: $COPIA" || echo "SIN COPIA: no sigas"
```

Tiene que decir `COPIA BUENA`: que el archivo exista no alcanza. A los 5 minutos se corta. Si dice `SIN COPIA`, borrá el `pi-antes-….sqlite` que haya quedado a medias, y su `.sqlite-journal`. Son datos privados. Es la base del servidor: **no trae** las conversaciones (`$DATA/workers/`) ni los archivos que un plugin guarda aparte, como las imágenes de «Vos» o los adjuntos de Mail.

## 2. Actualizá

Mirá antes qué sesiones trabajan, y dejá terminar las que estén por hacerlo.

```sh
roam plugin check-updates
roam plugin update git:github.com/ram4-dev/rstack-pi-roam-plugins
```

Sin `check-updates` podés quedar en un commit viejo: `update` instala lo que encontró la última búsqueda, que corre una vez por día.

Un agente puede usar `pi__control__plugins__update`, pero solo actualiza el Pi donde vive: tiene que haberlo confirmado en el paso 0. Pide el campo `source` como lo da `sources`, sin `@stable`.

## 3. Comprobá

Siempre, diga lo que diga `update`. Si la primera vez instaló la versión nueva y algo no cargó, la segunda contesta `nothing to update`, y la herramienta `none`.

```sh
roam apply
roam status
roam plugin sources
git ls-remote https://github.com/ram4-dev/rstack-pi-roam-plugins stable main
```

Salió bien si se cumplen las tres:

- `apply` termina en `applied` y no dice `failed` en ninguna línea. Puede salir con 0 aunque un plugin falle; si se corta, sale con 1 y dice `stopped at its … step`.
- `status` no tiene una línea `failing`.
- `sources` muestra el mismo commit que `git ls-remote`: la línea de `stable` si la fuente termina en `@stable`, o la de `main` si no nombra una versión. `sources` da los primeros 7 caracteres.

**Si no salió bien,** mirá qué commit muestra `sources`:

- **Sigue en el viejo:** la versión nueva no se llegó a bajar o a instalar, por ejemplo sin red o sin permiso para escribir. `apply` no lo arregla, aunque diga `applied`. Resolvé lo que dijo el paso 2 y repetilo.
- **Ya está en el nuevo y algo dice `failed`, `failing` o `stopped`:** se instaló y no cargó. Repetir el paso 2 no lo arregla. El reintento es `roam apply`, y alcanza si la causa era de afuera y ya se resolvió.

Si el reintento falla igual, frená y mostrale al dueño lo que dijo. Con el plugin instalado y roto, él elige:

- actualizar a un commit que lo arregle;
- apagar ese plugin, desde fuera de ese Pi: `roam restart` y enseguida `roam plugin off <nombre>`. Sin reiniciar antes, `off` puede negarse. `restart` solo conserva el puerto y las direcciones con que arrancó; hasta Pi Roam 1.11 no: ahí sumale su `--port`.

Reiniciar solo no lo arregla: `failing` puede desaparecer con el plugin todavía roto, hasta el próximo `apply`.

Después, mirá las sesiones que trabajaban, retomá las caídas y probá en la página lo que cambió.

## Volver a la copia

Es el último recurso, y lo hace el dueño, con Pi parado. Un agente no lo hace.

**Sin la base entera en su lugar, no arranques Pi:** si falta, arranca vacío, como uno nuevo, y borra todas las conversaciones. Volver a poner la base después no las trae.

Por eso, **guardar aparte la carpeta de datos entera es obligatorio,** con Pi parado y antes de cambiar nada. Si es un enlace, la carpeta real, no el enlace.

Aunque salga bien:

- **Las sesiones creadas después de la copia se pierden.** La base vieja no las conoce, y Pi borra sus conversaciones al arrancar.
- **Las automatizaciones pueden quedar paradas** hasta que alguien toque **Que corran acá**.
