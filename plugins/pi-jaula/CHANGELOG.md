# Changelog

## [0.1.1]

- El clon propio que no se puede armar no deja restos, tampoco con carpetas de solo lectura o si se corta a la mitad.
- Ese clon se puede mover o renombrar, también con submódulos.
- El aviso de disco lleno sale solo cuando es cierto, y cada negativa dice el motivo verdadero.
- Al soltar una sesión, su chat dice que quedó fuera de la jaula y cómo volver a encerrarla.

## [0.1.0]

- **Jaula**, en Ajustes: en las máquinas que enciendas, cada sesión escribe solo en su carpeta. Lee el resto, menos las carpetas ocultas, donde suelen estar las claves, y las otras sesiones, y no tiene ninguna otra máquina.
- Vale para todo lo que corre un agente ahí: comandos, archivos, terminales, scripts, Claude Code, Codex y OpenCode.
- El agente sabe qué lo frenó y puede pedir una carpeta o un puerto. Solo una persona lo permite, por una hora, para la sesión o para la máquina, y queda anotado.
- Si la jaula no se puede armar, la sesión lo dice y no corre nada.
- Se suelta una sesión, o se apaga la máquina, sin perder el trabajo.
- No escribe en ningún `.git`. En un worktree la sesión edita y no commitea: lee por qué, y puede pedir el repo o seguir en un clon propio con sus cambios.
- Al apagar una máquina, o apagar o quitar el plugin, las sesiones vuelven a trabajar como antes, sin que quede ninguna trabada.
- Viene apagado. Necesita Linux con bubblewrap.
- Balancer 0.5.0 y Machine usage 0.3.0 cuentan a cada sesión encerrada en su máquina.
