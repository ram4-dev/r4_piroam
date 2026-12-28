# Inbox: diseño

El uso está en el [README](README.md). Issue #35. Rama eligió una entrada para todo, y un número que cuenta solo lo que necesita su atención.

| Parte | Archivo |
| --- | --- |
| Lo que da un servicio | `source.web.ts` |
| Cuáles se buscan | `services.ts`, `feeds.tsx` |
| Los pedidos de los agentes | `agents.tsx` |
| Juntar | `merge.ts` |
| Qué necesita una cuenta, y los caminos a su sección | `needs.web.ts` |
| La entrada de la barra, y cuándo se oculta el botón de Pi | `rail.tsx`, `inbox.module.css` |
| Que un servicio que falla no arrastre al resto | `guard.tsx`, `broken.ts` |

## Por qué no en la bandeja de Pi

Muestra pedidos y nada más: un plugin no puede sumarle filas, filtros ni búsqueda. Disfrazar un mail de pedido copia su texto en los datos de Pi, lo deja en el Historial y solo permite contestar o rechazar (`test/pi-inbox.test.ts`). Al revés sí se puede: `RequestInbox`, `useRequest` y `RequestSheet` son públicos.

## Junta la página, no el servidor

Cada servicio le contesta a quien mira, como en su propia sección. No aparece ningún método que lea todo, así que ningún agente lo tiene, y no hay otra copia de los mensajes. La IA de WhatsApp vive dentro de un chat y no ve nada más.

`merged` no muestra nada anterior a lo más viejo que dio un servicio que tiene más: podría faltar algo en el medio.

## La fila

Una sola para los tres servicios (`ListRow`, `list.tsx`). El servicio da datos, no dibujo.

- **Una sola escala:** leído, no leído y necesita atención son tres pasos del mismo contraste, en fondo, peso y texto. Lo abierto se marca con un borde.
- **El rojo es solo de lo que necesita atención:** su punto y los números. El de lo no leído es del color informativo, y no del acento como en Correo.
- **El ancho decide, no el equipo** (`@container`): un renglón desde 44rem, dos si hay menos. En dos renglones, las etiquetas y la dirección van como texto junto a la cuenta.
- **Un chat silenciado con mensajes** se ve como leído y conserva su cantidad.

`test/inbox.browser.ts` mide 4,5:1 en cada texto, en cada nivel, en claro y oscuro, con RAM4 y con el tema de Pi. Falla si dos niveles comparten fondo o si cada uno no resalta más que el anterior.

## Salir de atención

- **Correo y WhatsApp** guardan cada uno lo suyo. Los que solo avisan no tienen dónde (`asides`): lo que pasaste a **Listo** va en una preferencia (`requests-aside`, `aside.ts`), igual en todas tus páginas. Vuelve solo si hay algo posterior (`mark`).
- **Nueve segundos después,** cuando ya no se puede deshacer, el servicio se entera: una sesión queda leída en Pi y un aviso de Automatizaciones, visto.
- **`look`** le dice a un servicio cuándo mirás una conversación: sube cada vez que la tocás y es 0 si su pestaña está oculta. Sin eso, un mail nuevo en una pestaña ya abierta quedaba pegado.
- **Lo que necesita atención se pide aparte,** entero: puede ser más viejo que las primeras 50 filas.
- **Deslizar a la derecha** es de Pi: abre su barra. Por eso las opciones salen hacia la izquierda.

## Correo solo y Correo acá

| En Correo | Acá |
| --- | --- |
| Fondo, punto y negrita en lo no leído; adjuntos, destacado, etiquetas, dirección y cantidad | Igual |
| `e`, `#`, `u`, `s`, `j`, `k` y `/` | Igual, y también en la fila enfocada |
| Archivar o borrar cierra la pestaña, con deshacer | Igual |
| Carpetas, filtro por cuenta o por dirección, traer más antiguos y buscar en el servidor | No están: **Cuentas y carpetas** → **Enviados y otras carpetas** |

## Una sola entrada

Correo y WhatsApp no vuelven a la barra por nada que les pase: Rama lo pidió así (#114). A cambio, nada de eso puede quedar escondido.

- **`needs`** dice qué cuenta, qué pasó y qué lo arregla. Suma al número y va primero en la lista, sin importar el filtro. Lo que se reintenta solo (`quiet`) se dice y no suma.
- **`places`** son los caminos a su sección, para lo que Inbox no tiene.
- **En un archivo aparte de `source.web.ts`,** porque ese lo copian también los que solo avisan. Un servicio que no los da se dice como antes: «te necesita», con **Abrir**.
- **Sin parpadeo:** la entrada se recuerda en la página (`rail-entry`). La primera vez, mientras se pregunta si hay Inbox (`data-inbox-rail="starting"`), las otras dos esperan ocultas.
- **Vuelven** si su `Feed` deja de estar dibujado: Inbox apagado, su entrada o su página rotas (`Guard`, `sectionBroke`) o el servicio roto.

`test/inbox.browser.ts` mira la barra en cada cuadro que se pinta, en cada estado.

## Lo mismo, una vez

- **`about`** dice de qué es una fila (`session:<id>`). De varias sobre lo mismo se ve una: la primera de `FIRST` (`services.ts`) que espera. Con ella en **Listo**, las demás también (`once`, `notices.ts`).
- **`origin`** es de quién es un aviso que se repite. Una persona no lo lleva: tres conversaciones con ella son tres.
- **La barra y la lista** pasan por las mismas funciones, así que cuentan igual.
- **Un collie que contestó no suma.** Pi no dice a quién le contestó, y la mayoría de las veces es a su rebaño.

## Hablar con un agente

- **Una sola forma** (`chat.tsx`), con la transcripción y los compositores de Pi. Otro plugin la abre con `asker.web.ts`: GitHub PRs, para una review. Dentro del Inbox no aparece otra caja: usa la que ya está (`Handed`).
- **Dos cajas que no se confunden:** la del agente va aparte, abajo, punteada y con nombre. Lo que se escribe ahí va por `Errands` o a su sesión: no tiene ningún camino al servicio.
- **Va como mensaje de la persona,** con los permisos de ella (`errands.server.ts`). El texto ajeno viaja aparte y escapado, así no puede cerrar su marca (`errand-text.ts`).
- **Una vez:** la caja tiene un id hasta que se manda. Los pedidos de una persona van de a uno, y si la sesión se hizo y el mensaje no salió, se reintenta en esa misma.
- **Leer uno solo** (`ReadingKind`): una cosa que se crea en la sesión y le da `read`, `file` y `draft`. No reciben cuenta ni conversación: el servidor las sabe, y en cada llamada mira que sea el agente de esa sesión y que siga permitido, antes y después de leer. Quien tiene los mensajes contribuye a `readers.ts`. También dice si la persona lo archivó, acá o en otro lado: eso la termina.
- **Por qué no Agent access:** lo lee un lector del servidor, no una sesión, y no tiene archivos ni WhatsApp.
- **Candado** (`LockKind`): la sesión muestra solo el proveedor de modelos, y un `beforeTool` rechaza toda herramienta que no sean esas tres, también las de un plugin que se instale después. Se saca con **Dejarlo trabajar en la máquina**. Es del Inbox: apagado, no hay candado. Por eso la caja vuelve siempre a una sesión nueva: elegir una con herramientas es para un solo aviso.
- **Cómo va:** Pi dice si la sesión trabaja, sin despertarla. Cuando para, su worker busca nuestra entrada y una respuesta final después. En una sesión hecha para esto, si vuelve a trabajar, el aviso también lo dice.
- **En la lista** es una capa sobre lo que da cada servicio (`withErrands`), y gana sobre **Ordenar con IA**.
- **Sumar un tipo de aviso:** en `source.web.ts` todo es opcional: `ideas`, `give`, `whole`, `reads` y `draft`. Sin nada, va lo que dice la fila.

## Ordenar con IA

- **Quién hace qué:** cada servicio da lo que no se leyó, mensaje por mensaje (`incoming.ts`, copiado como `inbox.contract.ts`). `private.ts` dice qué puede salir, `rules.ts` decide lo seguro, `ask.ts` lo que se le dice al modelo, `model.ts` el pedido, `engine.ts` y `worker.ts` la sesión que lo hace, y `sorter.ts` el orden, los topes y las fallas.
- **Sale solo lo que se sabe inocuo.** Una lista de secretos nunca está completa. Primero se escribe todo de una sola manera (NFKC, sin invisibles). Después sale cada palabra que parece una palabra, y todo lo demás es una marca fija. Lo que habla de claves no sale, ni lo que le contesta (`near`). Tampoco un número dictado con palabras, ni palabras sueltas que no son de uso común (`isLoose`): así se manda una clave que alguien pidió. Las palabras más buscadas se reconocen con un error de tipeo (`NEARLY`). `test/hard.ts` y `test/review.ts` tienen los formatos raros encontrados: uno nuevo se suma ahí.
- **Lo que alguien cita no es suyo.** `ownOf` (Correo) corta en la primera marca de cita. Si es una respuesta y no hay ninguna, no se manda. Tampoco si en lo que queda hay algo que podría empezar otra (`MAY_QUOTE`), aunque la primera se reconozca.
- **El mensaje es de un desconocido.** El modelo no tiene herramientas, ve un mensaje por vez y solo puede contestar una palabra de `LABELS`. El motivo que se ve lo escribimos nosotros, así que nada de afuera se repite.
- **Una vez, y a último momento:** se anota antes de mandarlo, por el id del mensaje y no por el de su chat, que puede cambiar. Lo último antes de mandar es volver a mirar si sigue sin leer y es para la persona.
- **Ante la duda, no toca nada.** Una conversación con algo sin clasificar sigue como la dejó su servicio. Con un solo mensaje importante sin leer alcanza, haya lo que haya después. Una pregunta en persona nunca se saca por lo que diga el modelo.
- **A quién se le cree:** conocido es a quien la persona le escribió, o quien escribió en tres días distintos a lo largo de dos semanas, hace más de una. Probado es lo que dice Google al recibirlo (`dmarc=pass`, primera línea, sin lo que va entre comillas, que lo escribe quien manda). También hace falta para lo que el modelo llama aviso de seguridad. En iCloud nadie cuenta como probado: no hay cómo saber quién puso esa línea.
- **Una respuesta rara es de ese mensaje:** si el proveedor contesta pero se niega, los demás siguen. Sin saldo, sin red o tarde, esperan todos.
- **Pregunta una sesión propia** (`engine.server.ts`, `worker.ts`). Pi entrega el acceso de un proveedor compatible solo con la revisión de su modelo, y esa la tiene el worker de una sesión. Así la clave queda en el código de Pi. No hay turno ni conversación: una `Task` pregunta con los modelos de la sesión. En disco queda el número de la pregunta; el texto, solo en memoria.
- **Lo único nuestro en el camino del pedido** es `model-request.ts`: corta otra dirección o una redirección, y pide que no piense. No mira los encabezados, donde va la clave.
- **Una actualización corta la pregunta en curso** (`Cut`). No es una falla del modelo: no avisa ni espera 10 minutos, salvo tres seguidas. Lo que no había salido se pregunta en la próxima vuelta, si el servidor de Inbox sigue siendo el mismo; lo que sí, nunca más.
- **Está sola.** Su lugar no muestra nada de Pi salvo el proveedor: ni herramientas ni la red de agentes, que hay que esconder aparte. La sesión es privada y solo acepta respuestas. Su conversación principal no tiene modelo, así que lo que alguien escribiera ahí no le pregunta a nadie; el modelo lo tiene otra, donde nadie escribe, para que el worker lo cargue.
- **No quedan lugares huérfanos.** Al arrancar, al prender y al apagar se borra todo lugar de este tipo que nadie tenga anotado (`sweepEngines`). No hace falta anotar la intención antes: el tipo alcanza para encontrarlo, muera Pi donde muera.
- **Una respuesta de más de un párrafo no se manda,** salvo el saludo (`isLong`, en Correo). Lo de otro puede venir pegado sin ninguna marca.
- **Lo que costó:** lo que facturan, aunque pase lo reservado. Si no hubo respuesta, lo que sea más.
- **Sin pensar:** va `reasoning_effort: "none"`, y nunca una forma de respuesta (`response_format`), que en nan puede llevar el pedido a otro proveedor. Si lo rechazan, se pide una vez más sin eso.
- **No se puede esconder del dueño ni de un Admin de todo el Pi:** Pi les muestra todo. No trabaja en ninguna máquina ni figura como trabajando, así que nadie la cuenta. Se saca de la barra por su icono (`data-inbox-engine`), como la entrada de Inbox.
- **Apagar gana:** cuenta lo último que se apretó, aunque lo otro termine después.
- **La plata:** se reserva antes lo más que puede costar. Si no dicen cuánto gastó, se cobra la reserva entera. Sin precio conocido se usa el de DeepSeek. El día es el de la persona.
- **La página** pone lo dicho encima de lo que da cada servicio (`sorted.ts`), en la lista y en el número de la barra. Apagado, todo es como era.
- **Lo guardado** va por huella (`nameOf`): ni direcciones ni teléfonos.
## ¿Acertó?

- **Archivos:** `use-feedback.ts` (cómo estaba marcado cada uno), `use-raised.ts` (lo que la persona subió a atención), `feedback-ask.tsx` (la pregunta), `feedback-screen.tsx` (los ajustes), `feedback.server.ts` y `feedback-store.ts` (de quién es y qué queda), `feedback-lines.ts` (el archivo).
- **Cómo estaba marcado** lo sabe la página mientras no se leyó, porque abrirlo o pasarlo a **Listo** lo borra. De uno que llegó ya leído no se sabe: se guarda la respuesta y no cuenta como acierto ni como error.
- **Lo guardado es lo que se mandaría:** pasa por el mismo `ruled` que el clasificador, con lo que se dijo antes y después. `test/traffic.test.ts` lo compara con lo que recibió el modelo. Lo que ahí no se manda queda sin palabras.
- **El mensaje lo da cada servicio,** en el servidor (`recall.ts`, copiado como `inbox-recall.contract.ts`), también si ya se leyó: para cuando la persona contesta, `IncomingSources` ya no lo tiene.
- **Qué se borró y qué quedó afuera** lo contesta el servicio (`standing`), por marcas. Se pregunta cada minuto y cuando el servicio avisa que algo cambió (`watch`).
- **No estar no es prueba.** Correo anota lo que salió de una carpeta (`lost`) y lo busca en el servidor por su `Message-ID`, en todas menos la papelera; una carpeta que no abre deja la duda. Un mail sin `Message-ID` solo se reconoce en la papelera. WhatsApp anota la marca de lo que el teléfono borró (`gone`), y del chat con cada nombre que tuvo. Una cuenta falta si Pi ya no la tiene guardada.
- **Cuál, si hay varios:** el que el clasificador llamó importante; si no se sabe, el último.
- **Lo que la persona subió** va encima de lo que diga el clasificador (`Said.raised`, `sorted.ts`), leído o no. Con la IA prendida, además se lo enseña (`correct`).
- **La huella** de un remitente o de un chat (`nameOf`) sirve para agrupar, no para esconder: quien lee los datos de Pi puede probar un número de teléfono y compararla. En el archivo exportado va un número cualquiera.
- **Como ejemplos** (`examples.ts`, `examples.server.ts`): `chosen` elige, `going` le pregunta al servicio cuáles pueden salir ahora, y `Beside.still` lo repite después de reservar la plata, como lo último antes de mandar. Si falta uno, no va ninguno: los que quedan se inclinarían para un lado. Sin ejemplos, el pedido es igual byte por byte al de antes.
- **Contra los engaños,** la garantía no depende del modelo: ni a un desconocido ni a un grupo le llega ningún ejemplo. Queda uno: quien falsifica la dirección de un conocido. Correo solo puede comprobarla en Gmail, y ahí el modelo decide como con cualquier otro. Además no se muestra nada que el clasificador puso en duda ni lo que le habla a quien clasifica (`mayTeach`), van como JSON en el mensaje, y las reglas dicen que mandan ellas.
- **El sí es para un lugar:** se guarda con el proveedor y la dirección (`feedback-examples`). Lo compara con quien clasifica cada vez.
- **Medir** (`measure.ts`): las apartadas son las más nuevas y ninguna de sus conversaciones queda entre los ejemplos. «Ayudan» pide una prueba de signos con p ≤ 0,1. Mide como si todos los remitentes fueran conocidos, así que con muchos desconocidos la mejora real es menor.
- **Afinar un modelo** con esto: [qué haría falta](../../docs/inbox-afinar-un-modelo.md).

## Sumar un servicio

1. Copiar `source.web.ts` en su plugin y servir `sourceOf("<nombre>")` desde su `web.tsx`, con `compose: ([first]) => first?.value`, y contribuirle su `Source`.
2. Mientras un `Feed` con `instead` esté dibujado, no mostrar su entrada de la barra (`elsewhere.ts` de WhatsApp).
3. Sumarlo en `services.ts` y en `useServices`. Si solo avisa, con `asides` y `href` alcanza: no guarda nada ni dibuja una conversación (`source.tsx` de Automatizaciones).

Lo sirve el servicio, y no Inbox, porque contribuir a algo que nadie sirve deja un error en la página de quien no tiene Inbox. Los archivos se copian porque un plugin instalado solo no puede importar de otro.

**Correo** sirve `ram4.mail.source` desde 0.5.0, con una copia igual de este archivo (`test/services.test.ts`). `answers: false` dice que desde ahí no se contesta todavía. Sin eso, Inbox no dice de dónde sale ni para quién: lo dice el editor de Correo, porque al reenviar o al cambiarlo no es quien está en la fila.

**WhatsApp** publicó el suyo en 0.2.0, más angosto y con la misma forma. No se tocó: `test/services.test.ts` comprueba que entra.

## Ningún pedido se pierde

El botón de Pi se oculta solo con `data-inbox-rail="whole"`, que exige que los pedidos hayan contestado, que haya tantas filas como dice la cuenta y que ninguno haya fallado al dibujarse. Lo demás lo deja a la vista: un error, una entrada que no carga, el plugin apagado. Si Pi le cambia el nombre al botón, la regla no encuentra nada que ocultar.

`test/inbox.browser.ts` rompe una copia del plugin de cinco maneras y comprueba que el botón esté y que el pedido se pueda abrir.

## Falta

- Filtrar por persona, y unir a mano a la misma persona en dos servicios. `person` y `people` ya están en el contrato.
