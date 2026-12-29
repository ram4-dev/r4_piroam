# El chat del dueño ("Vos")

Un collie tiene dos chats. En **Rebaño** habla con sus sesiones: informes, avisos, automatizaciones y sus propios pasos. En **Vos** ves solo lo que él decide mostrarte, de a una pieza por pantalla, y le contestás.

![Una decisión y la pantalla tranquila, en una computadora y en un celular, con el rebaño en el campo de fondo](vos.webp)

La app de las capturas es inventada.

## Cómo se usa

- **Pasar y volver:** deslizá hacia los costados, sobre la imagen o sobre el vidrio. En la computadora, las flechas.
- **Qué va primero:** lo que te espera, después lo que salió mal, después lo que hay para mirar. Arriba del texto dice cuántas quedan ("Te espera · 1 de 3").
- **Contestar:** con los botones. Hay unos segundos para deshacer, más si gasta plata o no se puede volver atrás. Recién entonces le llega al collie.
- **Lo que el collie te pregunta por su cuenta,** con la pregunta de Pi, es una pieza más: su texto, sus opciones o un campo para tu respuesta. **«Ya no hace falta»** la cierra y el collie se entera. Si la retira él mientras la mirás, lo dice.
- **Desde el Inbox de Pi:** lo que espera tu respuesta también está ahí, una sola vez. Contestado en un lado, se cierra en el otro. Si lo rechazás ahí, en **Vos** queda como «Preferiste no contestar» y el collie se entera. A los 7 días Pi lo saca del Inbox, y en **Vos** sigue esperando. Si el collie cambia la pregunta, la vieja se cierra y aparece la nueva.
- **Después:** deslizá hacia abajo o tocá el reloj. Va al final y vuelve la próxima vez.
- **El detalle:** deslizá hacia arriba o tocá el título. Están lo que hablaron de esa pieza y el último informe de la sesión que la hizo.
- **Escribir:** el campo está siempre abajo y dice sobre qué es. Al tocarlo podés pasar a «Otra cosa». Lo que dejás a medio escribir queda con su pieza.
- **Lo que hablamos** y **la lupa**, arriba: todo lo que se dijeron y todo lo que te mostró, por día y con un buscador.
- **Si llega algo mientras mirás otra cosa,** aparece un aviso chico y nada se mueve.
- **Sin conexión,** lo que escribiste dice «Mandando» y sale solo cuando vuelve, aunque recargues. Se manda una sola vez.
- **Si el collie dijo algo solo en Rebaño,** ahí queda sin leer: ese botón lleva un punto y, sin nada pendiente, dice «Hay algo sin leer en Rebaño», con el botón para ir.
- **«Dijo además: …»** es lo que agregó al terminar una vuelta en la que te mostró algo. Va en la última pieza, entero en su detalle, y en «Lo que hablamos». Si ya la habías visto, vuelve a aparecer.
- **Si algo tuyo no se pudo mandar,** queda abajo con sus primeros dos renglones, también si habías salido, para volver a escribirlo o descartarlo. Tocalo y lo ves entero.
- **Si no pudo contestarte,** lo dice en vez de «Te lee enseguida».
- **De fondo está el campo del Lobby,** en vivo, con este collie y sus ovejas y nadie más. Tocá una oveja y ves qué hace, su último informe y la entrada a su sesión. Con más de 30, se dibujan primero las que te esperan, las que fallaron y las que trabajan.
- **El fondo se elige** abajo, cuando no te espera nada: Campo, Quieto o Color. Se detiene solo mientras escribís o deslizás, y con poca batería si el navegador la dice (Safari no).
- **Si el navegador no puede dibujar el campo,** queda un pasto liso, todo lo demás anda igual y el fondo se elige entre Quieto y Color.
- **Si algo no entra, se desplaza** dentro de la tarjeta, en cualquier ventana: con el dedo, la rueda, `↓` y `↑`, o `Av Pág`. Los botones quedan siempre enteros y a la vista. Se cuida desde 768 × 640 en una computadora y 360 × 568 en un celular; en una ventana todavía más baja, los botones también pueden quedar más abajo.
- **Si no queda lugar para la imagen, la cifra o el botón de escuchar** arriba del texto, van adentro, debajo del título.
- **Con el dedo,** hacia arriba o hacia abajo se desplaza lo que tiene más para leer. Para ver el detalle o dejarlo para después ahí, tocá el título o el reloj.
- **Los nombres de las imágenes** van debajo de cada una si entran todos en dos líneas. Si no, ves el nombre completo de la que estás mirando.
- **Con nada pendiente** ves el campo entero y cómo va cada trabajo. Con el fondo en Color, el rebaño está en una loma, cada oveja tan arriba como su trabajo. Cada una dice lo mismo que en la pestaña **Rebaño**: «Trabajando», «En revisión», «Espera a…». Dice que una sesión te espera solo si ahí hay algo para contestar. Si el collie te dejó algo pendiente de ella, dice qué, con sus palabras.

Con el teclado: `← →` pasar, `1 2 3` los botones, `D` después, `↓ ↑` seguir leyendo si hay más, `↑` el detalle, `Espacio` ver o escuchar, `E` escribir, `B` buscar, `?` esta lista.

## Qué puede mostrar

Texto, trabajo (una sola tarjeta que cambia de etapa), decisión, pregunta, elegir entre imágenes, algo que salió mal, antes y después, imágenes, video, audio, número con barras y «probá esto». Son datos, nunca HTML: el collie no puede poner código en la página.

- **Imágenes** PNG, JPEG, WebP, GIF o AVIF de hasta 8 MB, y **videos** MP4 o WebM de hasta 40 MB. Se copian al Pi cuando los muestra.
- **El audio** lo dice la voz de tu equipo, solo cuando tocás. Nada suena solo.

## Quién ve y quién contesta

Lo ve quien puede leer la bitácora del collie. Contesta y escribe quien puede mandarle mensajes. Muestra solo el collie: ninguna sesión de su rebaño.

## El aspecto

Los colores salen del tema de Pi y de tu paleta. Con [Glass look](../../pi-glass-look/README.md) encendido, lo que flota es de su vidrio, con sus valores.

## Cómo está hecho

| Archivo | Qué es |
| --- | --- |
| `you-pieces.ts` | Qué es una pieza, cómo se lee lo que manda el modelo, y en qué orden se miran |
| `you-contract.ts`, `you.ts`, `you-store.ts` | El contrato, quién puede qué, y dónde se guarda |
| `you-media.ts`, `you-send.ts`, `you-shelf.ts`, `you-disk.ts`, `you-route.ts` | Los archivos: cuáles se aceptan, cómo viajan, dónde quedan y cómo los pide la página |
| `you-asked.ts` | Lo que el collie pregunta por su cuenta, como pieza |
| `you-asks.ts` | El pedido de Pi de cada cosa que espera respuesta: lo abre, lo cierra, y decide quién contestó primero |
| `you-tool.ts` | La herramienta `show` del collie, y la red para una respuesta que se olvidó de mostrar |
| `you-outbox.ts` | Lo que dijiste y el servidor no confirmó: queda en tu equipo y sale una sola vez |
| `you-deck.ts` | El mazo: el orden mientras mirás, y dónde entra lo que llega |
| `you-screen.tsx`, `you-top.tsx`, `you-covers.tsx` | La pantalla, que junta todo; lo de arriba; y cuánto tapa el vidrio |
| `you-flock.ts` | Qué hace cada sesión, por la misma regla que la pestaña Rebaño, la barra y el Lobby |
| `you-stage.tsx`, `you-words.tsx`, `you-field.tsx` | La pieza, lo que se dice de ella sobre el vidrio, y la loma |
| `you-write.tsx`, `you-book.tsx`, `you-viewer.tsx`, `you-said.tsx` | Dónde escribís, las ventanas, las imágenes en grande, y cómo se lee lo tuyo en el chat del rebaño |
| `you-room.tsx` | Cómo se reparte el alto de la pantalla, y lo que se desplaza de una tarjeta |
| `you-ground.tsx`, `you-herd.ts`, `you-back.ts` | El campo de fondo, a quién dibuja, y cuál fondo eligió cada uno. El dibujo es el del Lobby (`lobby-stage.ts`) |
| `you-gestures.ts`, `you-hold.ts`, `you-voice.ts`, `you-heard.ts`, `you-file.ts` | El dedo y las teclas, deshacer, la voz, lo que ya viste y las direcciones de los archivos |

`npm run test:browser` prueba el recorrido entero; `YOU_BESIDE` dice qué looks poner al lado.
