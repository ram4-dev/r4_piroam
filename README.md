# rstack-pi-roam-plugins

Los plugins de [Pi Roam](https://pi.dev/roam) que usamos para desarrollar con [rstack](https://github.com/ram4-dev/rstack): agentes que dirigen a otros, en qué máquina corre cada sesión, PRs, automatizaciones y la barra lateral.

![Un collie dirige un rebaño de sesiones: a la izquierda, sus ovejas; en el medio, el chat; a la derecha, los issues](docs/un-collie.webp)

![«Vos», de noche: el campo con el collie y sus ovejas, y lo que te espera](docs/vos.webp)

Así se ven con Glass look y RAM4 look encendidos.

[![12 plugins para Pi Roam. Ver el video, dura 1:15](docs/video.webp)](https://github.com/ram4-dev/rstack-pi-roam-plugins/releases/download/video/rstack-pi-roam-plugins.mp4)

El botón descarga el video (24 MB). Es de cuando eran 12, con el aspecto anterior.

## Plugins

Necesitan Pi Roam 1.10.0 o posterior.

| Plugin | Qué hace |
| --- | --- |
| [Collies](plugins/pi-captains/README.md) | Agentes de larga vida que dirigen un rebaño de sesiones y siguen el trabajo como issues |
| [Verdicts](plugins/pi-verdicts/README.md) | El veredicto del verifier, como check obligatorio en GitHub |
| [Balancer](plugins/pi-balancer/README.md) | Elige en qué máquina se abre cada sesión, y si ninguna tiene lugar la deja en cola. Lee la config de rstack |
| [Automations](plugins/pi-automations/README.md) | Mensajes y sesiones que arrancan solos, a una hora o cada tanto |
| [GitHub PRs](plugins/pi-github-prs/README.md) | Leer, revisar y mergear una PR al lado del chat |
| [Harnesses](plugins/pi-antigravity/README.md) | Usar Claude Code, Codex, OpenCode o Antigravity en una sesión de Pi |
| [Workspaces](plugins/pi-workspaces/README.md) | Varios espacios en un Pi, cada uno con sus collies y sesiones |
| [Dictado](plugins/pi-dictado/README.md) | Hablar en vez de escribir: lo transcribe Hex en una máquina tuya y nunca se envía solo. **Viene apagado** |
| [Limits](plugins/pi-limits/README.md) | Los límites de uso de cada cuenta con un proveedor de modelos, siempre arriba, y los tokens y el costo que hay detrás |
| [Machine usage](plugins/pi-machine-usage/README.md) | La CPU, la memoria y el disco de cada máquina conectada, en vivo en la barra, con un gráfico chico |
| [Working sessions](plugins/pi-working-sessions/README.md) | Las sesiones que están trabajando, juntas en la barra |
| [Side full screen](plugins/pi-side-fullscreen/README.md) | Pantalla completa para lo que está abierto al lado del chat |
| [RAM4 look](plugins/pi-ram4-look/README.md) | La marca de RAM4 en Pi: siete paletas, el logo y el collie mini, que cuenta en qué anda el agente. Las formas las pone Glass look |
| [Glass look](plugins/pi-glass-look/README.md) | El aspecto de todo Pi: formas, letra, íconos, botones y movimiento, con vidrio solo en lo que flota. Igual en Safari, Chrome y la app de Mac. **Viene apagado** |
| [Mail](plugins/pi-mail/README.md) | Gmail y iCloud en la barra: lee, ordena, contesta y envía. **Viene apagado**: se enciende en Plugins |
| [WhatsApp](plugins/pi-whatsapp/README.md) | Tu WhatsApp en la barra, con una IA que resume y propone respuestas. Cliente no oficial. **Viene apagado** |
| [Feed](plugins/pi-feed/README.md) | Un feed de posts elegidos, traducidos y explicados para tus proyectos por el modelo que elijas. Solo fuentes gratis y sin clave. **Viene apagado** |
| [Agent access](plugins/pi-agent-access/README.md) | Pasarle una conversación del correo a un agente que solo la lee y deja borradores. Necesita Mail. **Viene apagado** |
| [Server access](plugins/pi-server-access/README.md) | Qué agentes pueden usar el equipo donde corre Pi: cortarlo, devolverlo o prestarlo por una hora. **Viene apagado** |
| [Inbox](plugins/pi-inbox/README.md) | Una sola lista con tu correo, tus chats de WhatsApp y lo que te piden tus agentes. **Viene apagado** |
| [Modelos por fecha](plugins/pi-model-order/README.md) | Ordena los modelos del más nuevo al más viejo |
| [Visuals](plugins/pi-visuals/README.md) | Los agentes contestan con gráficos, flujos y comparaciones dentro del chat, y con menos texto |
| [Dino](plugins/pi-dino/README.md) | El juego del dinosaurio, con ranking público |
| [Web](plugins/pi-web/README.md) | Abrir un sitio en un panel de Pi, aunque no se deje mostrar adentro de otros. Para la computadora. **Viene apagado** |
| [Batalla](plugins/pi-battle/README.md) | Batallas cortas por turnos contra otra persona de tu Pi, gente de otros Pis o la máquina; el nivel sale de tus tokens. **Viene apagado** |
| [Recordatorios](plugins/pi-recordatorios/README.md) | Mensajes programados desde la terminal. Automations lo reemplaza |

En su propio repo: [Mobile](https://github.com/ram4-dev/pi-roam-mobile), junto con la app.

## Instalar

Un plugin corre con acceso a todos los datos de tu Pi: instalá solo lo que vayas a usar.

**Los que elijas**, desde un clon:

```sh
git clone -b stable https://github.com/ram4-dev/rstack-pi-roam-plugins
cd rstack-pi-roam-plugins
pi-roam plugin install ./plugins/pi-captains
pi-roam plugin install ./plugins/pi-balancer
```

**Todos juntos:** `pi-roam plugin install git:github.com/ram4-dev/rstack-pi-roam-plugins@stable`.

- No hace falta `npm install`.
- **Los que vienen apagados** se encienden en Plugins, o con `pi-roam plugin on ram4.glass`. `pi-roam plugin list` dice el nombre de cada uno.
- **Para que se vea como en las capturas**, encendé Glass look. RAM4 look ya viene encendido.
- Collies, Balancer y Automations se integran entre sí, pero cada uno funciona solo.
- Harnesses y Modelos por fecha cambian el mismo selector de modelos. Harnesses ya los ordena por fecha: elegí uno. Si instalaste todos, apagá el otro con `pi-roam plugin off local.model-order`.

### Versiones

| Instalado con | Qué recibe |
| --- | --- |
| `@stable` | La última [versión publicada](https://github.com/ram4-dev/rstack-pi-roam-plugins/releases). Cuando sale otra, Plugins te ofrece actualizar |
| `@v0.0.2` | Esa, fija. La v0.0.1 no: no se instala entera en Pi Roam 1.11 ni 1.12 |
| nada | `main`: cada cambio apenas se mergea |

- **Para pasar de una a otra**, quitá la fuente y volvé a instalarla. Tus datos quedan:

  ```sh
  pi-roam plugin remove git:github.com/ram4-dev/rstack-pi-roam-plugins
  pi-roam plugin install git:github.com/ram4-dev/rstack-pi-roam-plugins@stable
  ```

- **Antes de actualizar,** hacé una copia: [los pasos](docs/actualizar-un-pi.md).
- **No vuelvas a una versión anterior sin esa copia:** si la nueva cambió cómo guarda algo, la anterior no lo puede abrir. Un error se arregla en la que sigue. Volver con la copia [es el último recurso](docs/actualizar-un-pi.md#volver-a-la-copia).

## Contribuir

[CONTRIBUTING.md](CONTRIBUTING.md) dice cómo avisar de un error, preparar el entorno y mandar un cambio.

## Licencia

[MIT](LICENSE). Lo que viene de otros conserva la suya:

- el selector de modelos de Pi Roam, en [Harnesses](plugins/pi-antigravity/picker/LICENSE) y [Modelos por fecha](plugins/pi-model-order/LICENSE);
- los íconos de Lucide, en [Collies](plugins/pi-captains/lucide/LICENSE) y [Glass look](plugins/pi-glass-look/assets/LICENSE-Lucide);
- Inter, OFL, en [Glass look](plugins/pi-glass-look/assets/fonts/LICENSE-Inter). El logo y el collie de [RAM4 look](plugins/pi-ram4-look/README.md#licencias) son la marca de RAM4 y quedan fuera de la licencia MIT, igual que los dibujos del collie de [Collies](plugins/pi-captains/README.md#licencia);
- las bibliotecas de [Mail](plugins/pi-mail/vendor/LICENSES.txt) y de [WhatsApp](plugins/pi-whatsapp/vendor/LICENSES.txt).
