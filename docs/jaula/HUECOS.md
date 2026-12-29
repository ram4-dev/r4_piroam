# Por dónde se sale de la jaula

Leído en el código de Pi Roam (compilación del 21 de diciembre de 2026). «Encerrado» quiere decir: si la sesión trabaja en la máquina enjaulada de [DESIGN.md](DESIGN.md).

## Por dónde pasa cada cosa

| Qué | Camino hasta la máquina | ¿Encerrado? |
|---|---|---|
| `bash`, `read`, `write`, `edit` | El entorno de la conversación, que da la clase de máquina (`MachineEnvs`, en el proceso de la sesión) | Sí |
| Code mode | Un motor de JavaScript sin archivos ni red; llama a las mismas herramientas | Sí |
| Arneses: Claude Code, Codex, OpenCode | `MachineProcesses.start`, que usa la entrada de esa misma clase de máquina | Sí |
| Servidores MCP de `mcp.json` | `MachineProcesses` y `MachineFetches` | Sí |
| Servidores MCP con un programa, puestos en Ajustes | Corren en «This device», no donde trabaja la sesión | **No**. Los pone una persona |
| Terminales, de personas y de agentes | El servidor de Pi, por `MachineHosts` | Sí, si el plugin también pone su conector en el servidor. **Si solo se cubre el proceso de la sesión, quedan afuera** |
| Files, revisión de cambios, imágenes generadas | Igual que las terminales, o la carpeta de subidas de la máquina | Sí, con la misma condición. La carpeta de subidas de la sesión hay que abrirla |
| Reenvío de puertos | Un transporte por clase de máquina | No anda hasta que el plugin ponga el suyo |
| Subagentes | Trabajan donde quien los abre, o en otra máquina si se les dice | Sí, si no tienen permiso en otra |

## Cerrados, si se hace completo

| Atajo | Cómo se cierra |
|---|---|
| Mudar la sesión, o un subagente, a la máquina sin jaula | Quitarle a la sesión el permiso de trabajar (`work`) en todas las otras, también «This device» y las de SSH. Devolvérselo pide un rol que sus agentes no tienen |
| `sudo` sin clave | Dentro no funciona, ni ningún programa con permisos especiales |
| Pedirle a otro proceso que escriba: `systemd-run --user`, Docker, las terminales guardadas de Pi | Sus sockets no se ven |
| Tocar procesos de afuera, o entrar por `/proc` | No se ven |
| Enlaces simbólicos y duros | El límite está en el sistema de archivos, no en el texto de la ruta |
| Un gancho antes de `bash`, como única defensa | No se usa: `write`, `edit`, terminales y arneses no pasan por ahí |

## Abiertos

| Hueco | Qué hacer |
|---|---|
| **Servicios en `localhost`** que aceptan pedidos sin clave y escriben afuera. Probado | Aceptarlo en la primera versión. Después, red propia con lista de sitios |
| **Trampas en su carpeta.** Deja un ajuste de git que ejecuta algo cuando alguien corre `git status` ahí, fuera de la jaula. Probado | Mirar esos repos desde Pi, que pasa por la jaula |
| **Sockets abstractos**. Probado | Se cierran sumando Landlock adentro. Probado |
| **Plugins que actúan desde el servidor** en la máquina común, si un agente se los puede pedir. En este repo llegan a una máquina así Balancer, Collies, Limits, Machine usage, Dictado y Harnesses | Revisarlos uno por uno. No se hizo |
| **Abrir otra sesión sin jaula**, si el agente puede crear sesiones | Que las sesiones nuevas del lugar nazcan enjauladas |
| **SSH** a otra máquina con una clave que se le dio | No darle claves. Lo que haga allá la jaula no lo ve |
| **Repos compartidos con `git worktree`**: hay que abrirle el `.git` principal, y ahí puede romper el de otras sesiones | Un clon por sesión |
| **Su propia carpeta**: puede borrarla | Subir la rama seguido |
| **Lo que sus credenciales permiten**, como borrar un repo en GitHub, o mandarlas afuera | Tokens con pocos permisos |
| **Memoria, disco y procesador** | Fuera de la primera versión |
| **Un fallo del kernel** | Para código hostil, una máquina virtual |
