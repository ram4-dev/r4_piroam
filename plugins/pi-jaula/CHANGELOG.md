# Changelog

## [0.1.0]

- **Jaula**, en Ajustes: en las máquinas que enciendas, cada sesión escribe solo en su carpeta. Lee el resto, menos las claves y las otras sesiones, y no tiene ninguna otra máquina.
- Vale para todo lo que corre un agente ahí: comandos, archivos, terminales, scripts, Claude Code, Codex y OpenCode.
- El agente sabe qué lo frenó y puede pedir una carpeta o un puerto. Solo una persona lo permite, por una hora, para la sesión o para la máquina, y queda anotado.
- Si la jaula no se puede armar, la sesión lo dice y no corre nada.
- Se suelta una sesión, o se apaga la máquina, sin perder el trabajo.
- Un `rm -rf "$HOME"` tampoco llega al repo de un worktree. Si una sesión lo vacía por otro camino, Ajustes avisa y vos decidís si reponerlo desde una copia.
- Al apagar una máquina, o apagar o quitar el plugin, las sesiones vuelven a trabajar como antes, sin que quede ninguna trabada.
- Viene apagado. Necesita Linux con bubblewrap.
