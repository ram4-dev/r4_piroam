# Diseño

Dos modelos: qué se ve al abrir un sitio por el puente, y qué pasa con lo que guarda.

# La apertura

Cada vez que el panel abre el sitio es **una apertura**, con su número. El servidor le da otro propio (`run`), un puente y una dirección que no comparte con ninguna. El código es `opening.ts` (el estado y lo que se ve, sin página ni red) y `visits.ts` (el servidor).

**Una sola función, `view`, decide qué se ve**, y lo hace mirando el estado de la apertura actual:

| En este orden | Se ve |
| --- | --- |
| La página llegó | El sitio, también mientras se prepara la apertura que sigue |
| Hay una pregunta | La pregunta |
| Pi todavía no puede mostrar esa dirección | El aviso de recargar Pi, con su botón |
| El sitio falló, Pi no lo pudo abrir o pasaron 25 segundos | Por qué, con **Probar de nuevo** y **Abrir afuera** |
| Nada de eso | «Abriendo…» |

Tres reglas:

1. **Lo que llega de otra apertura se ignora.** Cada aviso trae su número. En el servidor, cada puente avisa solo por la apertura que lo creó: cortar un pedido viejo no es una falla de la nueva.
2. **Que la página llegó le gana a todo.** Si contesta después del límite, se ve.
3. **Nunca queda tapado.** Todo estado sin resolver tiene un reloj. Si Pi reinicia, se actualiza el plugin o el servidor no conoce la apertura, se abre otra sola, hasta seis veces seguidas; después se dice por qué.

Tocar Recargar mientras Pi está preparando una apertura espera a esa misma: no empieza otra.

# La copia de la partida

Qué pasa con lo que guarda un sitio que va por el puente, desde que lo escribe hasta que Pi lo confirma. El código es `copy.ts` (las reglas), `sender.ts` (de a un envío), `journal.ts` (el cuaderno), `keeper.ts` (el script en la página) y `keep` en `store.ts` (Pi).

## Dónde está cada cosa

| Lugar | Qué tiene | Sobrevive a |
| --- | --- | --- |
| **Página del sitio** | Lo de este panel: su `localStorage` | Nada: la dirección del puente cambia en cada apertura |
| **Cuaderno** | Lo que falta confirmar: IndexedDB de la página de Pi, en este navegador | F5, cerrar el panel, cerrar el navegador, reiniciar Pi |
| **Pi** | La última confirmada, con su número (`rev`) y quién la escribió | Todo, también apagar el plugin |

El script le pasa cada cambio al panel, el panel lo anota en el cuaderno y recién después lo manda a Pi por su conexión de siempre. Nada va de la página a Pi por otro lado.

## Estados de un panel

```
 sin partida ──recibió la rev N──▶ al día ──el sitio guardó──▶ falta enviar ──Pi confirmó──▶ al día
                                                                  │      ▲
                                              Pi tiene otra más nueva   la persona eligió «lo de acá»
                                                                  ▼      │
                                                           espera elección ──eligió «la otra»──▶ se abre de nuevo
```

- **Sin partida:** el panel no manda nada hasta que la página dice qué `rev` recibió. Si no lo dice, avisa.
- **Falta enviar:** está en el cuaderno. Se manda solo, en partes, y **de a una cosa por panel** (`sender.ts`): lo que se pide mientras tanto espera su turno, y pedir lo mismo otra vez se suma a lo que ya va. A los 10 segundos sin confirmar, avisa. Se vuelve a empezar solo si pasa un minuto sin que llegue ninguna parte.
- **Espera elección:** sigue en el cuaderno hasta que la persona elige. Lo nuevo que guarde el sitio se suma ahí.
- **No entra:** falta enviar, pero pesa más de 4 MB. Queda en el cuaderno, avisa, y se reabre desde ahí en este navegador.

## Dos reglas sin excepción

1. **Nada sin confirmar se borra ni se pisa sin que la persona elija.** Del cuaderno se saca una anotación solo cuando Pi confirma esa misma, o cuando la persona elige la otra. Antes de abrir o recargar, se resuelve todo lo que haya en el cuaderno.
2. **Pi no acepta una partida que no parta de la última que entregó y el panel confirmó recibir.** Cada envío dice de qué `rev` parte. La excepción aparente es un reintento: si la última la escribió esa misma apertura del panel, se acepta solo un envío posterior. «Lo de acá» también parte de la `rev` que se le mostró a la persona: si mientras tanto llegó otra, pregunta de nuevo.

**Un número no se usa dos veces.** Borrar la copia también es un cambio: deja la marca de que se borró, con su propio número. Un panel que seguía abierto no parte de ella, así que se le pregunta.

## Caso por caso

| Qué pasa | Qué hace |
| --- | --- |
| Conexión muda o lenta | **Guarda** en el cuaderno, **avisa** a los 10 s y reintenta. Recargar espera a Pi: no abre lo viejo. La salida la **elige** la persona: no recargar o, si todavía no hay nada abierto, abrir lo de Pi y dejar lo otro en el cuaderno |
| Conexión cortada | Igual. Al volver, se manda solo |
| F5 | **Guarda:** al abrir, manda lo del cuaderno antes de pedir la partida |
| F5 con la pregunta abierta | **Pregunta** de nuevo |
| Botón de recargar | Pide a la página lo último, lo resuelve y recién ahí abre. Si la página no contesta, **pregunta** |
| Cerrar el panel o el navegador | **Guarda** en el cuaderno. Se manda al volver a abrirlo en ese navegador |
| Reinicio de Pi o del plugin | **Guarda:** el juego sigue a la vista hasta resolver lo que falta |
| Quitar el acceso | Queda en el cuaderno de ese navegador; Pi no lo recibe. Se manda si le devuelven el acceso |
| Borrar la copia con otro panel abierto | **Pregunta** si sigue con la de acá o empieza de nuevo |
| Más de 4 MB | **Avisa.** Sigue desde este navegador; si además hay otra más nueva, **pregunta** |
| No llega la partida al abrir | **Avisa** que abrió sin ella y no manda nada. Si después la página tiene algo propio, **pregunta** |
| Se pierde la confirmación de Pi | Se reenvía. No pregunta por la propia |
| Dos pestañas o dos navegadores | El primero **guarda**, el otro **pregunta** |

## Lo que no se garantiza

- **El último medio segundo.** El script mira cada 500 ms si algo cambió. Cerrar o recargar antes lo pierde.
- **Un navegador que no conserva nada:** ventana privada, datos borrados, o Safari con Pi adentro de otra página, que olvida al cerrarse. Ahí el cuaderno dura lo que la ventana. Si no se puede ni anotar, el panel dice que no se cierre ni se recargue.
- **Otro equipo no ve lo que falta enviar** hasta que este lo mande.
- **Lo que no está en `localStorage`,** y los sitios donde el script no entra: el panel lo avisa al abrir.
