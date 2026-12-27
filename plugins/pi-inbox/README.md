# Inbox

Una sola lista con todos tus avisos: tu correo, tus chats de WhatsApp, lo que te piden tus agentes y lo que avisan los demás plugins. Cada persona ve solo lo suyo.

**Viene apagado.** Para usarlo, encendé **Inbox** en Plugins.

## Uso

- **En la barra:** una entrada, **Inbox**. El número rojo es lo que necesita tu atención: conversaciones, y cuentas con un problema. Correo, WhatsApp y la bandeja de Pi dejan de mostrar la suya, pase lo que pase con sus cuentas.
- **La lista:** todo junto. Arriba, lo que necesita tu atención; debajo, el resto, de lo más nuevo a lo más viejo. Cada fila dice de qué servicio y cuenta es.
- **Cuentas y carpetas:** el engranaje junto a la búsqueda. Lleva a Enviados y las otras carpetas, a tus cuentas de correo (ver, agregar la primera u otra), a todos tus chats y al teléfono vinculado.
- **Listo:** saca una fila de atención con un toque, y se deshace. **Marcar todo como listo** las saca a todas, después de confirmar.
- **¿Era importante?** Después de **Listo** en algo marcado, lo pregunta en el mismo aviso. Si no contestás, se va sola. Al marcar varios juntos no pregunta. Si a un remitente le contestaste tres veces lo mismo, pregunta una de cada cinco.
- **Esto era importante:** para lo que no se marcó. Está entre las opciones de la fila y al pie del mensaje abierto. Queda anotado y sube a **Necesitan tu atención** hasta que toques **Listo**, aunque ya lo hayas leído.
- **Más opciones:** mantené apretada una fila o deslizala a la izquierda; con el mouse, botón derecho.
- **Cómo se lee:** lo no leído tiene fondo, un punto y negrita; lo leído queda en gris; lo abierto, con un borde. Lo que necesita tu atención resalta más que todo, con el punto rojo y el motivo.
- **Filtrar:** el botón junto a la búsqueda. Mientras hay un filtro, la lista lo dice y ofrece **Ver todo**. Al volver a entrar no queda ninguno.
- **Buscar:** en todos los servicios a la vez.
- **Abrir:** al lado, en una pestaña, y la lista se angosta. La flecha junto a **Inbox** la devuelve a todo el ancho; en el celular, a pantalla completa. Mirar un chat no avisa que lo leíste.
- **Un mail** se abre como en Correo: queda leído, con sus imágenes y sus enlaces. Si tu versión de Correo todavía no envía, lo dice al pie.
- **Contestar:** ahí mismo. En un chat, al pie dice por dónde sale, desde qué cuenta y para quién; en un mail lo dice su editor. A un agente se le contesta con el formulario de Pi.
- **Primer contacto:** quien te escribe por correo por primera vez y quizá no es una persona. No suma; está plegado al pie de **Necesitan tu atención**.
- **Al acercar el mouse a una fila:** leído o no leído, silenciar, archivar y borrar, según el servicio. Se deshacen por unos segundos. Después de **Listo** en un mail podés elegir **Siempre** o **Nunca de este remitente**.
- **Teclas:** `a` habla con un agente, `/` busca, `j` y `k` recorren la lista, `Enter` abre. En un mail: `e` archiva, `#` borra, `u` lo marca como leído o no leído; abierto, `s` lo destaca.

**Qué necesita tu atención:** un mail importante, [hasta que lo abrís](../pi-mail/README.md#qué-necesita-tu-atención); un [chat](../pi-whatsapp/README.md#uso), hasta que lo mirás; el pedido de un agente, hasta que contestás o lo pasás a **Listo**. Un pedido en **Listo** queda en la lista como **Sin contestar**. Si la sesión se archiva o el pedido vence, sale solo.

## Qué avisa cada uno

| De | Qué entra |
| --- | --- |
| Correo y WhatsApp | Todo; arriba, lo que necesita tu atención |
| Agentes | Sus preguntas y permisos |
| Sesiones | Las que fallaron, y las que te contestaron y no leíste |
| Collies | El collie que falló. Una sesión de su rebaño, solo si falló y el collie no la miró en media hora. Que un collie contestó se ve sin leer, pero no suma: también contesta a su rebaño y a sus automatizaciones |
| Automatizaciones | La que falló, se pausó sola o espera lugar, y los avisos que pediste |
| Límites | Cuando uno pasa el 90 %, una vez por renovación |
| Pull requests | Las tuyas abiertas con checks caídos, cambios pedidos o conflictos, y las que esperan tu revisión. Las que abrió el rebaño de un collie, solo si llevan más de un día trabadas |
| Borradores de agentes | Cada borrador y cada respuesta de un lector |

- **Repetido:** tres o más avisos del mismo remitente se ven como uno; tocalo para ver cada uno.
- **Lo mismo dicho dos veces** aparece una vez: la pregunta de una sesión gana a que haya contestado.

## Hablar con un agente

Al pie de lo que abras, menos en lo que te pregunta un agente, está la caja **Al agente**. Es otra que la de contestarle a la persona: tiene borde punteado y su nombre siempre a la vista.

1. **Escribí o tocá una sugerencia.** Recién ahí se crea la sesión.
2. **La charla crece sobre el aviso.** Escape la achica. Al volver, sigue ahí. **Abrir la sesión completa** la muestra en grande.
3. **Quién contesta:** siempre una sesión nueva, salvo que elijas para ese aviso un collie o una sesión que ya está. Con Balancer, él elige la máquina.

| | |
|---|---|
| Qué puede leer | Esa conversación, sus archivos y lo que llegue en ella. Nada más de tu cuenta ni de tu Inbox. **Va a poder leer…** muestra qué va, y deja achicarlo |
| Hasta cuándo | Hasta que toques **Cortar**, lo des por **Listo**, archives o borres el mail o el chat, o archives la sesión. Lo que ya leyó queda en la charla |
| Qué puede hacer | Leer y dejarte un borrador. Una sesión nueva empieza sin terminal, archivos ni otras sesiones |
| Más que eso | **Dejarlo trabajar en la máquina,** para esa charla. Avisa antes que lo que lee es de afuera |
| Un borrador | Queda en la caja de contestar. Sale solo si lo mandás vos |

- **El candado lo pone el Inbox y vale mientras está prendido.** Antes de apagarlo o de volver a una versión anterior, archivá las sesiones de estas charlas: sin él, tendrían las herramientas de cualquier sesión.
- Un collie o una sesión que ya está conserva lo que ya podía hacer: la caja lo dice.
- De los archivos abre fotos y textos, de hasta 25 MB. Un PDF necesita que lo dejes trabajar en la máquina.
- Si parece traer una clave o un código, lo avisa antes. No lo frena.
- **Quién lo ve:** una sesión nueva es privada si podés hacerla así. A un collie lo lee quien lo pueda ver.

## Ordenar con IA

Apagado hasta que lo prendas, con el botón de la estrella al lado de los filtros. Antes de prenderlo dice qué se manda y a quién.

| | |
| --- | --- |
| Qué sale | De cada mensaje nuevo sin leer: remitente (en un mail, nombre y dominio), asunto y primeras palabras, hasta 240 letras. Una sola vez |
| Qué va tapado siempre | Todo número (`#`), enlace, dirección de correo y @usuario, también en el asunto y en el nombre. Solo salen palabras comunes; lo que no parece una palabra también se tapa |
| Qué no se manda | Un mensaje que habla de códigos, claves, ingresar, verificar o recuperar, o que responde a otro que habla de eso. Un número dictado con palabras, una palabra suelta que no es de uso común, o uno en otro alfabeto. Un enlace dicho con palabras. Un mail donde algo parece una cita y no se sabe dónde empieza, y una respuesta de más de un párrafo: el segundo podría ser de otro |
| Qué no sale nunca | Adjuntos, contactos, ubicaciones, lo citado de un mail, el nombre del grupo, los chats silenciados o archivados, y lo que llegó antes de prenderlo o mientras el plugin no estaba |
| A quién | Al modelo que elijas entre los proveedores de tu Pi. El panel muestra la dirección exacta; si cambia o manda a otra, no se manda nada |
| Tope por día | 300 mensajes y 3 centavos de dólar; de una sola conversación, 60 |

**Qué no garantiza.** Un secreto puede salir si está escrito de una forma que no reconoce, aunque el mensaje lo anuncie. También una firma o un domicilio. Lo demás del mensaje sale como está escrito: si alguien cuenta algo privado en sus primeras palabras, sale. De un mail se quitan las firmas más comunes, no todas.

**Lo que cuesta taparlo.** Lo que no se manda sigue con las reglas de siempre. Suele ser un aviso de acceso o un código, y a veces algo importante.

- **Primero las reglas:** los remitentes en **Siempre** o **Nunca** y las reacciones como «jaja» u «ok» no se mandan. **Siempre** y **Nunca** ganan también sobre lo ya ordenado.
- **Espera 20 segundos** antes de mirar uno nuevo, por si el siguiente dice de qué se trataba.
- **Justo antes de mandar** se vuelve a mirar: si lo leíste, lo silenciaste o lo archivaste, no sale.
- **Vos ganás:** **Esto era importante** y **No es importante** (mantené apretada la fila, o botón derecho) corrigen y se recuerdan para ese remitente y ese tipo de mensaje.
- **Un aviso urgente de un desconocido** (algo que falla, vence, se debe o te piden) se muestra con «fijate que sea real». En WhatsApp, desconocido es un número que no guardaste. «Aviso de seguridad» a secas, solo si Gmail comprobó quién lo manda y ya te escribía hace tiempo.
- **Si falla,** tarda o no hay saldo, siguen las reglas de siempre y lo dice una vez, arriba de la lista.
- **Se puede equivocar.** Lo que saca de atención sigue en la lista, sin leer y con el motivo.
- **Qué se guarda:** una palabra por mensaje («pregunta», «charla»), un mes. Ni el texto ni quién lo mandó.

### Con tus respuestas como ejemplos

Apagado por separado. Se prende en **Ajustes del Inbox** → **Usarlas como ejemplos para la IA**, después de ver cuáles saldrían y a quién.

| | |
| --- | --- |
| Qué sale | Con cada mensaje a clasificar, hasta 6 de [tus respuestas](#qué-se-guarda) y tu sí o no: remitente, asunto y primeras palabras, ya tapados. Unas 1.200 letras como mucho. Una misma puede salir muchas veces |
| Cuáles | Las más parecidas, tantas de sí como de no, y primero donde se había equivocado. Las que des después se suman solas |
| A quién | Al mismo proveedor y la misma dirección que aceptaste. Si cambian, dejan de salir hasta que aceptes de nuevo |
| Cuáles no salen | Las que no tienen texto, de chats silenciados o archivados, de remitentes en **Siempre** o **Nunca**, las borradas, las de un mail que tiraste aunque todavía puedas deshacerlo, y las que le hablan a la IA o dicen cómo clasificar |
| Con qué mensajes no van | Con los de un desconocido ni los de un grupo, donde escribe cualquiera: así, un engaño marcado como importante no hace subir a otro |
| Cuánto gasta | Cuenta en el mismo tope de 300 mensajes y 3 centavos por día. Cada mensaje cuesta más, así que el tope puede llegar antes |

- **Justo antes de mandar** se vuelve a mirar: si una de las elegidas ya no puede salir, el mensaje va sin ejemplos.
- **Medir si ayudan:** aparta tus 30 respuestas más nuevas y pregunta dos veces por cada una. Hacen falta 100 con texto, y al menos 8 sí y 8 no entre las apartadas; si no, dice que todavía no alcanza. Usa 60 preguntas del tope del día. Dice que ayudan solo si la diferencia no parece azar y no se pierden más importantes.

**Con qué proveedor.** Con cualquiera de los que Pi trae, también uno compatible (Compatible endpoint). Usa el que ya está cargado en Ajustes, Modelos, sin pedirte la clave.

**Quién pregunta.** Una sesión propia de Inbox, que se crea al prenderlo y se borra al apagarlo. No tiene herramientas ni conversación: cada mensaje va solo y no queda escrito ahí. Ningún agente de Pi la ve ni puede escribirle, leerla o frenarla. No aparece en la barra, en Inbox ni en los conteos de sesiones. Solo pueden encontrarla el dueño y quien sea Admin de todo el Pi, por ejemplo al elegir a mano una sesión en GitHub PRs o en Automatizaciones.

**Si Pi se actualiza en ese momento,** el mensaje que ya salió no se manda otra vez: sigue con las reglas de siempre. Si lo que se actualiza es Inbox, los que todavía esperaban su turno quedan igual, sin salir. Los que llegan después se ordenan como siempre.

La sesión ocupa unos 110 a 140 MB de memoria mientras trabaja y se apaga sola a los 5 minutos sin mensajes.

**Si Pi no sabe el precio** del modelo, cuenta uno alto (0,35 dólares por millón de entrada). El tope de 3 centavos puede llegar entonces antes que el de 300 mensajes.

## Lo que piden los agentes no se pierde

Sigue estando en la bandeja de Pi: acá solo se muestra. El botón de Pi se oculta mientras Inbox puede mostrar **todos** los pedidos. Si algo falla, vuelve solo. Los ya contestados están ahí: **Agentes** → **La bandeja de Pi**, o Cmd+K.

En el menú del celular compartido con Radius, la bandeja de Pi se ve siempre.

## Si algo falla

| Dice | Qué hacer |
| --- | --- |
| Una cuenta rechazó tu contraseña | **Volver a ingresar**: abre el formulario de esa cuenta |
| Un mail no salió, o no se sabe si salió | **Ver** |
| El servidor rechazó un cambio, o el mail salió desde otra dirección | **Entendido** |
| WhatsApp se desvinculó, o está abierto en otro lado | **Vincular de nuevo** o **Probar ahora** |
| Una cuenta no tiene conexión | Nada: se ve lo que ya estaba, y vuelve a intentar. **Probar ahora** no espera |
| El Inbox no se pudo mostrar | Usá Correo y WhatsApp desde la barra. Si al volver a entrar se ve, salen solos |
| Lo que piden tus agentes no se pudo leer acá | Abrí la bandeja de Pi |

## Qué se guarda

Qué avisos pasaste a **Listo**, por su identificador, en tus preferencias. Lo que buscás, no. Los agentes no tienen ninguna herramienta de Inbox.

**Tus respuestas a «¿Era importante?»,** en los datos de Pi y en su copia de seguridad:

| | |
| --- | --- |
| De cada una | Cómo estaba marcado y por qué regla, qué contestaste, la hora y el servicio |
| Del mensaje | Lo que se le mandaría a la IA, [ya tapado](#ordenar-con-ia): quién lo manda, el asunto y las primeras palabras, hasta 240 letras. También con la IA apagada: el servidor lo lee para guardarlo y no sale de tu Pi |
| Nunca | El mensaje original, ni adjuntos |
| Sin palabras | Lo que no se le mandaría: si habla de claves o accesos, si no se sabe dónde empieza una cita, si no hay nada para clasificar, o si el remitente está en **Siempre**. Tampoco un chat silenciado o archivado, ni un remitente en **Nunca** |
| Se borra solo | Si borrás el mensaje, su chat o su cuenta, si lo anulan, o si después silenciás el chat o elegís **Nunca**: se van sus palabras y qué conversación era, y baja de atención. Queda tu sí o no, para contar los aciertos |
| Mientras está en atención | De lo que marcaste con **Esto era importante**, qué conversación es: en WhatsApp, el número. Se borra al tocar **Listo** |
| Cuánto | 2.000 respuestas o un año, lo que pase antes. Se cambia en **Ajustes del Inbox** |

**Cuánto tarda.** Desde Pi, unos segundos; un mail, cuando ya no se puede deshacer. Desde el teléfono, unos minutos si Correo o WhatsApp tienen conexión; un mail que borrás de otra carpeta, hasta una hora.

**Qué no cuenta como borrado.** Un mail movido o archivado, un mensaje viejo que ya no entra en la copia de Pi, una copia a medias, sin conexión o que se está rehaciendo. Antes de darlo por borrado, Correo lo busca en todas las carpetas del servidor; si no puede, no borra nada y vuelve a probar. Volver a vincular WhatsApp tampoco borra; desvincularlo desde Pi, sí.

Solo las lee quien contestó: ni otra persona del Pi ni un agente. **Un agente con terminal en el equipo donde corre Pi podría leer esos datos:** no le des esa máquina. No salen a ningún lado, salvo que [las prendas como ejemplos](#con-tus-respuestas-como-ejemplos).

Lo que [no garantiza](#ordenar-con-ia) al tapar vale también acá.

**Si lo apagás,** o si falla, Correo y WhatsApp vuelven a la barra, sin recargar.

## Instalar

```sh
pi-roam plugin install ./pi-inbox
```

Necesita Correo 0.5.0 (0.6.2 para que **Listo** también lo marque como leído; 0.6.3 para que nunca vuelva a la barra) y WhatsApp 0.2.1 (0.3.1 para que diga qué le pasó) o posteriores. Si falta uno, muestra los demás; uno más viejo sigue en su propia entrada, y la lista lo dice.

## Desarrollo

```sh
npm install --ignore-scripts
npm run check
npm test
CHROMIUM_BIN=/ruta/a/chromium npm run test:browser   # necesita también las dependencias de pi-whatsapp y de pi-mail
```

Cómo está hecho, y cómo sumar un servicio: [DESIGN.md](DESIGN.md).
