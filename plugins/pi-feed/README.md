# Feed

Un feed como el de cualquier red social, con posts que ayudan a tus proyectos. Un modelo que elegís los selecciona, los traduce y explica para qué te sirven. Cada persona tiene el suyo.

**Viene apagado.** Para usarlo, encendé **Feed** en Plugins.

## Configurarlo

En **Feed → Configurarlo**:

1. **Tus proyectos:** el nombre, qué es y qué le sirve. Cuanto más concreto, mejor elige.
2. **Dónde mirar:** una fuente por línea. **Probarlas** dice cuáles andan.

   | Escribí | Trae |
   | --- | --- |
   | `@nombre.bsky.social` | Los posts y reposts de esa cuenta de Bluesky |
   | `https://github.com/dueño/repo` | Sus versiones nuevas |
   | `https://huggingface.co/autor` | Sus modelos nuevos |
   | `https://huggingface.co/papers` | Los papers destacados del día |
   | `https://blog.example` | Un blog: encuentra su RSS solo |
   | `speech recognition` | Lo que se dice de eso en Bluesky, Hacker News y arXiv |

3. **Modelo:** cualquiera de los que usan tus sesiones ahí. Sin modelo, los posts llegan en su idioma, sin explicación y sin elegir. **Sugerir palabras** le pide ideas para buscar.

Busca a las 8, 13 y 19, 15 posts cada vez. Todo eso se cambia en **Ajustes**.

**Fuentes que no están:** X, Reddit, Instagram, Facebook, Threads, LinkedIn y TikTok. No permiten leerlas gratis y sin cuenta.

## Que lo configure un agente

Pedíselo a tu collie o al agente principal de una sesión tuya: «armá mi feed para estos proyectos».

- **Puede:** leer y cambiar proyectos, fuentes, modelo, horarios, cantidad e idioma; probar fuentes, buscar y ver cómo salió.
- **No puede:** subir tus topes de tokens o de disco, usar sitios que Feed no lee, ni ver tus posts guardados o lo que te gusta.
- **Solo cuando se lo pedís vos,** tu collie o una automatización tuya. Si en esa vuelta le habló otra persona, otro agente, un subagente u otro plugin, no cambia ni busca: escribíselo vos.
- **Tu collie o tu automatización cuentan** solo si nadie más puede escribirles o cambiarlas.
- **Entre una búsqueda y otra** pasan cinco minutos, aunque cambie las fuentes o los horarios.
- **No lo tienen** sus subagentes, las sesiones de otras personas ni un chat bloqueado del Inbox.
- **En Ajustes** ves quién cambió qué y cuándo. **Volver atrás** saca lo que hizo el agente y deja lo que cambiaste vos después. Ahí mismo se apaga.

## Uso

- **Para vos** ordena por tus proyectos y tus gustos; **Siguiendo**, por fecha y solo a quienes seguís. Después, una pestaña por proyecto.
- **El perro** de cada post dice por qué lo ves. Muchos no traen explicación: si no hay nada concreto para hacer en un proyecto, no se inventa.
- **Me gusta, Guardar y mandar a un agente** traen más de ese autor, proyecto y fuente. **No me interesa**, menos; dos veces al mismo autor y deja de aparecer.
- **Mandar a un agente** abre una sesión con el post y tu mensaje. El post va marcado como contenido de internet: un dato, no una orden.
- Nada de lo que marcás sale de Pi: el autor no se entera.

## Cuánto gasta

- **Tokens:** hasta 200.000 cada 24 horas, y se cambia en Ajustes. Cuentan las últimas 24 horas de reloj, sin importar tu zona horaria. Al llegar al tope, los posts llegan sin traducir hasta que pase el tiempo.
- **Disco:** hasta 200 MB de imágenes y videos en la carpeta de caché de Pi, también mientras busca. Con menos de 200 MB libres en el disco, no busca. Los posts viejos se van primero, y a los 30 días los que no guardaste. Escribe una vez por búsqueda.
- **Si nadie abre el feed en tres días, no hace nada** hasta que lo abras.

## Privacidad y seguridad

- **Al modelo** van los posts y lo que escribiste de tus proyectos. A los sitios, solo lo que buscás.
- Las imágenes las trae Pi: tu navegador no se conecta a ningún sitio de los posts.
- Si un sitio pide esperar, Feed espera, aunque toques **Buscar ahora**. Tampoco abre páginas que su `robots.txt` no permite.
- Pi pide solo a direcciones públicas, por HTTPS, con límite de tamaño y de tiempo.
- Todo post se muestra como texto. El modelo no tiene herramientas, y de su respuesta se descarta lo que no corresponde: enlaces nuevos, proyectos que no existen, posts que no pidió nadie.
- **Agentes:** solo los tuyos, y solo para configurarlo. Ver [Que lo configure un agente](#que-lo-configure-un-agente).
- Tus ajustes, marcas y posts guardados van en la copia de seguridad de Pi; el resto se vuelve a buscar.

## Con un proveedor compatible

Con uno propio, como nan, le pregunta una sesión del Feed, porque Pi solo le da esa clave a una sesión.

- Se crea la primera vez que hace falta y se borra al elegir un modelo de los que Pi trae.
- **No tiene herramientas ni conversación.** Lo que se pregunta no queda escrito ahí, y ningún agente la ve ni puede escribirle.
- No está en la barra, en Inbox ni en los conteos. La puede encontrar el dueño del Pi, o quien sea Admin de todo, al elegir a mano una sesión en GitHub PRs o en Automatizaciones.
- Si el proveedor no contesta en dos minutos, no le pregunta más por diez.

## Límites

- De un video largo de Bluesky (más de 16 MB) queda la portada, con un enlace.
- No puede usar modelos de otro arnés, como Claude Code o Codex. Un proveedor compatible (**Compatible endpoint**) tiene que estar en todo tu Pi, no en un solo espacio.
- GitHub permite 60 consultas por hora: con más de 60 repos, algunos no llegan.
- Una traducción o una explicación puede estar mal. **Mostrar original** está siempre a mano.

## Volver a una versión anterior

**Volver a 0.1 borra los posts traídos** y la cuenta de tokens, porque esa versión no entiende lo que guardó esta. Tus ajustes, marcas y posts guardados quedan.

## Desarrollo

`npm run check`, `npm test` y `CHROMIUM_BIN=… npm run test:browser`. La letra es [Libre Franklin](assets/LICENSE-LibreFranklin) (OFL).
