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
| prohibido | Mover `stable` o un tag a mano · Sin permiso del dueño: [publicar una versión](../CONTRIBUTING.md#publicar-una-versión), instalar, actualizar o aplicar plugins en el Pi que usa, y correr `evals/`, que gastan cupo |
| riesgo alto | Lo que se guarda y sus migraciones · permisos y candados de agentes · credenciales · mandar mensajes a personas · dinero y cupo de modelos |

**El CI no corre los tests de los plugins**, solo los revisa e instala en un Pi vacío. Que `check` esté verde no dice que el cambio ande: el verifier corre `verificar` entero.

Mergear no actualiza ningún Pi. Actualizar el del dueño es otro paso: pide su permiso y un respaldo de sus datos antes. [Los pasos](actualizar-un-pi.md).
