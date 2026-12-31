# El respaldo deja sin escribir a cada sesión nueva

Para informarlo en https://github.com/earendil-works/pi/issues/new?template=bug.yml, como [el latido](latido.md): el
issue lo escribe una persona, en inglés y en menos de una pantalla.

## Los hechos, para contarlos con tus palabras

1. **Qué se ve:** con el respaldo de Pi encendido y un destino lento, una sesión nueva tarda minutos en empezar. Su
   proceso está listo en 2 segundos y después no usa CPU ni disco.
2. **En el registro:** `the settings not ready in 10000 ms` por cada sesión nueva.
3. **Cómo repetirlo:** respaldo a una carpeta, un destino que tarda 90 segundos en tomar los datos del servidor, y el
   servidor con 0,7 de CPU. Mandarle un mensaje a una sesión recién creada tardó 217 s; con el destino rápido, 3 s.
4. **Versiones:** probado en Pi Roam 1.10.0. En 1.11.0 las mismas líneas siguen igual; no se probó.

## La cadena

| Dónde | Qué hace |
| --- | --- |
| `plugins/backup/worker.ts:32` | Enciende el registro de cambios cuando la sesión ya escribió algo. Por eso su primera subida es siempre una copia entera |
| `chord`, `dist/sync/client.js:100` | Empieza a exportar esa copia **antes** de pedir el turno de subida (línea 116). Exportar retiene todo lo que la sesión quiera guardar |
| `plugins/backup/server.ts:124` | Antes de dar el turno, sube los datos del servidor y espera. Sube hasta ponerse al día: si el servidor sigue escribiendo, da otra vuelta |
| `plugins/harness/runtime.ts` | La sesión no puede guardar sus ajustes ni el mensaje, así que quien se lo mandó espera sin límite |

**Cambio posible:** pedir el turno y subir los datos del servidor antes de empezar a exportar.
