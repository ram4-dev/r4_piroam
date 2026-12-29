# El video de «Vos»

Cuenta que ya no hace falta leer pilas de texto: en «Vos» ves solo lo que te necesita. 45 segundos, 1920 × 1080, 60 cuadros por segundo, con una voz que susurra y música suave. Se entiende también sin sonido. El mp4 no está en el repo: se rehace con un comando.

Cada cuadro es el producto andando en un Pi de prueba. La historia es inventada: Sofi lanza Maceta, una app para acordarse de regar las plantas.

## Guion

Lo que se dice aparece escrito, palabra por palabra, directo sobre la imagen.

| Plano | Qué se ve | Qué se dice |
| --- | --- | --- |
| `pila` | El chat con el rebaño, lleno de informes que pasan. Un clic en **Vos** y queda el campo, con «Nada te espera» | Basta de leer pilas de texto. · Ya no hace falta. |
| `lobby` | De cerca, los collies con sus ovejas; se abre al campo entero | Cada oveja es un agente trabajando. |
| `beta` | Una oveja y su collie levantan la señal roja y entra un aviso. Sofi abre la tarjeta y toca **Abrir la beta** | Vos ves solo lo que te necesita. · Un toque… |
| `beta`, segunda parte | La oveja que esperaba vuelve con las demás | …y siguen. |
| `tarjetas` | Elige un ícono entre tres, mira cuántos usan la beta y compara la pantalla de antes con la de ahora | Una imagen, para elegir. · Un número, sin vueltas. · Te muestra lo justo para decidir. |
| `chat` | Escribe «¿Llegamos hoy?» y el collie contesta en la misma tarjeta | Una pregunta… · …y te contesta ahí mismo. |
| `noche` | Anochece y el rebaño que terminó entra al corral | Sin pilas de texto. Solo lo que hace falta. |

Lo que se dice, en qué momento cae cada palabra y todo lo inventado están en [textos.es.json](textos.es.json). Para otro idioma, copiá ese archivo, cambiá `idioma` y los textos, y pasalo en `TEXTOS`. La interfaz sale en ese idioma si el plugin lo tiene.

## Rehacerlo

Hace falta el entorno de [CONTRIBUTING](../../CONTRIBUTING.md#preparar-el-entorno), con las dependencias de `pi-captains` y `pi-ram4-look` enlazadas, `ffmpeg` y un Python con `pillow` y `numpy`. `musica.py` pide además `scipy`.

```sh
CHROMIUM_BIN=/ruta/a/chromium PYTHON=/ruta/a/python docs/video/hacer.sh
```

Deja `vos-voz.mp4`, `vos-voz-liviano.mp4` y un cuadro por segundo en `vistas/`, en la carpeta `video-obra` de al lado del clon (`VIDEO_OBRA` la cambia). Usa unos 3 GB de disco. En una MacBook Air tarda 22 minutos; anda igual en Linux. Los cuadros quedan en `cuadros/`: borralos al terminar.

**La carpeta de trabajo la crea el script**, que borra y rehace lo que hay adentro. Por eso `VIDEO_OBRA` tiene que ser una que no exista, o la que creó otra vez. Se niega si es otra carpeta que ya existía, si está dentro del repo o si es tu carpeta personal, `/` o vacía.

- **Un plano solo:** `docs/video/hacer.sh beta`. Con `montar` al final, también arma el video.
- **Una prueba corta:** `SEGUNDOS=1 docs/video/hacer.sh beta` captura solo el primer segundo de ese plano. Sirve para ver que anda, no para armar el video: después capturá el plano entero.
- **Cambiar la cámara o dónde va un texto:** editá [montaje.json](montaje.json) y corré `docs/video/hacer.sh montar`. No vuelve a capturar.
- **La voz:** un mp3 por frase, con los nombres de `voz` en los textos (`pila.mp3`, `falta.mp3`…), en la carpeta que diga `VOCES`. No están en el repo. Sin ellos el video sale igual, sin voz. Con otra voz hay que corregir en los textos cuándo cae cada palabra.
- **La música:** `python musica.py <herramientas/musica.py de ram4-dev/presentation> musica.wav`, y su ruta en `MUSICA`. Sin ella sale sin música. Si el video no es de Ramiro, usá una tuya: ver [Origen de cada cosa](#origen-de-cada-cosa).
- **Cambiar solo el sonido:** `python montar.py <obra> textos.es.json sonido`. No toca la imagen.
- **`VIDEO_TMP`** tiene que ser una ruta corta: ahí van los sockets del Pi de prueba.

## Cómo está hecho

| Archivo | Qué es |
| --- | --- |
| `set.ts` | El Pi de prueba: tres collies inventados, cada oveja una sesión con un modelo que contesta por guion |
| `planos.ts` | Qué pasa en cada plano y en qué segundo |
| `reloj.js` | El reloj de la página: nada se mueve hasta que se le pide el cuadro siguiente |
| `capturar.ts` | Saca cada cuadro al triple de tamaño |
| `dibujos/dibujos.ts` | Los íconos y pantallas de la app inventada |
| `montar.py`, `montaje.json` | La cámara, el puntero, las letras, el sonido y los cortes |
| `musica.py` | La versión corta del tema, con el último acorde en el cartel del cierre |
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

- **Voz:** «Melody - Meditative & Gentle», argentina, de la biblioteca de ElevenLabs, hecha en su web con Eleven v4 y la indicación `[whispers]`. Donde volvía a voz plena se le sacó el tono, para que susurre de punta a punta. **Se hizo con el plan gratis, que no permite uso comercial**, y puede hacer falta nombrar a ElevenLabs donde se publique. Para un uso comercial hay que rehacerla con un plan pago o usar otra voz.
- **Música:** «First light», para piano, de Ramiro. La compone por síntesis el script de [presentation](https://github.com/ram4-dev/presentation), sin samples. **Ese repo no tiene licencia: la música es solo para los videos de Ramiro.** Si rehacés el video, poné la tuya en `MUSICA`. Va unos 17 dB por debajo de la voz mientras habla y unos 8 cuando calla.
- **Brisa y clics:** los genera `montar.py`.
- **Dibujos de la app:** hechos para este video.
- **Letra:** Niphra Sans, la de Pi.
- **El collie y el logo** son la marca de RAM4 y no entran en la licencia MIT del repo.
