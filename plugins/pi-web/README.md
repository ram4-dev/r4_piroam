# Web

Abrí un sitio en un panel de Pi, al costado del chat o en pantalla completa: un juego, un mapa, un manual. **Viene apagado**: se enciende en Plugins. Es para la computadora; en el celular dice eso y ofrece abrirlo afuera.

![Un sitio en su panel](docs/claro.webp)

## Uso

- **Agregar un sitio:** **+ New → New thing → Web**. Escribí la dirección, un nombre y, si querés, un ícono: un emoji o dos letras. Solo un dueño del Pi puede.
- **Al costado de un chat:** en la sesión, el **+** de las pestañas.
- **Los botones:** fijar en la barra (sale de la lista y queda arriba, con su ícono), recargar, abrir afuera y pantalla completa. De ahí se sale con la **×** de arriba; con Escape, si el navegador da la pantalla entera.
- **Las teclas** son del sitio mientras lo usás. Para volver a Pi, hacé clic afuera.
- **Escondido detrás de otra pestaña de Pi,** un sitio que va por el puente se entera y puede descansar. Uno que se ve directo no se entera: sigue como estaba, y puede seguir sonando y gastando.

**Mostrar un sitio ajeno adentro de tu Pi es decisión de quien lo agrega.** Fijate que sus condiciones lo permitan. Lo puede abrir quien lo vea en ese lugar de Pi.

## Cómo se ve cada sitio

Pi se lo pregunta al sitio cuando lo agregás, y de nuevo si pasó más de un día.

| El sitio | Se ve |
| --- | --- |
| Deja que otros lo muestren | Directo |
| No deja | Por el puente |
| Pide usuario y clave, o es un banco, un correo o parecido | Solo afuera de Pi |

La lista de los que piden clave es corta y mira solo la página que agregás: **no escribas una clave en un sitio que se ve por el puente.**

## El puente

Un servidor chico, adentro del de Pi, que trae ese sitio para una sola persona.

- **Desde la misma computadora donde corre Pi** no sale a internet.
- **Desde otra** usa un enlace público de Radius, con el acceso remoto prendido. También si entrás a Pi por una dirección tuya. Sin acceso remoto, lo dice y ofrece abrir afuera.
- **El enlace solo no sirve:** hace falta un pase que Pi le da a quien abrió el sitio. Vale una vez y por un minuto. Sin él, contesta 403.
- **Cada panel tiene su puente,** también dos del mismo sitio en el mismo navegador.
- **Se cierra** al cerrar el panel, al apagar el plugin y al sacarle el acceso a la persona. Si el navegador se cortó, espera un minuto. La dirección es otra cada vez, así que el sitio se descarga de nuevo.

### Qué cambia de la respuesta del sitio

- Saca `X-Frame-Options`, y en `Content-Security-Policy` cambia quién puede mostrarlo: solo tu Pi. De esa política saca también `sandbox` y a quién le avisa el navegador.
- Saca las cookies, los avisos a terceros y algunos encabezados de la conexión.
- Agrega un script propio al principio de la página: repone lo guardado, le pasa al panel cada cambio, le avisa al sitio que está escondido y sale con Escape. No manda nada por la red. Si la política del sitio no lo deja entrar, le suma la dirección de ese script, o un permiso de un solo uso, y nada más.
- El resto pasa igual, por partes y sin guardarse. La caché es la del navegador, con las reglas del sitio.

### Qué no anda

- **Nada que necesite cookies:** entrar con una cuenta, o vincular otro equipo con el sistema del propio sitio.
- **Lo que el sitio trae de otros servidores** va directo desde tu navegador, y puede fallar.
- **WebSockets,** y los sitios que funcionan sin conexión.
- **Lo que pasa los topes:** respuestas de más de 64 MB o de más de tres minutos, envíos de más de 1 MB y más de 48 pedidos a la vez.

## La copia de lo guardado

El puente cambia de dirección en cada apertura, así que el sitio no encuentra lo que guardó antes. Por eso Pi guarda una copia de su `localStorage` y la repone al abrir. Las reglas, caso por caso, están en [DESIGN.md](DESIGN.md).

- **Es de cada persona,** de hasta 4 MB por sitio.
- **Lo que Pi todavía no confirmó queda en tu navegador,** en la página de Pi, y se manda solo. Está ahí después de recargar, cerrar el panel o cerrar el navegador. Pasa a Pi cuando volvés a abrir el sitio **en ese mismo navegador**: hasta entonces, otro equipo no lo ve.
- **Si Pi no la confirma en 10 segundos,** el panel lo dice. Recargar espera a Pi, y no abre algo viejo. Podés dejar de esperar: no recargar, o abrir lo que tiene Pi y que lo otro quede acá para después.
- **Si Pi tiene otra,** o si la borraste desde otro lado, pregunta cuál queda. Nada sin confirmar se pisa ni se borra sin que elijas.
- **Lo que pesa más de 4 MB** no va a Pi: sigue en ese navegador, y el panel lo avisa.
- **Apagar el plugin no la borra.** Se borra en los ajustes del sitio, o al borrar el sitio.

**Qué se puede perder:**

- **El último medio segundo** antes de recargar o cerrar. El script mira dos veces por segundo si algo cambió.
- **Lo no confirmado, si el navegador no conserva nada:** una ventana privada, los datos borrados, o Safari con Pi abierto adentro de otra página, como la de Radius.
- **Lo que un sitio guarda de otra forma** (IndexedDB). Y todo, en un sitio donde el script no entra: el panel lo avisa al abrir. Los sitios que se ven directo guardan solo en el navegador.

## Seguridad

- Cada sitio, y cada persona, tiene un origen propio: no lee Pi, ni otro sitio, ni mueve la ventana de Pi.
- El puente pide un solo sitio, por HTTPS y a direcciones públicas. Revisa la dirección en cada conexión: ni la red de tu casa, ni el equipo donde corre Pi, ni los metadatos de una nube. No sigue al sitio si lleva a otro.
- Ninguna cookie, clave ni dirección de Pi llega al sitio. El sitio ve la dirección de internet del servidor de Pi.
- Los agentes no agregan sitios, no los abren y no leen lo que hay en ellos.
- **Qué puede mostrar la página de Pi:** los sitios que agregó el dueño y se ven directo, y los enlaces de Radius. Nada más. Pi lee esa lista al cargar: el primer sitio por el puente, y cada uno que se ve directo, piden recargar la página una vez.
- **Lo que queda abierto:** los enlaces de Radius cambian de nombre cada vez, así que se acepta su dominio entero, también los de otra gente. Solo un plugin tuyo podría poner uno en tu página.
- Un sitio directo no puede pasar a otra dirección adentro del panel. Para eso, abrilo afuera.

## Desarrollo

`npm run check`, `npm test` y `CHROMIUM_BIN=/ruta/a/chromium npm run test:browser`. `WEB_SHOTS` dice dónde van las capturas; `WEB_BESIDE` suma otros plugins, separados por `:`.
