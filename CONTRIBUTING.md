# Cómo contribuir

- **Encontraste un error:** abrí un [issue](https://github.com/ram4-dev/rstack-pi-roam-plugins/issues) con el plugin, tu versión de Pi Roam, qué hiciste, qué esperabas y qué pasó.
- **Es una falla de seguridad:** abrí un issue que diga solo eso, sin detalles, y seguimos en privado. Estos plugins corren con acceso a todos los datos de un Pi.
- **Un arreglo chico:** mandá la PR directamente.
- **Algo grande o un plugin nuevo:** primero un issue, para acordar la idea antes de que le dediques tiempo.

El repo es público. No subas claves, IPs, correos ni nombres de máquinas reales: tampoco en tests, capturas o issues.

## Preparar el entorno

Necesitás Node 26.15.1 o posterior. No hace falta tener Pi instalado: alcanza con su paquete, en una carpeta **fuera** del repo. Adentro no sirve, porque Pi se niega a construir un plugin que lo tenga al lado.

```sh
git clone https://github.com/TU-USUARIO/rstack-pi-roam-plugins
cd rstack-pi-roam-plugins
npm install --prefix ../pi-roam --ignore-scripts @earendil-works/pi-roam@1.11.0
```

Después instalá las dependencias del plugin que vas a tocar:

```sh
(cd plugins/pi-captains && rm -rf node_modules && npm install --ignore-scripts)
```

Y enlazá ese Pi en todos los plugins, porque algunos tests usan los de al lado:

```sh
PI="$(cd ../pi-roam/node_modules/@earendil-works && pwd)"
for p in plugins/*/; do
  mkdir -p "$p/node_modules"
  rm -rf "$p/node_modules/@earendil-works"
  ln -s "$PI" "$p/node_modules/@earendil-works"
done
```

**Para reinstalar, repetí los dos pasos tal cual.** Con el enlace puesto, `npm install` escribe dentro del Pi enlazado y lo rompe: por eso el primero borra `node_modules`. Por lo mismo, no enlaces el Pi que usás todos los días.

Si npm crea un `package-lock.json` en un plugin que no lo tenía, no lo subas.

## Hacer el cambio

- **Una rama por cambio**, y un cambio por PR.
- **Si se nota al usarlo**, subí la versión en `plugin.json` y `package.json`, sumá una línea al `CHANGELOG.md` del plugin y actualizá su README.
- **Colores y botones:** usá los de Pi (`--semantic-…` y sus componentes), así el plugin sigue el tema y la paleta de cada persona.
- **Textos de la interfaz:** en español y en inglés, en `messages.ts`. Los comentarios del código van en inglés.
- **Si cambia lo que se guarda**, sumá una versión con su migración y un test que abra lo viejo.
- **Si arreglás un error**, sumá un test que falle sin el arreglo.

## Antes de la PR

En la raíz:

```sh
../pi-roam/node_modules/.bin/pi-roam plugin check .
```

Y en el plugin que tocaste:

```sh
npm run format
npm run check
npm test
```

- Los avisos (`warning`) del primer comando no frenan nada.
- Algunas suites tardan varios minutos. Los tests que salen como `skipped` piden algo opcional, como Dovecot o un commit viejo: no hace falta que corran.
- Si cambiaste algo que se ve, corré también `CHROMIUM_BIN=/ruta/a/chromium npm run test:browser`.
- En GitHub PRs corré también `npm run test:page`.
- Side full screen solo tiene tests de navegador, Verdicts no los tiene y Working sessions no tiene `check`. Dino, Harnesses, Modelos por fecha y Recordatorios no tienen ninguno de estos scripts: ahí alcanza con el comando de la raíz.
- **Probalo también en una copia del Pi donde se va a usar:** su misma versión, sus otros plugins y sus cambios propios, con datos inventados. Con el de fábrica solo, no ves lo que choca con esos cambios. Decí en la PR en cuáles probaste.

## La memoria de Collies

Si cambiás cómo guarda o recibe sus notas un collie, medí si trabaja mejor o peor con [evals/collie-memory](evals/collie-memory/README.md). Gastan cupo de un modelo: no corren en el CI.

## Lo que RStack Factory supone del SDK

Si cambia la versión de Pi Roam, corré [pruebas/factory-sdk](pruebas/factory-sdk/README.md): mata servidores de prueba y dice si lo que la factory da por cierto sigue valiendo. El modelo es simulado. No corre en el CI ni con los tests de ningún plugin.

## La PR

El CI corre el comando de la raíz e instala todos los plugins en un Pi vacío (`node scripts/install.mjs ../pi-roam/node_modules/.bin/pi-roam`). No corre sus tests, así que contá en la descripción:

- qué cambia para quien usa el plugin;
- qué probaste y en qué versión de Pi Roam;
- qué quedó sin probar;
- si se ve distinto, una captura en claro y otra en oscuro.

Entra con el CI en verde y después de una revisión. Si trabajás con un agente, [AGENTS.md](AGENTS.md) tiene las reglas en corto, y [docs/issue-workflow.md](docs/issue-workflow.md), el flujo.

## Publicar una versión

Una versión es un tag `vX.Y.Z` sobre `main`, con todos los plugins, y la rama `stable` movida ahí. La publica el dueño cuando quiere:

```sh
node scripts/release.mjs          # qué saldría; no cambia nada
gh workflow run release.yml       # la publica
```

También con **Run workflow**, en [Actions](https://github.com/ram4-dev/rstack-pi-roam-plugins/actions/workflows/release.yml).

- **El número sale solo**, del cambio más grande entre los plugins desde la anterior: si uno pasó de 0.3.1 a 0.4.0, sube el del medio. Un plugin nuevo, también. Si ninguno cambió de versión, no sale nada.
- **Las notas son los `CHANGELOG.md`** de los plugins que cambiaron. Si a uno le falta la entrada de su versión, el CI frena la PR.
- **Un cambio incompatible**, como quitar un plugin o pasar uno de 1.x a 2.0.0, pide confirmar el número: `gh workflow run release.yml -f confirm=v2.0.0`. Mientras el repo esté en 0.x sube el del medio.
- **La `v1.0.0`** no sale sola: se pide igual, con `confirm=v1.0.0`.
- **Una versión mala se arregla con otra.** `stable` no vuelve atrás: Pi no abre con un plugin viejo lo que guardó uno nuevo. En un Pi suelto, [es el último recurso](docs/actualizar-un-pi.md#volver-a-la-copia). Revertí el cambio en una PR, subí la versión del plugin y publicá.

## Un plugin nuevo

Pi arma la base, con sus tests:

```sh
../pi-roam/node_modules/.bin/pi-roam plugin new ../pi-mi-plugin --name tu-usuario.mi-plugin --description "Qué hace."
```

Si tenés un Pi andando, también lo suma ahí. Movelo a `plugins/`, sumá su fila a la tabla del [README](README.md#plugins) y contá ahí qué resuelve.

## Licencia

Lo que aportás queda bajo la licencia [MIT](LICENSE) del repo. Si traés código, íconos o fuentes de otros, incluí su licencia. El logo de RAM4 y el collie son la marca y no entran en la MIT.
