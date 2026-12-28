# El video de «Vos»

Presenta el campo del Lobby, el chat del dueño con su collie y las tarjetas que se contestan de un toque. 44 segundos, 1920 × 1080, 60 cuadros por segundo, sin sonido. El mp4 no está en el repo: se rehace con un comando.

Cada cuadro es el producto andando en un Pi de prueba. La historia es inventada: Sofi lanza Maceta, una app para acordarse de regar las plantas.

## Guion

| Plano | Qué se ve | Cartel |
| --- | --- | --- |
| `lobby` | De cerca, un collie con sus ovejas; se abre al campo entero, con tres rebaños trabajando | Hoy sale una app. · Cada oveja es una sesión trabajando. |
| `beta` | Una oveja y su collie levantan la señal roja y entra un aviso. Sofi abre la tarjeta y toca **Abrir la beta** | Si te necesita, te avisa. · Contestás con un botón. |
| `beta`, segunda parte | La oveja que esperaba vuelve con las demás | Y el rebaño sigue. |
| `tarjetas` | Elige un ícono entre tres, mira cuántos usan la beta y compara la pantalla de antes con la de ahora | Elegís mirando. · Cómo va la beta. · Antes y ahora. |
| `chat` | Escribe «¿Llegamos hoy?» y el collie contesta en la misma tarjeta | Le escribís a tu collie. · Te contesta ahí mismo. |
| `noche` | El rebaño que terminó entra al corral mientras anochece | Y salió. · Pi Roam · Collies |

Los carteles y todo lo inventado están en [textos.es.json](textos.es.json). Para otro idioma, copiá ese archivo, cambiá `idioma` y los textos, y pasalo en `TEXTOS`. La interfaz sale en ese idioma si el plugin lo tiene.

## Rehacerlo

Hace falta el entorno de [CONTRIBUTING](../../CONTRIBUTING.md#preparar-el-entorno), con las dependencias de `pi-captains` y `pi-ram4-look` enlazadas, `ffmpeg` y un Python con `pillow` y `numpy`.

```sh
CHROMIUM_BIN=/ruta/a/chromium PYTHON=/ruta/a/python docs/video/hacer.sh
```

Deja `vos.mp4`, `vos-liviano.mp4` y un cuadro por segundo en `vistas/`, en la carpeta `video-obra` de al lado del clon (`VIDEO_OBRA` la cambia). Usa unos 3 GB de disco. En una MacBook Air tarda 22 minutos; anda igual en Linux. Los cuadros quedan en `cuadros/`: borralos al terminar.

- **Un plano solo:** `docs/video/hacer.sh beta`. Con `montar` al final, también arma el video.
- **Cambiar la cámara o dónde va un cartel:** editá [montaje.json](montaje.json) y corré `docs/video/hacer.sh montar`. No vuelve a capturar.
- **`VIDEO_TMP`** tiene que ser una ruta corta: ahí van los sockets del Pi de prueba.

## Cómo está hecho

| Archivo | Qué es |
| --- | --- |
| `set.ts` | El Pi de prueba: tres collies inventados, cada oveja una sesión con un modelo que contesta por guion |
| `planos.ts` | Qué pasa en cada plano y en qué segundo |
| `reloj.js` | El reloj de la página: nada se mueve hasta que se le pide el cuadro siguiente |
| `capturar.ts` | Saca cada cuadro al triple de tamaño |
| `dibujos/dibujos.ts` | Los íconos y pantallas de la app inventada |
| `montar.py`, `montaje.json` | La cámara, el puntero, los carteles y los cortes |
| `revisar.py` | Busca cuadros repetidos y saltos. Los cambios de golpe que nombra tienen que caer donde cambia una tarjeta |

## Lo que no es tal cual

- **El tiempo.** Se captura cuadro por cuadro. Se ve a la velocidad del producto, pero no es una grabación en vivo.
- **Las esperas.** El modelo es de prueba y contesta cuando dice el guion. Uno de verdad tarda más. Después de contestar la tarjeta se cortan 2,5 segundos, los que da el producto para deshacer.
- **El anochecer.** El producto pasa de claro a oscuro de una vez, según el tema. Acá se funden los dos.
- **El campo detrás del chat** se dibuja a 60 cuadros por segundo. En el producto son 16, para gastar menos batería. En el Lobby no se toca nada.
- **El pase de una tarjeta a otra** dura 0,46 segundos con una curva parecida a la del navegador, que no deja manejar la suya.
- **Los rebaños** se mueven al azar, como en el producto: cada vez que se rehace, las ovejas andan por otro lado.
- **El puntero** se dibuja en el montaje, en el lugar exacto donde está el mouse.

## Origen de cada cosa

Los dibujos de la app se hicieron para este video. La letra es Niphra Sans, la de Pi. No hay música ni nada de terceros. El collie y el logo son la marca de RAM4 y no entran en la licencia MIT del repo.
