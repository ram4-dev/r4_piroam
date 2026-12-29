# Jaula por sesión: diseño

Investigación de #168, para decidir antes de programar. Lo probado está en [COMPARACION.md](COMPARACION.md), los atajos en [HUECOS.md](HUECOS.md) y cómo repetirlo en [prototipo/](prototipo/README.md).

## Recomendación

1. **Ahora, sin plugin:** los agentes trabajan con un usuario del sistema aparte y sin `sudo`. Protege a la persona, no a una sesión de otra.
2. **Después, un plugin chico:** cada sesión trabaja en una máquina «enjaulada» con bubblewrap. Protege también a las sesiones entre sí y a los accesos de los agentes.
3. **Si alcanza con trabajar sobre una copia del código**, probar antes [Sandboxes](https://github.com/PedroKlein/pi-roam-plugins/tree/main/plugins/sandboxes), que ya existe: un contenedor Docker por sesión. Tiene días de vida.

## Dónde engancha

En Pi Roam un plugin puede agregar clases de máquina; ya hay quien lo hace con contenedores y máquinas virtuales. Esta arrancaría `bwrap … pi-env serve` en la máquina de siempre. `pi-env` es el programa que hace todo lo que Pi pide en una máquina, así que quedan encerrados juntos `bash`, `read`, `write`, `edit`, las terminales y los arneses.

**Pi no necesita cambios.** Le falta una comodidad: desde el servidor, un plugin puede abrir una terminal en una máquina, pero no un programa con entrada y salida limpias. Pasar todo por una terminal anda: se probó con las clases de Pi, y 50 MB llegaron completos.

## Qué puede hacer una sesión

| | Por defecto |
|---|---|
| Escribe | Su carpeta y un `/tmp` propio |
| Lee | El sistema y las herramientas de la casa que estén en una lista |
| No ve | El resto de la casa (claves, configuración, otras sesiones), los procesos de afuera ni las variables de Pi |
| Cachés, como `~/.npm` | Lee la compartida; lo nuevo queda en la sesión, así ninguna ensucia la de otra |
| Red | Abierta |

**Abrir algo más** lo autoriza una persona, en los ajustes o al responder un pedido del agente: una carpeta concreta, para leer o escribir, en esa sesión o en el proyecto. El agente nunca se da permiso solo. La carpeta personal entera no se puede abrir. El cambio reinicia la jaula y corta lo que esté corriendo.

**Las credenciales** son permisos con nombre («GitHub», «Claude»), de solo lectura. La sesión que recibe una puede leerla.

**Cuando algo se frena**, el sistema solo dice `Read-only file system` o `No such file or directory`. El plugin agrega:

> La jaula de esta sesión no deja escribir en `~/.config/gh`. Podés permitirlo para esta sesión, para el proyecto, o dejarlo así.

En `write` y `edit` conoce la ruta. En `bash` y en los arneses la deduce del error, y a veces no podrá; por eso el agente también recibe al empezar la lista de lo que puede escribir.

**Encender:** por lugar, para las sesiones nuevas, o al elegir la máquina de una sesión. **Apagar:** una persona pasa la sesión a la máquina común; los archivos ya están ahí. **Si `bwrap` falla**, la sesión no arranca y dice por qué: nunca sigue sin jaula.

## Qué no protege

Los servicios de `localhost`, los ganchos de git que deja en su carpeta y corren afuera, lo que hace con sus credenciales, su propia carpeta y un fallo del kernel. Es una defensa contra errores, no contra alguien que ataca a propósito.

## ¿Alcanza con un usuario aparte?

| | Usuario aparte, sin `sudo` | Jaula |
|---|---|---|
| Borrar la carpeta de la persona | No puede | No puede |
| `rm -rf "$HOME"` | **Borra la casa de los agentes**: sesiones y accesos | Solo puede borrar lo suyo |
| Leer o borrar otra sesión | **Puede** | No puede |
| Una sesión que quedó sin jaula | Sigue limitada | Sin límite |
| Rompe | Lo que use `sudo` | Docker, `sudo`, servicios |
| Cuesta | Un administrador, una vez por máquina | Un plugin |

No alcanza: si la casa borrada ya era la de los agentes, el accidente se repite. Conviene sumar las dos, y tener copias de seguridad igual.

**¿Se resuelve sin escribir un plugin?** Lo más grave, sí. Además del usuario aparte, un administrador puede cerrar el servicio de `pi-env` desde el `systemd` del sistema: una jaula por máquina, igual para todas las sesiones (no se probó). Separar una sesión de otra pide saber cuál es cuál, y eso lo sabe Pi.

## Primera versión

Entra: Linux, permisos por carpeta y credencial, el aviso, encender y apagar. No entra: Mac, filtro de red, Docker adentro, límites de memoria.

Lo que falta, de más a menos trabajo:

1. Una jaula por sesión y no por conexión: el agente y las terminales usan conexiones distintas. Se probó que una segunda puede entrar en la misma jaula.
2. El puente entre el servidor y los agentes, y el reenvío de puertos. [Gondolin](https://github.com/badlogic/pi-roam-gondolin), con licencia MIT, tiene un puente para copiar.
3. Quitarle a la sesión el permiso sobre las otras máquinas, y devolvérselo.
4. Ajustes, pedidos de permiso y el aviso.
5. Ver qué pasa si la caché compartida cambia mientras una sesión la usa: el kernel no garantiza el resultado.

Hecho por un agente, calculo una o dos horas, casi todas de pruebas en un Pi de verdad. En Ubuntu 24.04 un administrador tiene que cargar antes un perfil de AppArmor; desde 25.04 ya viene.

## Qué decide el dueño

1. **¿Usuario aparte sin `sudo` en cada máquina de agentes?** Recomendado, sin esperar al resto.
2. **¿Plugin propio o Sandboxes?** Propio si los agentes tienen que usar la carpeta real y los programas ya instalados.
3. **¿Red abierta en la primera versión?** Recomendado: cerrarla rompe mucho más que cerrar archivos.
