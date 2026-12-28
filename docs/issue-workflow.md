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

Mergear no actualiza ningún Pi. Uno instalado con `@stable` recibe lo nuevo recién cuando se publica una versión; [los otros casos](../README.md#versiones). Lo hace el dueño, o un agente con su permiso, y conviene juntar varias PRs: cada actualización recarga el servidor y todas las sesiones, y [puede tirar alguna](sesiones-grandes/README.md#si-todas-las-sesiones-se-caen-a-la-vez-al-actualizar-un-plugin).

1. **Esperá un buen momento.** Mirá qué sesiones trabajan y dejá terminar las que estén por hacerlo.
2. **Guardá una copia de los datos** si alguna PR cambia lo que se guarda: un plugin viejo no abre lo que guardó uno nuevo. **Un agente que vive en ese Pi nunca lo para:** se apagaría a sí mismo y a todas las sesiones, y nadie lo volvería a arrancar. La base del servidor se copia con Pi andando, con el Node de Pi y su mismo usuario. `pi-roam paths` dice cuál es la carpeta `data`:

   ```sh
   umask 077
   node --input-type=module - <data>/server/store.sqlite <copia>.sqlite <<'JS'
   import { backup, DatabaseSync } from "node:sqlite";
   const [from, to] = process.argv.slice(2);
   await backup(new DatabaseSync(from, { readOnly: true }), to);
   console.log(new DatabaseSync(to, { readOnly: true }).prepare("PRAGMA quick_check").get());
   JS
   ```

   Tiene que decir `quick_check: 'ok'`. Va fuera del repo: son datos privados. **No cubre** los datos de cada sesión (`<data>/workers/<sesión>/store.sqlite`) ni los archivos que un plugin guarda aparte, como las imágenes de «Vos» o los adjuntos de Mail. Si hace falta copiar todo con Pi parado, lo hace el dueño, o alguien desde fuera de ese Pi, y lo arranca antes del paso 3.
3. **Buscá primero:** `pi-roam plugin check-updates`. `update` instala lo que encontró la última búsqueda, que corre sola una vez por día: sin este paso puede dejarte en un commit viejo.
4. **Actualizá:** `pi-roam plugin update <fuente>`, con la fuente tal como la nombra `pi-roam plugin sources`. Tiene que terminar en 0 y sin `not rolled out yet`. Si no, la versión nueva no está andando en todos lados, aunque el paso 5 la muestre: leé el motivo antes de seguir.
5. **Comprobá el commit que corre** con `pi-roam plugin sources --json`: tiene que ser el último de `stable`, o el de `main` si la fuente no nombra una versión. Solo dice qué se instaló, no que haya cargado: valen los dos pasos juntos.
6. **Mirá las sesiones que trabajaban.** Una que quedó fallida o caída se retoma. Probá también lo que cambió, en la página.

Un agente tiene las mismas operaciones en `pi__control__plugins`: `check_updates`, `update` y `sources`.
