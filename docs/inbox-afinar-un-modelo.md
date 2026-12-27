# Afinar un modelo con las respuestas del Inbox

Issue #115. No está hecho: esto dice qué haría falta y cuándo conviene.

## La respuesta corta

Todavía no. Primero, los ejemplos dentro del pedido: usan las mismas respuestas, sirven desde las primeras decenas y se apagan con un botón. Afinar vale la pena cuando haya **más de 1.000 respuestas con texto** y los ejemplos hayan dejado de mejorar.

## Cuántas hacen falta

Son estimaciones para decidir cuándo probar, no promesas.

| Respuestas con texto | Qué se puede hacer |
| --- | --- |
| Menos de 200 | Ni medir: con 40 apartadas, un acierto del 90 % puede ser 81 o 99 |
| 200 a 1.000 | Ejemplos en el pedido, y un clasificador chico de prueba |
| Más de 1.000, con 200 o más de cada lado (sí y no) | Afinar un modelo chico, con 200 apartadas para medir (margen de unos 4 puntos) |

- **Pesan más las correcciones.** Mil «sí, era importante» enseñan poco. Lo que falta casi siempre son los que se le pasaron, porque hay que marcarlos a mano.
- **Las respuestas están sesgadas:** se pregunta por lo que se marcó. Medir solo con ellas esconde lo que se pierde. Antes de afinar hay que revisar a mano una muestra de lo no marcado, 100 mensajes por ejemplo.
- **Un solo remitente no puede ser la mitad.** Tope por remitente, y los suyos van todos a entrenar o todos a medir.

## El archivo

**Ajustes del Inbox** → **Exportar (JSONL)** da una respuesta por línea:

```json
{"format":"ram4.inbox.feedback/1","answered":"2027-01-04T12:00:00.000Z","came":"2027-01-04T11:20:00.000Z","service":"mail","sender":3,"message":{"from":"Lucía Paz (cliente.example)","subject":"Contrato","text":"¿Lo podés mirar antes del #?"},"words":"text","decided":"not_important","by":{"rule":"none","reason":"","version":"0.9.0"},"answer":"important"}
```

| Campo | Para afinar |
| --- | --- |
| `message` | La entrada, tapada igual que lo que se le manda al modelo. `null`: no sirve para entrenar |
| `answer` | Lo que tiene que contestar |
| `decided`, `by` | Qué se había decidido y quién. No es entrada: sirve para comparar |
| `sender` | Un número que vale solo en ese archivo. Para repartir sin mezclar remitentes |
| `came` | Para medir con lo más nuevo y entrenar con lo anterior |

Las herramientas de entrenamiento piden una conversación por línea (`{"messages":[…]}`). La conversión: las reglas de siempre como sistema, `message` como lo que se pregunta y `answer` como respuesta. Una línea con `words` distinto de `text` se deja afuera.

**Diferencia a resolver:** el clasificador contesta una de doce palabras («pregunta», «vence», «charla») y estas respuestas son sí o no. Se afina para sí o no, y el motivo que se ve sigue saliendo del modelo de siempre o de las reglas.

## Dónde, sin que los datos salgan

Solo en máquinas de la persona. Un servicio que afina en la nube recibe el archivo entero, así que queda descartado.

| Opción | Dónde corre | Qué cuesta |
| --- | --- | --- |
| **Clasificador chico** sobre vectores de texto multilingües | Procesador común, en minutos | Nada más que mantenerlo. Es la primera que probaría |
| **LoRA** sobre un modelo abierto de 1 a 4 mil millones de parámetros | Una Mac con chip de Apple (MLX) o una GPU propia | Una o varias horas por prueba, y dejar el modelo corriendo para clasificar |

- El servidor de agentes de 8 GB no alcanza para LoRA. Usar la Mac de Rama necesita su permiso.
- El archivo va a la máquina por SSH y se borra al terminar, junto con los pesos de las pruebas. **Los pesos también son datos privados:** un modelo afinado puede repetir lo que leyó.
- Borrar una respuesta en Pi no la saca de un modelo ya afinado. Hay que afinar de nuevo.

## Cómo se compara

Las mismas respuestas apartadas, las más nuevas, para cada uno:

1. Las reglas solas.
2. El modelo de siempre, sin ejemplos.
3. El modelo de siempre, con ejemplos en el pedido.
4. El afinado.

Tres números de cada uno: aciertos, **importantes que se pierden** y avisos de más. Gana el que pierde menos importantes sin sumar avisos. Si la diferencia entra en el margen, gana el más simple, que es el 3.

También las pruebas que ya existen de mensajes que intentan engañar (`plugins/pi-inbox/test/hard.ts` y `review.ts`, con el clasificador). Un afinado que las pase peor no se usa, aunque acierte más.

## Qué falta decidir

- En qué máquina.
- Quién revisa a mano la muestra de lo no marcado.
- Cada cuánto se vuelve a afinar: la gente y los proyectos cambian.
