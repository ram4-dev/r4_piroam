# Lo que RStack Factory supone del SDK

Pruebas de ram4-dev/r4_piroam#183 contra el servidor de prueba de Pi Roam 1.11.0: servidores y workers de verdad, con un modelo simulado que hace lo que le dice cada mensaje. No tocan ningún Pi ni gastan cupo.

## Qué dio

| Pregunta | Respuesta | Números |
|---|---|---|
| ¿Se ve que el servidor cambió de arranque, sin leer texto? | **Sí** | 586 de 586 envíos, en 100 muertes. Ningún «cambió» falso en 150 consultas al mismo servidor |
| ¿Alcanza con eso para decir «falló por la caída»? | **No.** Hace falta la nota del worker | Con ella, 214 de 214 caídas acertadas. Se confunde solo si lo propio falla en los últimos 50 ms. La regla del diseño toma por caída 200 de 300 fallas propias |
| Una sesión perdida al crear, ¿recibió algo? | **Nada** | 116 de 116 vacías y archivadas. A 20 les escribió alguien antes: ninguna se marcó. Nunca quedó más de una por pedido |
| Un mensaje ajeno en nuestra corrida, ¿se ve y se respeta? | **Sí** | 39 de 39 pedidos de cancelar contestaron `shared`, y la corrida siguió |
| ¿Se ve también si el turno termina bien? | **Sí, y cuántos** | 100 de 100 corridas bien contadas: 80 terminadas bien y 20 fallidas |
| Cancelar justo cuando llega un mensaje ajeno | **Depende de cómo** | Como la POC, 121 mensajes ajenos frenados o retirados de 300. Abortando solo nuestra tarea, 0 de 600 |
| Cancelar mientras el servidor arranca | **Funciona** | 160 de 160 como debía, también si el servidor muere otra vez en medio |

La primera hipótesis se cumple, así que la caída **no** tiene que cobrar un intento, si el contrato toma la regla de abajo y no la del diseño.

## El arranque y la caída

Chord le da a cada proceso del servidor un id nuevo, y toda llamada lo lleva: `ctx.incarnation`. El worker lo guarda en la misma entrada del envío, en la misma escritura. Al mirar, compara ese id con el de quien pregunta. No cambia si se recarga un plugin ni si la sesión estrena worker.

**La regla del diseño** (cambió, no gastó tokens, falló hace poco) toma por caída una falla propia que quedó escrita antes de la muerte, o que llegó después de retomar. Dio 200 falsos positivos en 300 fallas propias.

**La que sirve** cambia «hace poco» por una nota. Al terminar cada corrida, un `onRunEnd` le pregunta al servidor si está y anota que sí. En una caída esa nota no existe: el worker pierde su host y sale antes de poder escribir.

Dos tandas de 100 muertes. En la segunda, «al filo», las fallas propias caen a propósito en los últimos 300 ms del servidor.

| Regla | Caídas acertadas | Fallas propias tomadas por caída | Al filo |
|---|---|---|---|
| Cambió el arranque | 214 de 214 | 200 de 300 | 357 de 357 |
| La del diseño: además, sin tokens y hace menos de 10 s | 214 de 214 | 200 de 300 | 357 de 357 |
| Sin tokens, y entre la última señal (cada 250 ms) y el arranque nuevo | 214 de 214 | 0 de 300 | 284 de 357 |
| **Sin tokens y sin nota del worker** | 214 de 214 | 0 de 300 | **18 de 357** |

- **Nota al revés, no.** Anotar «mi servidor no está» falló siempre: 0 de 214. El worker se entera, pero ya no llega a guardarlo.
- **El reloj, tampoco solo.** «Falló después de la última señal del servidor viejo y antes de que arrancara el nuevo» acierta siempre, pero también se lleva toda falla propia que caiga entre la última señal y la muerte.
- **Lo que queda sin cubrir:** una falla propia sin tiempo de anotarse. Las 18 fueron en los últimos 42 ms; de las 306 anteriores a los 50 ms, ninguna. El costo es un reintento que se cobra a infraestructura y no al agente.
- **La caída no siempre rompe la corrida.** Las 200 que estaban en un comando o esperando al modelo siguieron solas y terminaron bien. Fallaron las que estaban por pedir la credencial del modelo.

## Una sesión perdida al crear

200 muertes, la mitad justo después de crearla y la mitad mientras se creaba.

| Muerte | Veces | Quedó una sesión | Más de una | Hallada por nombre | Vacía y archivada, si nadie le escribió |
|---|---|---|---|---|---|
| Recién creada | 100 | 100 | 0 | 80 | 60 de 60 |
| Mientras se creaba | 100 | 56 | 0 | 56 | 56 de 56 |

- Se encuentra por un nombre único, escrito antes de pedirla. **Si alguien la renombra, por nombre no aparece** (0 de 20): queda como una sesión que nadie reconoce, y ahí tiene que mirar una persona.
- «Vacía» es sin entradas, sin envíos en cola y sin tareas, leído en su propio worker. Archivarla se puede deshacer.
- Si alguien ya le escribió, no se marca.
- El SDK sabe crear cosas con clave repetible (`makeThing` con `key`), pero no sesiones (`makeWorkspace` no la tiene).

## Mensajes ajenos

- **Con nuestra corrida en marcha,** Durable da la lista exacta: `live.run.inputs`. Al terminar, `onRunEnd` da la primera y la última entrada, y se cuentan las que hay en medio.
- **Si el worker murió antes de anotar,** solo queda el orden de las entradas. Eso es una suposición: en el contrato va `null`.
- **Lo que hay antes de la corrida también lo lee el modelo.** No está en la corrida, pero sí en su contexto: 98 de las 100 lo tenían. Para un verifier cuenta igual.
- **Un mensaje que quedó en cola entra en la corrida siguiente.** Después de una corrida fallida, 2 de 3 mensajes que esperaban se metieron en nuestro envío siguiente.

## Cancelar justo cuando llega uno

Cuatro formas, 300 veces cada una: 100 en medio de un comando, 100 cerca de su final y 100 apuntando al momento en que el mensaje entra en la corrida.

| Forma | Ajenos frenados en la corrida | Retirados de la cola | Quedaron esperando | Contestados |
|---|---|---|---|---|
| Frenar la conversación, como la POC (`stopConversation`) | 52 | 69 | 127 | 52 |
| Mirar, y si no hay nadie frenarla | 0 | 27 | 57 | 216 |
| Abortar solo nuestra tarea (`abortTask`) | 0 | 0 | 190 | 110 |
| Lo mismo, y retomar si alguien espera (`continue`) | 0 | 0 | 0 | 300 |

- **Mirar antes no alcanza:** entre mirar y frenar entra un mensaje.
- **`abortTask` sí:** cuando un mensaje entra, la corrida pasa a otra tarea. La vieja contesta que ya terminó, se mira de nuevo y se ve al ajeno.
- **Retirados** son solo de personas: Pi les devuelve el texto a su cuadro de escribir.
- **Quedaron esperando:** nadie los contesta hasta que entre otro mensaje en esa sesión.

## Cancelar mientras el servidor arranca

40 rondas; en la mitad el servidor murió otra vez con los pedidos en curso.

| Estaba | Veces | Qué pasó |
|---|---|---|
| En un comando, o esperando al modelo | 80 | Frenadas las 80; ninguna alcanzó a terminar |
| En cola, detrás de una corrida ajena | 40 | Retirado lo nuestro; la ajena siguió las 40 |
| Con un ajeno adentro, abortando solo la tarea | 20 | `shared` las 20, y terminaron bien |
| Con un ajeno adentro, como la POC | 20 | Las 20 frenadas, con lo ajeno |

Se pide en cuanto el plugin está vivo (`onLive`). Se cierra unos 3,6 s después (p95, 5,3 s), porque primero tiene que levantar el worker de la sesión. Hasta entonces la máquina sigue ocupada. Repetir el pedido no hace nada de más.

## Qué debería cambiar en el contrato (ram4-dev/rstack#92)

1. **Causa `observed`:** pide `sent_boot`, `seen_boot`, tokens de respuesta y `server_noted`. Es infraestructura si los dos arranques difieren, no hubo tokens y no hay nota. La «ventana corta» sale.
2. **Final de un turno:** dos cuentas, `foreign_in_turn` y `foreign_before`. `null` si no hubo nota.
3. **`turn.cancel` responde** `stopped`, `shared` o `already_ended`, y cuántos mensajes ajenos quedaron esperando.
4. **El adaptador de Roam aborta su tarea, nunca la conversación.**
5. **Antes de enviar a una sesión ya usada,** se mira su cola: lo que espere entra en nuestra corrida.
6. **Una sesión perdida** tiene tres salidas: vacía y archivada, con algo adentro, o no encontrada. Las dos últimas las ve una persona.

Para pedirle a Earendil: un motivo tipado para la caída, y una clave al crear una sesión.

## Qué no dicen estos números

- Las muertes son `SIGKILL` del servidor, con sus workers vivos. No se probó un corte de luz ni un worker muerto con el servidor en pie.
- `interrupted` y `restart_limit`, los motivos que el SDK sí tipa, no salieron nunca: hacen falta varias caídas seguidas.
- El modelo es simulado y contesta al instante. Los tiempos son de una máquina compartida y cargada: sirven de orden de magnitud.
- Vale para la 1.11.0. Con otra versión, corré la versión corta.

## Correrlas

Con el Pi de prueba [fuera del repo](../../CONTRIBUTING.md#preparar-el-entorno), en esta carpeta:

```sh
rm -rf node_modules && npm install --ignore-scripts --no-package-lock
ln -s "$(cd ../../../pi-roam/node_modules/@earendil-works && pwd)" node_modules/@earendil-works
npm run check
npm test                          # la corta: todo, pocas veces; unos 4 minutos
npm run larga -- arranque         # una tanda larga; sin nombre, las lista
npm run informe                   # las tablas, desde resultados/
```

Las largas pisan su archivo de [resultados](resultados). Usan `TMPDIR`, y cada una borra su carpeta al terminar. Solo matan servidores que abrieron ellas, por su PID.
