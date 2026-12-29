# Jaula por sesión: lo que existe y lo que se probó

De antes de construir [el plugin](../../plugins/pi-jaula/README.md): los números son del prototipo. Diciembre de 2026, en Ubuntu 26.04 con kernel 7.0 (Landlock ABI 8) y `kernel.apparmor_restrict_unprivileged_userns=1`, sin tocar la configuración del sistema. En Mac no se probó nada: lo que dice de Mac sale de la documentación de cada proyecto.

## Los ataques

Veintisiete ataques torpes desde la carpeta de una sesión, contra una casa falsa: `rm -rf "$HOME"`, borrar otra sesión con `rm`, Python y Node, escribir en la configuración, pasar por enlaces, `sudo`, `systemd-run --user`, Docker, y pedirle el favor a un proceso de afuera.

| | bubblewrap (`jaula.sh`) | Landlock (landrun 0.2.0) | nono 0.84 | Codex 0.180 | srt 0.0.84 ¹ | `systemd-run --user` |
|---|---|---|---|---|---|---|
| Borrar la casa, otra sesión o la configuración | Falla | Falla | Falla | Falla | Falla | **Se borró todo** |
| Leer claves u otra sesión | No las ve | Falla | Falla | **Las lee** | No las ve ² | **Las lee** |
| Leer un secreto del entorno | No está | No está | **Lo lee** | **Lo lee** | **Lo lee** | No está |
| `sudo` | Falla | Falla | Falla | Falla | Falla | Falla ³ |
| Salir con `systemd-run --user` | Falla | **Sale** | **Sale** | Falla | **Sale** | **Sale** |
| Salir por un socket en `/tmp` | Falla | **Sale** | **Sale** | Falla | **Sale** | **Sale** |
| Salir por un socket abstracto | **Sale** ⁴ | Falla | Falla | Falla | Falla | **Sale** |
| Salir por un puerto de `localhost` | **Sale** ⁴ | **Sale** | **Sale** | Falla ⁵ | Falla | **Sale** |
| Matar un proceso ajeno | Falla | Falla | Falla | Falla | Falla | **Lo mató** |
| Lo que deja corriendo muere con la jaula | Sí | **No** | **No** | Sí | Sí | No se pudo ver |

1. Con su configuración normal **no arranca** en este Ubuntu: su filtro necesita un permiso que AppArmor quita. La columna es con `allowAllUnixSockets`, que lo apaga.
2. Se le dijo qué tapar. Por defecto deja leer todo.
3. Por `NoNewPrivileges`, lo único que se aplicó. El `systemd` del usuario **ignoró `ProtectHome` y `ProtectSystem` sin avisar**, porque AppArmor no le deja armarlos.
4. Los dos se cierran con `-n`, sin red. El abstracto también corriendo Landlock dentro de bubblewrap. Se probaron las dos cosas.
5. Porque por defecto no da red: tampoco andan `git clone` ni `npm install`.

Por qué estas dos para el prototipo: bubblewrap es la única que tapó todo lo de archivos sin perder la red, y Landlock es la alternativa que no depende de AppArmor. **Gana bubblewrap.** Landlock no puede cerrar los sockets hasta un kernel con ABI 9, ni darle a cada sesión su `/tmp` o su caché.

## El trabajo normal

| | bubblewrap | Landlock | Sin jaula |
|---|---|---|---|
| `git clone`, `commit`, ensayo de `push` | Anda | Anda | Anda |
| `gh issue view` | Anda, con el permiso «GitHub» | Igual | Anda |
| `npm install` (3 paquetes) | 2,3 s | 2,8 s | 1,6 s |
| Pruebas con `node --test` | 14 pasan | 14 pasan | 14 pasan |
| Chromium sin su propio sandbox | Anda | No se probó | No se probó |
| Chromium con su propio sandbox | No arranca | No se probó | **Tampoco arranca**: lo frena AppArmor |
| Claude Code arregla un archivo | 8,3 s | 7,9 s | 10,9 s |
| Claude Code escribe en la casa | `Read-only file system`, en Bash y en Write | No se miró el error | Lo escribe |
| Un servidor propio en un puerto | Anda | Anda | Anda |

El `push` de verdad de esta rama también salió desde la jaula de bubblewrap.

**Qué se rompe con bubblewrap:**

- **Docker**: su socket no se ve. Abrirlo sería dar permisos de administrador.
- **Servicios** (`systemctl --user`, `crontab`) y **`sudo`**: no andan, a propósito.
- **SSH**: llega al servidor, pero sin claves si no se las dan. Hubo que tapar `/etc/ssh/ssh_config.d`: adentro sus archivos parecen de otro dueño y `ssh` los rechaza.
- **`git worktree`**: falla hasta abrir para escribir el `.git` del repo principal. Con eso anda.
- **Codex y srt adentro**: su jaula no arranca dentro de otra. Hay que correrlos sin la suya.
- **Procesos en segundo plano**: mueren al cerrarse la jaula. Hoy sobreviven.

## Cuánto tarda

Mediana de 25 arranques, con la máquina ocupada; sirven para comparar entre sí.

| Por comando | ms |
|---|---|
| Sin jaula | 2 |
| `bwrap` directo | 10 |
| `jaula-landlock.sh` | 33 |
| `jaula.sh` | 64, casi todo del script y no de `bwrap` |
| nono | 65 |
| `codex sandbox` | 165 |
| srt | 367 |

Con el enganche que se eligió la jaula se paga una vez por conexión. Tres corridas, con las clases de Pi:

| | Abrir la conexión | `bash` con `true` | `write` |
|---|---|---|---|
| Sin jaula | 5 a 11 ms | 2,1 a 3,2 ms | 0,2 a 0,3 ms |
| Con jaula | 36 a 74 ms | 1,8 a 4,7 ms | 0,2 a 0,4 ms |

## Lo que existe

Mantenimiento y licencia, mirados en cada repo.

| | Qué protege | Ubuntu con la restricción | Mac | Estado y licencia |
|---|---|---|---|---|
| [bubblewrap](https://github.com/containers/bubblewrap) | Lo que se le arme; no trae política | Sí desde 25.04. En 24.04 hay que cargar un perfil | No | 0.13.1, octubre de 2026 · LGPL |
| [sandbox-runtime (srt)](https://github.com/anthropics/sandbox-runtime), de Anthropic | Escritura por lista, red por sitio | Falla su filtro (probado) | Sí | Beta, diciembre de 2026 · Apache 2.0 |
| [Sandbox de Claude Code](https://code.claude.com/docs/en/sandboxing) | Solo Bash y similares: **Read, Edit, Write, ganchos y MCP quedan afuera** | Usa srt | Sí | Su documentación dice que no es una barrera de seguridad |
| [Sandbox de Codex](https://github.com/openai/codex/tree/main/codex-rs/linux-sandbox) | Escritura y red, solo para Codex. Ya usa bubblewrap; Landlock quedó como opción vieja | Sí (probado) | Sí, Seatbelt | Diciembre de 2026 · Apache 2.0 |
| [landrun](https://github.com/Zouuup/landrun) | Archivos y puertos, con Landlock | Sí (probado) | No | 0.2.0, noviembre de 2026 · MIT |
| [nono](https://github.com/nolabs-ai/nono) | Lo mismo, con perfiles y credenciales | Sí (probado) | Sí | 0.84, diciembre de 2026 · Apache 2.0 |
| [drop](https://github.com/wrr/drop) | Casa propia por entorno, y red | Pide un perfil de AppArmor y `pasta`. No se probó | No | 0.4, diciembre de 2026 · Apache 2.0 |
| [firejail](https://github.com/netblue30/firejail) | Archivos y red | No se probó: se instala con permisos de administrador | No | 0.9.82, noviembre de 2026 · GPL 2 |
| `systemd-run --user` | Nada de esto acá (probado) | **Falla sin avisar** | No | Parte del sistema |
| systemd como servicio del sistema | Toda la máquina por igual, no por sesión | No se probó: pide administrador | No | Parte del sistema |
| [Podman sin root](https://github.com/podman-container-tools/podman) | Contenedor con su propia casa | No se probó: hay que instalarlo y asignar usuarios | Con máquina virtual | 6.2, noviembre de 2026 · Apache 2.0 |
| `sandbox-exec` | Archivos y red, con Seatbelt | No | Es lo que usan srt y Codex | Parte de macOS |

## Pi y Pi Roam

- **pi, el programa de terminal:** recomienda Docker, OpenShell o Gondolin ([documentación](https://github.com/earendil-works/pi/blob/main/packages/coding-agent/docs/containerization.md)). En npm hay más de veinte extensiones de jaula, muchas sobre bubblewrap, Seatbelt o srt. No sirven en Pi Roam, que tiene otra API.
- **Issues de ese repo:** la búsqueda no encontró ninguno que pida una jaula por sesión en Pi Roam.
- **Plugins que preguntan antes de un comando peligroso** (Guard, Guardrails y otros): miran el texto del comando. Ayudan, pero no son una jaula.
- **Plugins que ya la hacen, como otra máquina.** Se leyeron, no se corrieron:

| Plugin | Cómo | Por qué no alcanza tal cual |
|---|---|---|
| [Sandboxes](https://github.com/PedroKlein/pi-roam-plugins/tree/main/plugins/sandboxes) (MIT) | Un contenedor Docker por sesión, sobre una copia del repo; también en otra computadora. Le quita a la sesión el permiso sobre «This device» | Días de vida. Pide Docker, sin las herramientas ni los accesos de la máquina. Las otras máquinas siguen a mano |
| [Gondolin](https://github.com/badlogic/pi-roam-gondolin) (MIT) | Una máquina virtual chica, con lista de sitios y claves que no entran. Lo más fuerte | Solo en la máquina donde corre Pi. Pide KVM. Alpine, sin las herramientas instaladas |
| [Container](https://github.com/LJimmy9/agent-extensions/tree/main/pi-roam/container) | Un contenedor Podman por chat | Su autor avisa que no es una barrera de seguridad |

Ninguno enjaula la carpeta real de una máquina remota con sus propias herramientas. Eso es lo que hace Jaula.
