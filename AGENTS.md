# Reglas del repo

Este repo es la fuente de los plugins. Se instalan desde `stable`, la última versión publicada, o desde `main`.

Cómo preparar el entorno: [CONTRIBUTING.md](CONTRIBUTING.md). El flujo, los comandos y quién mergea: [Perfil rstack](docs/issue-workflow.md#perfil-rstack).

- **Todo cambio entra por PR.** No edites la copia instalada en un Pi: la próxima actualización la pisa.
- **Trabajá en un clon propio**, en una rama por cambio.
- **Un cambio que se nota** lleva su línea en el `CHANGELOG.md` del plugin y, si hace falta, su README.
- **Si cambia lo que se guarda**, sumá una versión con su migración y una prueba que abra lo viejo.
- **Texto de otros** (un mail, un chat, un post, una página) va siempre marcado como dato, escapado para que no pueda cerrar su marca. Si llega sin que una persona lo mande, lo lee una sesión privada, sin herramientas y fuera de la red de agentes. Si la persona se lo pasa a un agente, un candado rechaza toda herramienta que no haga falta, también las que se instalen después, hasta que ella lo saque. Los dos casos están en [Inbox](plugins/pi-inbox/DESIGN.md).
- **Nada que cueste plata o cupo sale sin tope.** Reservá antes lo más que puede costar, y sin precio conocido contá uno alto. También está en Inbox.
- **El repo es público:** nada de claves, IPs, correos ni nombres de máquinas reales, tampoco en los tests.
- **Antes de la PR:** `pi-roam plugin check .` en la raíz, y `npm run check` y `npm test` en el plugin que tocaste. El CI corre el primero e instala todo el repo en un Pi vacío; los tests, no.
- **Después del merge**, [actualizar un Pi](docs/issue-workflow.md#actualizar-un-pi) es otro paso, y lo decide el dueño.
- **Publicar una versión** lo pide el dueño: [cómo](CONTRIBUTING.md#publicar-una-versión). Nunca muevas `stable` ni un tag a mano.
