# Jaula por sesión: diseño

Cómo funciona [Jaula](../../plugins/pi-jaula/README.md) y por qué. Viene de la investigación de #168; lo probado antes de construirla está en [COMPARACION.md](COMPARACION.md) y se repite con [prototipo/](prototipo/README.md).

El dueño eligió la jaula sin un usuario aparte del sistema. Por eso, una sesión que queda suelta tiene todos los permisos de ese usuario, también `sudo`.

## Dónde engancha

En Pi Roam un plugin puede agregar clases de máquina. La jaula es una, y cada sesión encerrada tiene la suya, apoyada en la máquina de siempre.

1. **Antes de que arranque la sesión**, el servidor le crea su jaula, le quita a sus agentes el permiso sobre todas las otras máquinas y la muda ahí, en la misma carpeta. Si algo de eso falla, la sesión no arranca.
2. **En el primer uso**, `cage/enter.sh` corre en la máquina, arma la jaula con `bwrap` y mete adentro el `pi-env` por el que Pi hace todo: comandos, archivos, terminales, programas y pedidos web. Va por una terminal en modo crudo, que es lo que Pi deja abrir a un plugin en cualquier máquina.
3. **La jaula vive aparte de la conexión.** La siguiente entra en la misma con `nsenter`. Así, reiniciar Pi no corta lo que quedó en segundo plano.

Un gancho antes de `bash` no alcanzaba: los archivos, las terminales y los arneses no pasan por ahí.

## Decisiones

| Decisión | Por qué |
|---|---|
| La carpeta personal se ve, menos lo que empieza con punto y no está en una lista | Lo pide #175. Lo desconocido queda tapado, porque ahí suelen estar las claves |
| Es de solo lectura, en vez de una vacía por sesión | Escribir mal da un error, no se pierde en silencio |
| Se cierra cada máquina con un permiso propio de la sesión | Ocultarla no alcanza: quien abrió la sesión puede volver a mostrarla |
| Los puertos se cierran por número, con Landlock | Corta los servicios de la máquina sin cortar la red. No distingue `localhost` de otro equipo |
| Las cuentas de Claude Code y Codex se pueden escribir | Renuevan su clave solas. De solo lectura, la primera renovación dejaría la cuenta afuera en toda la máquina |
| Un worktree recibe un `.git` propio en la carpeta de la sesión, que lee los objetos del otro repo con `alternates` | Compartir el `.git` obligaba a dejar escribir en él: tres intentos de protegerlo o reponerlo fallaron. Así el repo de la persona no se escribe nunca |
| Solo si ese repo reconoce al worktree | Si no, bastaba escribir otro nombre en `.git` para leerlo |
| Se arma al lado y se cambia de un solo paso (`mv --exchange`) | Cortado en cualquier punto, queda lo de antes o lo nuevo. Con un `mv` viejo hay un instante sin `.git`, que se termina solo la próxima vez |
| Se queda con los objetos de sus ramas, sus stashes y lo preparado | La persona puede borrar la rama y correr `git gc --prune=now` |
| Lo que se tapa, se tapa por carpeta; ningún archivo suelto | Un archivo que se reemplaza deja de estar tapado |
| Cambiar las cuentas rearma las jaulas | Si no, una cuenta quitada seguía adentro |
| Apagar o quitar el plugin suelta a las sesiones | Si no, quedaban en una máquina que ya no existía |
| Permitir algo vuelve a armar la jaula | Linux no deja sumarle una carpeta a una ya hecha |

## Los huecos

Los que ve la persona están en Ajustes y en el [README](../../plugins/pi-jaula/README.md#lo-que-no-frena). Los caminos de cada plugin y de cada herramienta hasta una máquina están en [`paths.ts`](../../plugins/pi-jaula/paths.ts), con una prueba que falla si un plugin usa una función conocida que no usaba, o una vez más. Una manera nueva, con otro nombre, no la detecta.

**Lo que quedó de `localhost`:** se cierra lo que ya escuchaba al entrar. Para cerrar también lo que arranque después haría falta una red propia por sesión, con `pasta`, que no viene instalado y cambia cómo se ven los servidores de prueba.

## Lo que mejoraría en Pi

- Que `MachineHost` deje abrir un programa con entrada y salida limpias, y no solo una terminal.
- Que diga quién abrió cada sesión: hoy se deduce.
