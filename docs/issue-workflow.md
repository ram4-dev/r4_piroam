# Cómo se trabaja en este repo

El flujo es el de [rstack](https://github.com/ram4-dev/rstack): quién hace qué está en [`roles.md`](https://github.com/ram4-dev/rstack/blob/main/skills/issue-worker/roles.md), y qué significa cada clave, en [`perfil.md`](https://github.com/ram4-dev/rstack/blob/main/skills/issue-worker/perfil.md). Acá está solo lo propio de este repo.

## Perfil rstack

| Clave | Valor |
|---|---|
| dueño | `ram4-dev` |
| labels | trabajando `agent:running` · pregunta `agent:question` · review `agent:review` · falló `agent:failed`. No hay label de listo (`agent:ready` no existe): se toma lo que pide el dueño |
| complejidad | Sin labels. Para el `complexity` de `start`: `low`, un plugin, sin tocar lo que guarda · `medium`, varios plugins, o algo que se ve en todo Pi · `high`, algo de `riesgo alto` o un contrato entre plugins |
| preparar | [Preparar el entorno](../CONTRIBUTING.md#preparar-el-entorno): Pi Roam va **fuera** del clon |
| verificar | En la raíz, `../pi-roam/node_modules/.bin/pi-roam plugin check .` · en cada plugin que tocaste, `npm run check && npm test` · si se ve distinto, `CHROMIUM_BIN=<chromium> npm run test:browser` · en GitHub PRs, además, `npm run test:page`. [Qué plugins no los tienen](../CONTRIBUTING.md#antes-de-la-pr) |
| verificar formal | Ninguno |
| UI | 390 y 1440 px, claro y oscuro, español e inglés, con los [colores y botones de Pi](../CONTRIBUTING.md#hacer-el-cambio). Capturas en la descripción de la PR |
| auditoría de UI | `aviso` |
| chat de diseño | Desactivado: no hay `.ael/` |
| probar la PR | `gh pr checkout <PR>`, arrancar un Pi aparte con `../pi-roam/node_modules/.bin/pi-roam --pi prueba`, y con ese mismo programa `plugin install ./plugins/<plugin> --pi prueba --yes`. Al terminar, `stop --pi prueba`. Sin `--pi` ni `--dir` va al Pi `default`, que puede ser el del dueño |
| merge | `gh pr merge <PR> --squash --match-head-commit <HEAD>`, con el permiso del dueño. No hay merge queue ni auto-merge. Después del merge, la rama se borra a mano: el borrado automático está apagado y acá vale eso, aunque la skill `captain` de rstack pida activarlo |
| checks a ignorar | Ninguno. Dentro de `check`, el paso de las skills de rstack solo avisa |
| checks solo en lista | Ninguno: `check`, el único obligatorio, corre también en borrador |
| prohibido | Mover `stable` o un tag a mano · Sin permiso del dueño: [publicar una versión](../CONTRIBUTING.md#publicar-una-versión), instalar, [actualizar](#actualizar-un-pi) o aplicar plugins en el Pi que usa, y correr `evals/`, que gastan cupo |
| riesgo alto | Lo que se guarda y sus migraciones · permisos y candados de agentes · credenciales · mandar mensajes a personas · dinero y cupo de modelos |

**El CI no corre los tests de los plugins**, solo los revisa e instala en un Pi vacío. Que `check` esté verde no dice que el cambio ande: el verifier corre `verificar` entero.

## Actualizar un Pi

Mergear no actualiza ningún Pi: es otro paso, con el permiso del dueño. Conviene juntar varias PRs, porque cada actualización recarga el servidor y todas las sesiones, y [puede tirar alguna](sesiones-grandes/README.md#si-todas-las-sesiones-se-caen-a-la-vez-al-actualizar-un-plugin). Con `@stable` llega solo lo publicado; [los otros casos](../README.md#versiones).

### 0. Fijá cuál

En la máquina donde corre ese Pi y con su mismo usuario. `pi-roam list` muestra los que hay; cambiá `NOMBRE` por el suyo, o `--pi NOMBRE` por `--dir <carpeta>` si no está en la lista.

```sh
pi-roam list
roam() { pi-roam "$@" --pi NOMBRE; }
DATA=$(roam paths --json | node -p 'JSON.parse(require("fs").readFileSync(0, "utf8")).data')
roam status
```

**Frená si `roam status` no dice `running`, o si la carpeta o el puerto no son los del Pi que te pidieron.** Si sos un agente y te pidieron el Pi donde vivís, `ls -d "$DATA/workers/<id de tu sesión>"` tiene que encontrar la carpeta: si no, es otro Pi.

Todo lo que sigue usa `roam` y `$DATA`. En una terminal nueva, o en cada comando de un agente, pegá antes este bloque: sin él fallan, en vez de ir al Pi `default`.

### 1. Copiá los datos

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

Tiene que decir `quick_check: 'ok'`; a los 5 minutos se corta. Son datos privados. **No cubre** los de cada sesión (`$DATA/workers/`) ni los archivos que un plugin guarda aparte, como las imágenes de «Vos» o los adjuntos de Mail.

### 2. Actualizá

Mirá antes qué sesiones trabajan, y dejá terminar las que estén por hacerlo.

```sh
roam plugin check-updates
roam plugin update git:github.com/ram4-dev/rstack-pi-roam-plugins && echo BIEN
roam plugin sources
```

- **Sin `check-updates` podés quedar en un commit viejo:** `update` instala lo que encontró la última búsqueda, que corre una vez por día.
- **Tiene que decir `BIEN`, sin `not rolled out yet`,** y `sources`, el último commit de `stable`, o de `main` si no nombra una versión. `sources` solo no alcanza: lo muestra aunque no haya cargado.
- **Después, mirá las sesiones que trabajaban** y retomá las caídas. Probá en la página lo que cambió.

**Con las herramientas de un agente** (`pi__control__plugins`), solo se actualiza el Pi donde vive: usalas si el paso 0 lo confirmó. Son `check_updates`, `update` y `sources`. `update` pide el campo `source` tal como lo da `sources`, sin `@stable`, y salió bien si contesta `rollout.kind: "applied"` y ningún `failed` con algo adentro.

### Volver atrás

Lo hace el dueño, o alguien desde fuera de ese Pi, porque hay que pararlo. Pegá el paso 0, poné en `COPIA` la ruta de la copia y seguí. Si lo maneja un servicio del sistema, paralo y arrancalo con él; si usaba un puerto propio, `roam start --port <el de roam status>`.

```sh
roam stop
mv "$DATA/server/store.sqlite" "$DATA/server/store.sqlite.nueva"
rm -f "$DATA/server/store.sqlite-wal" "$DATA/server/store.sqlite-shm"
cp "$COPIA" "$DATA/server/store.sqlite"
roam start
roam plugin sources
```

Vuelven los plugins y los datos del servidor de ese momento, y se pierde lo que se guardó después. Lo que la copia no cubre queda como está.
