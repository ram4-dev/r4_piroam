# rstack-pi-roam-plugins

Los 27 plugins de [Pi Roam](https://pi.dev/roam) que usamos para desarrollar con [rstack](https://github.com/ram4-dev/rstack):

- **Dirigir agentes:** [Collies](plugins/pi-captains/README.md), [Balancer](plugins/pi-balancer/README.md), [Automations](plugins/pi-automations/README.md), [Recordatorios](plugins/pi-recordatorios/README.md) y [Harnesses](plugins/pi-antigravity/README.md).
- **Revisar código:** [GitHub PRs](plugins/pi-github-prs/README.md) y [Verdicts](plugins/pi-verdicts/README.md).
- **Mensajes y novedades:** [Inbox](plugins/pi-inbox/README.md), [Mail](plugins/pi-mail/README.md), [WhatsApp](plugins/pi-whatsapp/README.md) y [Feed](plugins/pi-feed/README.md).
- **Permisos, consumo y espacio:** [Agent access](plugins/pi-agent-access/README.md), [Server access](plugins/pi-server-access/README.md), [Limits](plugins/pi-limits/README.md), [Machine usage](plugins/pi-machine-usage/README.md) y [Cleanup](plugins/pi-cleanup/README.md).
- **La pantalla y el chat:** [Workspaces](plugins/pi-workspaces/README.md), [Working sessions](plugins/pi-working-sessions/README.md), [Side full screen](plugins/pi-side-fullscreen/README.md), [Web](plugins/pi-web/README.md), [Visuals](plugins/pi-visuals/README.md), [Dictado](plugins/pi-dictado/README.md), [Modelos por fecha](plugins/pi-model-order/README.md), [RAM4 look](plugins/pi-ram4-look/README.md) y [Glass look](plugins/pi-glass-look/README.md).
- **Jugar:** [Dino](plugins/pi-dino/README.md) y [Batalla](plugins/pi-battle/README.md).

## Plugins

Necesitan Pi Roam 1.10.0 o posterior.

| Plugin | Qué hace |
| --- | --- |
| [Collies](plugins/pi-captains/README.md) | Agentes de larga vida que dirigen un rebaño de sesiones y siguen el trabajo como issues |
| [Verdicts](plugins/pi-verdicts/README.md) | El veredicto del verifier, como check obligatorio en GitHub |
| [Balancer](plugins/pi-balancer/README.md) | Elige en qué máquina se abre cada sesión, y si ninguna tiene lugar la deja en cola. Con un repo, le deja el código listo en su carpeta. Lee la config de rstack |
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
| [Agent access](plugins/pi-agent-access/README.md) | Pasarle una conversación del correo a un agente que solo la lee y deja borradores. Necesita Mail |
| [Jaula](plugins/pi-jaula/README.md) | Cada sesión escribe solo en su carpeta, en las máquinas que elijas: un borrado por error no llega a lo tuyo. Linux. **Viene apagado** |
| [Server access](plugins/pi-server-access/README.md) | Qué agentes pueden usar el equipo donde corre Pi: cortarlo, devolverlo o prestarlo por una hora. **Viene apagado** |
| [Inbox](plugins/pi-inbox/README.md) | Una sola lista con tu correo, tus chats de WhatsApp y lo que te piden tus agentes. **Viene apagado** |
| [Modelos por fecha](plugins/pi-model-order/README.md) | Ordena los modelos del más nuevo al más viejo |
| [Visuals](plugins/pi-visuals/README.md) | Los agentes contestan con gráficos, flujos y comparaciones dentro del chat, y con menos texto |
| [Dino](plugins/pi-dino/README.md) | El juego del dinosaurio, con ranking público |
| [Cleanup](plugins/pi-cleanup/README.md) | Qué carpetas de sesiones terminadas se podrían borrar, y qué conserva a las demás. Solo muestra: no borra nada. **Viene apagado** |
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
- Collies, Balancer y Automations se integran entre sí, pero cada uno funciona solo.
- Harnesses y Modelos por fecha cambian el mismo selector de modelos. Harnesses ya los ordena por fecha: elegí uno.

### Versiones

| Instalado con | Qué recibe |
| --- | --- |
| `@stable` | La última [versión publicada](https://github.com/ram4-dev/rstack-pi-roam-plugins/releases). Cuando sale otra, Plugins te ofrece actualizar |
| `@v0.0.1` | Esa, fija |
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
