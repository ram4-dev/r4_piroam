# Jaula

Cada sesión escribe solo en su carpeta. Un `rm -rf "$HOME"` por error no llega a tu carpeta personal ni a la de otra sesión.

**Viene apagado.** Encendé **Jaula** en Plugins y después elegí las máquinas en **Ajustes → Jaula**. Hasta entonces no cambia nada.

Es una defensa contra errores, no contra alguien que ataca a propósito. No reemplaza las copias de tu disco.

## Qué cambia en una máquina encendida

Todo lo que los agentes corren ahí queda encerrado: comandos, archivos, terminales, scripts, Claude Code, Codex y OpenCode.

| | |
| --- | --- |
| Escribe | En su carpeta, en un `/tmp` propio y en los turnos de `heavy-turn` |
| Git | Todo lo de siempre, si el `.git` está en su carpeta. Si es un worktree, [edita pero no commitea](#worktrees) |
| Lee | El resto, sin poder cambiarlo |
| No ve | Otras sesiones, ni casi nada de lo que empieza con punto en tu carpeta personal, donde suelen estar las claves. Los clones del Balancer sí, solo para leer |
| Usa | GitHub y las cuentas de Claude Code, Codex y OpenCode de esa máquina. Se quitan en Ajustes: rearma las jaulas y corta lo que corre |
| No usa | `sudo`, Docker, systemd, tmux, claves de SSH, otros procesos, ni ninguna otra máquina |
| Cachés (npm, pip, cargo…) | Lee las tuyas. Lo que baja queda en la sesión |

Necesita Linux con `bubblewrap`. En Ubuntu 24.04 un administrador tiene que cargar antes su perfil de AppArmor; desde 25.04 ya viene. En macOS, o si falta algo, **no se enciende y dice por qué**.

## Encender y apagar

- **Encender** encierra a las sesiones que están trabajando y a las demás con su próximo mensaje. Lo que ya estaba corriendo termina afuera.
- **Apagar** las suelta en la misma carpeta, con su trabajo. Se corta lo que habían dejado corriendo adentro. Si alguna no se puede soltar, las demás salen igual y el plugin lo vuelve a intentar.
- **Apagar o quitar el plugin** en Plugins también las suelta. Si vuelve, quedan encerradas otra vez las de las máquinas que estaban encendidas.
- **Quitarlo con Pi detenido** las deja trabadas, porque nadie las puede soltar. Antes, apagá sus máquinas en **Ajustes → Jaula**. Si ya pasó, instalalo de nuevo: vuelven a andar.
- **Soltar una sola:** en los ajustes de la sesión abrí **Equipos**, entrá a **Jaula (tu-máquina)** y elegí **Soltar esta sesión**. Mientras esté suelta, su chat lo dice. Ahí también se abren carpetas y puertos a mano.
- **Si la jaula no se puede armar**, no corre nada y la sesión dice por qué. Nunca sigue suelta por su cuenta.
- **Reiniciar o actualizar Pi** no la abre. Lo que quedó en segundo plano y las terminales siguen; el comando que estaba en marcha se corta, igual que sin jaula.

## Worktrees

La Jaula no escribe en ningún `.git`. Un clon en la carpeta de la sesión anda entero, también uno hecho con `git clone --shared`.

En un worktree, el `.git` es el de otro repo y queda afuera: la sesión edita los archivos, pero no puede commitear. Lo mismo pasa si trabaja en una subcarpeta de un repo. Al encender una máquina, Ajustes dice cuántas sesiones están así. El agente lee por qué, y tiene dos salidas:

- **Que le abras el repo.** Lo pide con `ask_to_open`. Con ese permiso, un error suyo puede borrar las ramas y los commits de ahí.
- **Seguir en un clon propio.** El agente corre `sh /run/jaula/clone`, que arma `clon` dentro de su carpeta. Lleva todo como está: ramas, commits, stashes, ajustes del repo, submódulos y archivos, también lo preparado y lo que no se commiteó. Compara los dos y, si algo no quedó igual, borra el clon y dice por qué. Lo que había no cambia.

Otros casos:

- **El clon copia el repo entero,** así que ocupa lo mismo.
- **No lo arma** si el repo incluye ajustes u objetos por una ruta relativa (`include.path`, `alternates`), si tiene un repo agregado adentro sin `.gitmodules`, o si ya hay un `clon`. En los primeros casos queda abrirle el repo.
- **Se puede renombrar o mover,** por ejemplo para armar otro.
- **Si el repo se clonó con `--filter`,** el clon sigue pidiéndole a su origen lo que falta, igual que antes.
- **Un clon que lee objetos de una carpeta oculta** no anda hasta que le abras esa carpeta para leer. Los del Balancer ya se ven.
- **Con un Balancer anterior a 0.5.0,** las sesiones que abre con un repo empiezan en un worktree, así que les pasa lo de arriba.

## Abrir sesiones ahí

Las que se abren en una máquina encendida nacen encerradas: las tuyas, las de tus automatizaciones y las que un collie abre con `start`.

- **Un collie que trabaja en otra máquina** puede abrirlas, también con el Balancer y desde su cola. Recibe sus informes, les escribe, las detiene y las archiva. En la máquina no puede correr comandos ni tocar archivos.
- **Un collie enjaulado** también. Si abre una en una máquina apagada, esa trabaja suelta.
- **Los demás agentes,** con las herramientas de Pi o del Balancer, no ven la máquina encendida. Pi tiene un solo permiso para que un agente abra sesiones en una máquina y para que trabaje en ella, y la Jaula se lo quita.
- **La lista de sesiones de un collie** muestra un código en lugar del nombre de la máquina.

## Permitir algo más

El agente lee qué lo frenó y lo pide con `ask_to_open`: una carpeta para leer o escribir, o un puerto. Te llega a la sesión y al Inbox, con el motivo.

- **Lo decide solo una persona** que administre el lugar: por una hora, para esa sesión o para todas las de la máquina.
- **Queda anotado** en Ajustes: qué, quién, cuándo y para qué. Ahí se quita.
- Abrir o quitar algo vuelve a armar la jaula y corta lo que corre adentro. Antes de quitar, te lo pregunta.
- Si pide una ruta que no existe, se le dice en el momento y a vos no te llega nada.
- Tu carpeta personal entera no se puede abrir.

## Lo que no frena

La pantalla de Ajustes también lo dice.

- **Servicios de `localhost`.** Al entrar se cierran los puertos que otros programas ya tenían abiertos. Un servicio que arranque después queda al alcance. Un puerto cerrado lo está también hacia otros equipos: si hace falta, se permite. Pide `python3` y Linux 6.7.
- **Trampas en su carpeta.** Puede dejar ahí un gancho o un ajuste de git. Corre afuera si usás git en esa carpeta desde tu terminal.
- **Su carpeta y sus cuentas.** Puede borrar lo suyo, con los commits que no subió, y hacer en GitHub lo que la cuenta permita. Conviene que suba su rama seguido.
- **Un repo que le abras.** Con permiso para escribir en su `.git`, puede borrar ramas y commits.
- **Claves en carpetas que se ven.** Un `.env` o una clave que no estén en una carpeta con punto se pueden leer.
- **Programas que escuchan en un socket de una carpeta que se ve.** Docker, systemd, tmux y ssh-agent usan `/run`, `/tmp` o carpetas con punto, que la jaula no muestra. Si a uno le elegiste otro lugar, se puede llegar a él.
- **Otras sesiones.** Puede pedirle algo a una sin jaula. Un collie enjaulado puede abrir sesiones en máquinas apagadas, y esas trabajan sueltas.
- **Agentes que administran un lugar de más arriba.** Pi no les puede cerrar una máquina. Se avisa como **Puede salir**.
- **Otros plugins.** Se revisaron los de Pi y los de este repo. Si tenés otros, la pantalla los nombra.
- **Memoria, disco y turnos.** La jaula no tiene topes propios. También puede borrar los turnos de `heavy-turn` de toda la máquina: se rehacen, pero podrían correr dos trabajos pesados a la vez.
- **Una falla del kernel.**

## Si algo no anda

- **Falta un programa.** Se ven los de `/usr`, `~/.local/bin` y los gestores conocidos (nvm, bun, cargo, uv, mise…). Otro que esté en una carpeta con punto se permite para leer.
- **Claude Code o Codex piden entrar de nuevo.** Si entraste con otra cuenta desde afuera, usá **Volver a armar la jaula**.
- **Codex, elegido como modelo con Harnesses,** contesta pero no puede correr comandos: usa su propia jaula, y una no arranca dentro de otra. Claude Code anda.
- **Chromium con su propio encierro no arranca**, por lo mismo que Codex. Con `--no-sandbox` anda, dentro de la jaula.
- **Balancer anterior a 0.5.0 y Machine usage anterior a 0.3.0** no cuentan a las enjauladas en su máquina.
- **Mover una sesión a otra carpeta** no le da permiso para escribir ahí. Permitila.
- **Una sesión de otra máquina** no se puede mudar a una encendida: abrí una nueva.

## Cómo está hecho

La jaula es otra clase de máquina de Pi. Antes de que arranque una sesión, el servidor le crea la suya, la muda ahí en la misma carpeta y le quita el permiso sobre todas las demás. [`cage/enter.sh`](cage/enter.sh) corre en la máquina, arma la jaula con `bwrap` y mete adentro el `pi-env` por el que pasa todo lo que Pi hace. La jaula sigue viva aunque se corte la conexión.

- [`paths.ts`](paths.ts) enumera cada camino de un agente a una máquina. Las pruebas fallan si un plugin de Pi o de este repo suma uno por las funciones conocidas, o las usa una vez más. Una manera nueva, con otro nombre, no la detectan.
- [El diseño](../../docs/jaula/DESIGN.md) y [lo que se comparó](../../docs/jaula/COMPARACION.md).
- Lo propio de cada sesión queda en `~/.local/share/pi/jaula` y se borra con ella.

Las pruebas piden Linux con `bwrap`; usan una carpeta personal inventada.
