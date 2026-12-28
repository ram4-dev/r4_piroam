# Actualizar un Pi

Mergear no actualiza ningún Pi: es otro paso, con el permiso del dueño. Conviene juntar varias PRs, porque cada actualización recarga el servidor y todas las sesiones, y [puede tirar alguna](sesiones-grandes/README.md#si-todas-las-sesiones-se-caen-a-la-vez-al-actualizar-un-plugin). Con `@stable` llega solo lo publicado; [los otros casos](../README.md#versiones).

## 0. Fijá cuál

En la máquina donde corre ese Pi y con su mismo usuario. `pi-roam list` muestra los que hay; cambiá `NOMBRE` por el suyo, o `--pi NOMBRE` por `--dir <carpeta>` si no está en la lista.

```sh
pi-roam list
roam() { pi-roam "$@" --pi NOMBRE; }
DATA=$(roam paths --json | node -p 'JSON.parse(require("fs").readFileSync(0, "utf8")).data')
roam status
```

**Frená si `roam status` no dice `running`, o si la carpeta o el puerto no son los del Pi que te pidieron.** Si sos un agente y te pidieron el Pi donde vivís, `ls -d "$DATA/workers/<id de tu sesión>"` tiene que encontrar la carpeta: si no, es otro Pi.

Todo lo que sigue usa `roam` y `$DATA`. En una terminal nueva, o en cada comando de un agente, pegá antes este bloque: sin él fallan, en vez de ir al Pi `default`.

## 1. Copiá la base

Con Pi andando. **Un agente nunca para el Pi donde vive:** se apaga a sí mismo y nadie lo vuelve a arrancar.

```sh
COPIA="$HOME/pi-antes-$(date +%Y%m%d-%H%M%S).sqlite"
(umask 077; node --input-type=module -e '
import { backup, DatabaseSync } from "node:sqlite";
const [from, to] = process.argv.slice(1);
setTimeout(() => process.kill(process.pid, "SIGKILL"), 300_000).unref();
await backup(new DatabaseSync(from, { readOnly: true }), to, { rate: 1_000_000 });
console.log(new DatabaseSync(to, { readOnly: true }).prepare("PRAGMA quick_check").get());
' "$DATA/server/store.sqlite" "$COPIA") && echo "$COPIA"
```

Tiene que decir `quick_check: 'ok'`; a los 5 minutos se corta. Son datos privados. Es la base del servidor: **no trae** las conversaciones (`$DATA/workers/`) ni los archivos que un plugin guarda aparte, como las imágenes de «Vos» o los adjuntos de Mail.

## 2. Actualizá

Mirá antes qué sesiones trabajan, y dejá terminar las que estén por hacerlo.

```sh
roam plugin check-updates
roam plugin update git:github.com/ram4-dev/rstack-pi-roam-plugins
```

Sin `check-updates` podés quedar en un commit viejo: `update` instala lo que encontró la última búsqueda, que corre una vez por día.

Un agente puede usar `pi__control__plugins__update`, pero solo actualiza el Pi donde vive: tiene que haberlo confirmado en el paso 0. Pide el campo `source` como lo da `sources`, sin `@stable`.

## 3. Comprobá

Siempre, diga lo que diga `update`. La segunda vez contesta `nothing to update`, y la herramienta `none`, aunque la primera haya quedado a medias.

```sh
roam apply
roam status
roam plugin sources
```

Salió bien si se cumplen las tres:

- `apply` no dice `failed` en ninguna línea. Termina en 0 aunque algo falle, así que leelo.
- `status` no tiene una línea `failing`.
- `sources` muestra el último commit de `stable`, o de `main` si la fuente no nombra una versión.

**Si no salió bien,** repetir `update` no arregla nada. `roam apply` es el reintento, y alcanza si lo que falló era de afuera, como el disco lleno. Si sigue, frená y mostrale al dueño lo que dijo `apply`. Él elige:

- actualizar a un commit que lo arregle;
- apagar ese plugin, desde fuera de ese Pi: `roam restart --port <el de roam status>` y enseguida `roam plugin off <nombre>`. Sin reiniciar antes, `off` se niega;
- [volver atrás](#volver-atrás).

Reiniciar solo no lo arregla: `failing` puede desaparecer con el plugin todavía roto, hasta el próximo `apply`.

Después, mirá las sesiones que trabajaban, retomá las caídas y probá en la página lo que cambió.

## Volver atrás

Lo hace el dueño, o alguien desde fuera de ese Pi, porque hay que pararlo. **Necesita su OK, sabiendo qué se pierde:** todo lo que el servidor guardó después de la copia, y las sesiones creadas después. Pi no las conoce en la base vieja, y al arrancar borra sus conversaciones.

Por eso primero se guarda entero lo de ahora. Fijate con `du -sh "$DATA"` y `df -h "$HOME"` que entre. Pegá el paso 0, poné en `COPIA` la ruta de la copia y seguí:

```sh
AHORA="$HOME/pi-ahora-$(date +%Y%m%d-%H%M%S)"
PUERTO=$(roam status | awk '$1 == "port" { print $2 }')
[ -f "$COPIA" ] && [ -n "$PUERTO" ] && roam stop &&
	(umask 077; cp -a "$DATA" "$AHORA") && echo "Lo de ahora quedó en $AHORA" &&
	rm -f "$DATA/server/store.sqlite" "$DATA/server/store.sqlite-wal" "$DATA/server/store.sqlite-shm" &&
	cp "$COPIA" "$DATA/server/store.sqlite" &&
	roam start --port "$PUERTO"
```

Si se corta después de guardar, no lo arranques: `$AHORA` tiene todo. `roam start` muestra un enlace que deja entrar como dueño: no lo pegues en ningún lado. Si lo maneja un servicio del sistema, paralo y arrancalo con él.

Comprobá como en el paso 3, salvo el commit, que ahora es el viejo. Las sesiones de antes siguen, con su conversación como estaba. Si la versión nueva cambió lo que guardan, la vieja puede no abrirlas.

**Para deshacerlo** y recuperar las sesiones nuevas, pegá el paso 0, poné en `AHORA` la carpeta que se guardó y seguí:

```sh
PUERTO=$(roam status | awk '$1 == "port" { print $2 }')
[ -d "$AHORA/server" ] && [ -n "$PUERTO" ] && roam stop &&
	mv "$DATA" "$HOME/pi-vieja-$(date +%Y%m%d-%H%M%S)" && cp -a "$AHORA" "$DATA" &&
	roam start --port "$PUERTO"
```
