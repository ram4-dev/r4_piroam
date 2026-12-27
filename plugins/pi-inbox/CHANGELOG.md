# Changelog

## [0.9.0]

- **Tus respuestas como ejemplos para la IA,** en **Ajustes del Inbox**. Apagado hasta que veas cuáles saldrían, a quién, y digas que sí. Con cada mensaje a clasificar van hasta 6: las más parecidas, tantas de sí como de no, y primero donde se había equivocado. Siempre tapadas.
- **Se corta con un toque.** Una respuesta que borrás, o un chat que silenciás, deja de salir en el momento.
- **Un engaño no aprende el truco:** con un mensaje de un desconocido o de un grupo no va ningún ejemplo.
- **Medir si ayudan:** compara 30 de tus respuestas sin ejemplos y con ejemplos. Si hay pocas, dice que todavía no alcanza.

## [0.8.4]

- Ordenar con IA tapa también los números romanos.
- Un proveedor que no acepta apagar el razonamiento se entiende aunque lo diga de otra forma. Uno que bloquea un mensaje no lo recibe dos veces.
- Al pedirle algo a un agente, la lista no muestra las sesiones internas de ningún plugin.

## [0.8.3]

- El resaltado de lo que falta leer y de lo que te espera es del mismo tono que lo elegido en la barra, también en claro.
- **Listo** es verde: ya no se confunde con el resaltado de su fila.
- **Cuentas y carpetas** tiene su propio ícono: había dos engranajes iguales.
- La caja **Al agente** tiene una línea simple en lugar del borde punteado.

## [0.8.2]

- Al pedirle algo a un agente, la lista no muestra la sesión con la que Feed le pregunta a su modelo.

## [0.8.0]

- **Hablar con un agente sobre lo que estás viendo,** sin salir de ahí: al pie de cada mail, chat, pull request o falla hay una caja **Al agente**. Lo que escribís ahí no le llega a nadie más. Tecla `a`, o **Pedir a un agente** en la fila.
- Las sugerencias se mandan con un toque. La charla crece sobre el aviso, se achica con Escape y sigue ahí cuando volvés.
- **Lee solo eso:** la conversación entera, sus archivos y lo que llegue en ella. Antes de mandar ves cuánto, y podés achicarlo. Se corta con un toque, con **Listo**, o al archivar el mail, el chat o la sesión.
- **Empieza sin poder tocar nada:** ni terminal, ni archivos de la máquina, ni otras sesiones. **Dejarlo trabajar en la máquina** abre eso para esa charla.
- Una respuesta que prepara queda en la caja de siempre: la mandás vos. Necesita Correo 0.7.0 y WhatsApp 0.4.0.
- El aviso dice quién lo tiene y sale de **Necesitan tu atención**. Vuelve cuando el agente contesta o falla.
- Una falla se abre acá, con el enlace a su lugar.

## [0.7.1]

- **¿Acertó?** Al tocar **Listo** en un mail o chat marcado como importante, pregunta en el mismo aviso si lo era. Un toque alcanza; si no contestás, se va sola y no guarda nada. **Deshacer** borra también la respuesta.
- **Esto era importante,** en la fila y al pie del mensaje: para lo que no se marcó y debía marcarse. Lo sube a **Necesitan tu atención** hasta que toques **Listo**, con la IA prendida o apagada. Reemplaza a **Es importante**.
- **Ajustes del Inbox,** con la rueda junto a los filtros: cuántas veces acertó, ver, corregir, borrar y exportar tus respuestas, cuánto se guardan, y dejar de preguntar.
- Guarda lo mismo que se le mandaría a la IA, ya tapado, también con la IA apagada: queda en tu Pi, solo para vos. Con un Correo o un WhatsApp anterior a esta versión, guarda la respuesta sin palabras.

## [0.7.0]

- **Ordenar con IA con cualquier proveedor de tu Pi,** también uno compatible, como nan. Usa el que ya cargaste: no hay que volver a poner la clave.
- La clave ya no se pide desde Inbox. Pregunta una sesión propia, sin herramientas, donde no se escribe ningún mensaje. No aparece en la barra ni en Inbox, y se borra al apagarlo.
- A un modelo que piensa antes de contestar se le pide que no lo haga: gasta menos y contesta enseguida.

## [0.6.0]

- **Ordenar con IA,** apagado hasta que lo prendas. Un modelo de tu Pi dice qué mensaje nuevo de Correo y WhatsApp te necesita: algo que se rompió, que vence hoy, o alguien que te pide algo. Lo que es charla o publicidad deja de sumar. Necesita Correo 0.6.4 y WhatsApp 0.3.2.
- **Qué sale:** el remitente, el asunto y las primeras palabras (240 letras como mucho) de cada mensaje nuevo, una sola vez, con todo número, enlace y dirección tapado. Lo que habla de códigos o claves no se manda. Antes de prenderlo dice quién lo recibe.
- **Tiene tope:** 300 mensajes y 3 centavos de dólar por día. Al llegar, o si la IA falla, siguen las reglas de siempre.
- **Se corrige:** **Es importante** y **No es importante**, en el menú de cada fila, ganan y se recuerdan para ese remitente. **Siempre** y **Nunca** no se consultan con la IA.
- Se apaga con un toque, desde la línea que avisa que está prendido.
- Al abrir, la pregunta de una sesión ya no aparece un instante como «Te contestó» antes de mostrarse.

## [0.5.2]

- **Una sola entrada en la barra, siempre.** Correo y WhatsApp ya no vuelven a la barra cuando una cuenta te necesita, no está conectada o está cargando, ni por un instante al abrir la página. Vuelven solo si apagás Inbox o si Inbox falla, su entrada o su página. Con Correo 0.6.3 y WhatsApp 0.3.1.
- **Lo que necesita una cuenta se ve arriba de la lista** y suma al número: qué cuenta, qué pasó y un botón que lo arregla.
- **Cuentas y carpetas:** un botón nuevo junto a la búsqueda lleva a Enviados y las otras carpetas, a tus cuentas, a todos tus chats y al teléfono vinculado.

## [0.5.1]

- Un aviso de un plugin, como el de una máquina sin lugar, dice «Te avisa», y qué le falta en tu idioma: no frenó a nadie.

## [0.5.0]

- **Pull requests que te necesitan,** con GitHub PRs 0.8.0: te pidieron una revisión, pidieron cambios, hay conflictos o fallaron los checks. Una fila por pull request, que se abre ahí mismo. **Listo** la saca hasta que le pase algo nuevo.
- Un límite o un borrador abierto ya no dice al pie que tu respuesta sale por ahí.

## [0.4.0]

- **Todo en la misma lista:** además del correo, los chats y las preguntas de tus agentes, las sesiones que fallaron o te contestaron y no leíste, los avisos de tus collies y de las automatizaciones, los límites por agotarse y los borradores que te dejan los agentes. Cada plugin da lo suyo; si uno no está, no se nota.
- **Una sola fila por cosa:** una sesión que te pregunta y además contestó aparece una vez.
- **Lo repetido se agrupa:** tres o más avisos del mismo remitente se ven como uno, que se abre con un toque.
- Tocar un aviso lleva al lugar exacto y lo saca de atención.
- **Listo** en un mail también lo marca como leído, con Correo 0.6.2. **Deshacer** lo vuelve a no leído.

## [0.3.0]

- **Listo, siempre a la vista:** cada fila que necesita tu atención tiene su botón, también en el celular. Un toque y sale, en Correo, WhatsApp y Agentes, con **Deshacer**.
- **Marcar todo como listo,** con confirmación.
- **Mantener apretada una fila,** deslizarla a la izquierda o el botón derecho del mouse muestran todo lo que se puede hacer, con palabras: leído, no leído, archivar y lo demás.
- **Un pedido de un agente en Listo** sale de atención y sigue en la lista, como **Sin contestar**. No se le contesta nada.
- **Una sola lista al abrir:** arriba lo que necesita tu atención, y debajo el resto por hora. Ya no abre con el último filtro. Los filtros están detrás de un botón, se ve cuando hay uno puesto y se quitan con un toque o al salir.
- El número de la barra, el de la lista y las filas dicen siempre lo mismo.
- Volver a tocar un mail que ya estaba abierto en otra pestaña lo saca de atención. Antes quedaba pegado.

## [0.2.4]

- Con un Correo que envía, ya no dice al pie de un mail para quién sale: lo dice su editor, y puede ser otro.
- Las teclas no actúan mientras escribís en ese editor.

## [0.2.3]

- **Necesitan tu atención** es el nuevo nombre de «Te esperan». Esas filas son las que más resaltan, con el punto rojo y el motivo. Nada más es rojo en la lista.
- **Un mail necesita tu atención** si es importante y no lo abriste, con Correo 0.5.3. Los chats y los pedidos de tus agentes siguen con su regla.
- El ✓ se llama **Listo**. Después se puede elegir **Siempre** o **Nunca de este remitente**, y deshacerlo.

## [0.2.2]

- **Lo no leído se ve de un vistazo,** como en Correo: fondo propio, un punto, y el nombre, el asunto y la hora en negrita. Lo leído queda sin fondo y más gris. Lo abierto tiene un borde.
- **Te espera** es una etiqueta roja, aparte de leído o no leído. Nada más es rojo en la lista.
- **La lista usa todo el ancho,** en un renglón por conversación, hasta que abrís algo. La flecha junto a **Inbox** vuelve a ella y conserva las pestañas. En el celular, dos renglones.
- **Vuelve lo que Correo ya mostraba** en cada fila: adjuntos, destacado, etiquetas, cuántos mails tiene y a qué dirección llegó. Necesita Correo 0.5.2.
- **Marcar como leído o no leído** desde la fila, y las teclas de Correo: `e`, `#`, `u` y `s`.
- Al archivar o borrar un mail abierto se cierra su pestaña, y se puede deshacer. Antes quedaba una pestaña vacía.

## [0.2.1]

- **Primer contacto,** con Correo 0.5.1: quien te escribe por primera vez y quizá no es una persona no suma. Está plegado al pie de **Te esperan**.
- Después de tocar ✓ en un mail se puede decir que ese remitente nunca espera respuesta, y deshacerlo.

## [0.2.0]

- **Correo está en la lista,** con sus cuentas: se lee, se archiva y se busca junto con lo demás. Necesita Correo 0.5.0. Todavía no envía: la lista lo dice.
- Un servicio sin cuentas se dice en una línea, y no como un problema.

## [0.1.0]

- Una sola lista con tus chats de WhatsApp y lo que te piden tus agentes, con un número: lo que te espera.
- Filtros, búsqueda en todo, abrir y contestar ahí mismo. Recuerda el último filtro.
- Correo todavía no está: sigue en su entrada, y la lista lo dice.
