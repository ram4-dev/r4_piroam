<!-- Los números salen de resultados/. Este texto se edita en README.plantilla.md, y se arma con: npm run informe -- --escribir -->

# Lo que RStack Factory supone del SDK

Pruebas de ram4-dev/r4_piroam#183 contra el servidor de prueba de Pi Roam 1.11.0: servidores y workers de verdad, con un modelo simulado que hace lo que le dice cada mensaje. No tocan ningún Pi ni gastan cupo.

## Qué dio

| Pregunta | Respuesta | Números |
|---|---|---|
| ¿Se ve que el servidor cambió de arranque, sin leer texto? | **Sí** | {{arranque.visto}} envíos, en {{arranque.muertes}} muertes. Preguntando el mismo servidor, falsos «cambió»: {{arranque.falsos}} |
| ¿Alcanza con eso para decir «falló por la caída»? | **No.** Hace falta la nota del worker | Con ella, {{regla.caidas.nota}} caídas acertadas. Se confunde solo si lo propio falla en los últimos 50 ms. Con un servidor nuevo, la regla del diseño toma por caída {{regla.propias.diseno}} fallas propias |
| Una sesión perdida al crear, ¿recibió algo? | **Nada** | {{crear.vacias}} vacías y archivadas. De las que alguien ya había usado, marcadas por error: {{crear.escritas-marcadas}} |
| Un mensaje ajeno en nuestra corrida, ¿se ve y se respeta? | **Sí** | {{ajenas.shared}} pedidos de cancelar contestaron `shared`, y la corrida siguió |
| ¿Se ve también si el turno termina bien? | **Sí, y cuántos** | {{ajenas.contadas}} corridas bien contadas: {{ajenas.bien}} terminadas bien y {{ajenas.mal}} fallidas |
| Cancelar justo cuando llega un mensaje ajeno | **Depende de cómo** | Ajenos frenados o retirados como la POC: {{carrera.stop.perdidos}}. Abortando solo nuestra tarea: {{carrera.own-task.perdidos}}, pero {{carrera.own-task.en-espera}} quedan esperando sin que nadie los conteste |
| Cancelar mientras el servidor arranca | **Funciona** | {{cancelar.bien}} como debía, también si el servidor muere otra vez en medio |
| Archivada, ¿no corre ni entra nada más? | **Solo si el adaptador la sella antes.** Archivar solo, no alcanza | Lo viejo siguió al restaurar: sin sellar, {{archivar.siguio}}; sellada, {{sellar.siguio}}. Un envío en camino cuando la restauran entra: sin sellar, {{archivar.en-camino}}; sellada, {{sellar.en-camino}} |
| Repetir un envío con su clave, ¿entra una sola vez y dice cómo terminó? | **Sí, en la misma conversación** | {{repetir.total}}, la mitad con el servidor muerto en medio. Si la principal cambió, entró dos veces: {{repetir.otra.dos-veces}} |

La primera hipótesis se cumple, así que la caída **no** tiene que cobrar un intento, si el contrato toma la regla de abajo y no la del diseño.

## El arranque y la caída

Chord le da a cada proceso del servidor un id nuevo, y toda llamada lo lleva: `ctx.incarnation`. El worker lo guarda en la misma entrada del envío, en la misma escritura. Al mirar, compara ese id con el de quien pregunta. No cambia si se recarga un plugin ni si la sesión estrena worker.

**La regla del diseño** (cambió, no gastó tokens, falló hace poco) toma por caída una falla propia que quedó escrita antes de la muerte, o que llegó después de retomar. Con un servidor nuevo, se equivoca con {{regla.propias.diseno}} fallas propias.

**La que sirve** cambia «hace poco» por una nota. Al terminar cada corrida, un `onRunEnd` le pregunta al servidor si está y anota que sí. En una caída esa nota no existe: el worker pierde su host y sale antes de poder escribir.

Dos tandas, de {{arranque.muertes}} y {{filo.muertes}} muertes. En la primera, la mitad de las fallas propias quedó escrita antes de la muerte y la otra mitad llegó después. En la segunda, «al filo», caen a propósito en los últimos 300 ms del servidor; de sus {{filo.envios}} envíos, {{filo.no-llegaron}} no llegaron a entrar y no cuentan.

| Regla | Caídas acertadas | Fallas propias tomadas por caída | Al filo |
|---|---|---|---|
| Cambió el arranque | {{regla.caidas.cambio}} | {{regla.propias.cambio}} | {{regla.filo.cambio}} |
| La del diseño: además, sin tokens y hace menos de 10 s | {{regla.caidas.diseno}} | {{regla.propias.diseno}} | {{regla.filo.diseno}} |
| Sin tokens, y entre la última señal (cada 250 ms) y el arranque nuevo | {{regla.caidas.reloj}} | {{regla.propias.reloj}} | {{regla.filo.reloj}} |
| **Sin tokens y sin nota del worker** | {{regla.caidas.nota}} | {{regla.propias.nota}} | **{{regla.filo.nota}}** |

- **Nota al revés, no.** Anotar «mi servidor no está» acertó {{regla.caidas.alreves}}. El worker se entera, pero ya no llega a guardarlo.
- **El reloj, tampoco solo.** «Falló después de la última señal del servidor viejo y antes de que arrancara el nuevo» acierta siempre, pero también se lleva toda falla propia que caiga entre la última señal y la muerte.
- **Lo que queda sin cubrir:** una falla propia sin tiempo de anotarse. Las {{filo.confundidas}} fueron en los últimos {{filo.la-mas-lejana}} ms; más atrás de 50 ms, {{filo.antes-de-50}}. El costo es un reintento que se cobra a infraestructura y no al agente.
- **La caída no siempre rompe la corrida.** De las que estaban en un comando o esperando al modelo, {{arranque.siguieron}} siguieron solas y terminaron bien. Fallaron las que estaban por pedir la credencial del modelo.

## Una sesión perdida al crear

{{crear.muertes}} muertes, la mitad justo después de crearla y la mitad mientras se creaba.

| Muerte | Veces | Quedó una sesión | Más de una | Hallada por nombre | Vacía y archivada, si nadie le escribió |
|---|---|---|---|---|---|
| Recién creada | {{crear.recien.veces}} | {{crear.recien.quedo}} | {{crear.recien.varias}} | {{crear.recien.hallada}} | {{crear.recien.vacia}} |
| Mientras se creaba | {{crear.durante.veces}} | {{crear.durante.quedo}} | {{crear.durante.varias}} | {{crear.durante.hallada}} | {{crear.durante.vacia}} |

- Se encuentra por un nombre único, escrito antes de pedirla. **Si alguien la renombra, por nombre no aparece** ({{crear.renombradas-halladas}}): queda como una sesión que nadie reconoce, y ahí tiene que mirar una persona.
- «Vacía» es sin entradas, sin envíos en cola y sin tareas, leído en su propio worker. Archivarla se puede deshacer.
- Si alguien ya le escribió, no se marca.
- El SDK sabe crear cosas con clave repetible (`makeThing` con `key`), pero no sesiones (`makeWorkspace` no la tiene).

## Mensajes ajenos

- **Con nuestra corrida en marcha,** Durable da la lista exacta: `live.run.inputs`. Al terminar, `onRunEnd` da la primera y la última entrada, y se cuentan las que hay en medio.
- **Si el worker murió antes de anotar,** solo queda el orden de las entradas. Eso es una suposición, y falla: un mensaje que llegó después de una corrida nuestra cancelada pasa por suyo en {{ajena-despues.orden}}. Con la nota, en {{ajena-despues.nota}}. En el contrato va `null`.
- **Lo que hay antes de la corrida también lo lee el modelo.** No está en la corrida, pero sí en su contexto: lo tenían {{ajenas.contexto}}. Para un verifier cuenta igual.
- **Un mensaje que quedó en cola entra en la corrida siguiente.** Después de una corrida fallida, {{ajenas.arrastradas}} mensajes que esperaban se metieron en nuestro envío siguiente.

## Cancelar justo cuando llega uno

Cuatro formas, {{carrera.veces}} veces cada una: un tercio en medio de un comando, otro cerca de su final y otro apuntando al momento en que el mensaje entra en la corrida.

| Forma | Ajenos frenados en la corrida | Retirados de la cola | Quedaron esperando | Contestados |
|---|---|---|---|---|
| Frenar la conversación, como la POC (`stopConversation`) | {{carrera.stop.frenados}} | {{carrera.stop.retirados}} | {{carrera.stop.esperando}} | {{carrera.stop.contestados}} |
| Mirar, y si no hay nadie frenarla | {{carrera.look-then-stop.frenados}} | {{carrera.look-then-stop.retirados}} | {{carrera.look-then-stop.esperando}} | {{carrera.look-then-stop.contestados}} |
| Abortar solo nuestra tarea (`abortTask`) | {{carrera.own-task.frenados}} | {{carrera.own-task.retirados}} | {{carrera.own-task.esperando}} | {{carrera.own-task.contestados}} |
| Lo mismo, y retomar si alguien espera (`continue`) | {{carrera.own-task-continue.frenados}} | {{carrera.own-task-continue.retirados}} | {{carrera.own-task-continue.esperando}} | {{carrera.own-task-continue.contestados}} |

- **Mirar antes no alcanza:** entre mirar y frenar entra un mensaje.
- **`abortTask` no frena nada ajeno, pero tiene su costo:** {{carrera.own-task.en-espera}} quedan esperando. Funciona porque, cuando un mensaje entra, la corrida pasa a otra tarea: la vieja contesta que ya terminó, se mira de nuevo y se ve al ajeno.
- **Retirados** son solo de personas: Pi les devuelve el texto a su cuadro de escribir.
- **Quedaron esperando:** nadie los contesta hasta que entre otro mensaje en esa sesión, o la retome el adaptador, que gasta un turno de modelo.

## Cancelar mientras el servidor arranca

{{cancelar.rondas}} rondas; en la mitad el servidor murió otra vez con los pedidos en curso.

| Estaba | Salió como debía | Qué pasó |
|---|---|---|
| En un comando, o esperando al modelo | {{cancelar.nuestras}} | Frenada; ninguna alcanzó a terminar |
| En cola, detrás de una corrida ajena | {{cancelar.cola}} | Retirado lo nuestro; la ajena siguió |
| Con un ajeno adentro, abortando solo la tarea | {{cancelar.ajeno.tarea}} | `shared`, y terminó bien |
| Con un ajeno adentro, como la POC | {{cancelar.ajeno.poc}} | Frenada con lo ajeno adentro |

Se pide en cuanto el plugin está vivo (`onLive`). Se cierra unos {{cancelar.mediana}} s después (p95, {{cancelar.p95}} s), porque primero tiene que levantar el worker de la sesión. Hasta entonces la máquina sigue ocupada. Repetir el pedido no hace nada de más.

## Archivar

Archivar **congela**, no cancela: lo que corría y lo que esperaba quedan guardados y siguen al volver. {{archivar.veces}} sesiones archivadas con trabajo nuestro adentro; cada trabajo dejaba una señal de vida cada 20 ms.

| Qué pasa con lo nuestro | Archivar solo | Sellar y archivar |
|---|---|---|
| Un envío que llega **durante** entra | {{archivar.durante}} | {{sellar.durante}} |
| De esos, corren al restaurar | {{archivar.durante.corrio}} | {{sellar.durante.corrio}} |
| Un envío que llega **después** entra, si nadie la restaura | {{archivar.despues}} | {{sellar.despues}} |
| Un envío **en camino** entra, si la restauran antes de que haya respuesta | {{archivar.en-camino}} | {{sellar.en-camino}} |
| Restaurada, algo viejo sigue al primer toque | {{archivar.siguio}} | {{sellar.siguio}} |
| Restaurada y sin tocar, arranca sola en 3 s | {{archivar.sola}} | {{sellar.sola}} |
| Restaurada, y el servidor reinicia: arranca sola | {{archivar.reinicio}} | {{sellar.reinicio}} |
| El servidor muere en medio y se repite el pedido: al restaurar sigue lo viejo | {{archivar.muriendo}} | {{sellar.muriendo}} |

**Una archivada no rechaza nada por sí misma.** El envío espera a que arranque un worker de esa sesión, y es ese worker el que descubre que está archivada. Hasta entonces no hay respuesta: {{archivar.rechazo.mediana}} s de mediana y {{archivar.rechazo.peor}} s el peor acá, unos 15 s con la máquina muy cargada, y hasta 60 s, que es lo que el SDK espera a un worker. **Si alguien la restaura en ese rato, el envío entra y corre.** Con el arranque demorado a propósito, y nadie que la restaure, se rechazaron {{archivar.quieta}}.

**Un «no» puede ser un «no sé».** El rechazo claro es `forbidden`. Contestaron otra cosa, `unavailable` o `internal`, {{archivar.durante.sin-saber}} envíos durante y {{archivar.despues.sin-saber}} después. En las sesiones con una respuesta así, el envío había entrado en {{archivar.sin-saber.adentro}}. Acá siempre fue un no, pero el SDK no lo promete: se mira si está archivada antes de decidir.

**Sellar** es del adaptador, no del SDK. En el worker de la sesión, y en turno con los envíos, anota que la sesión se cerró, retira lo nuestro que espera y aborta nuestra tarea. Desde ahí no entra ningún envío nuevo de la factory, tampoco después de restaurar. Tarda unos {{sellar.mediana}} ms.

**El sello es de la sesión,** no de una conversación. Si después de restaurarla alguien pone otra principal, entran a la principal nueva {{sello.otra.principal}} envíos, y {{sello.otra.suya}} si nombran la conversación de antes. Y si la principal ya era otra al sellar, igual frena lo nuestro que corría en la primera: {{sello.otra.trabajando}}.

**Cuánto tarda en parar de verdad,** desde que archivar contestó:

| Trabajando en | Veces | Lo peor |
|---|---|---|
| Una respuesta del modelo | {{parar.modelo.veces}} | {{parar.modelo.peor}} ms |
| Un comando | {{parar.comando.veces}} | {{parar.comando.peor}} ms |
| Un programa que el comando dejó suelto con `setsid` | {{parar.suelto.sobrevive}} siguen | No lo frena nadie |

- **Ninguna señal del SDK cubre a los comandos.** El worker se va en unos {{parar.worker.mediana}} ms (peor, {{parar.worker.peor}}). El comando siguió más de 60 ms en {{parar.comando.tarde}}, y seguía vivo cuando el SDK ya daba al worker por terminado en {{parar.comando.tras-sdk}}.
- **Un programa suelto sobrevive siempre,** también sellando. Solo lo frena algo de afuera, como una jaula o un cgroup.

## Repetir el mismo envío

La clave es el `requestId` de Durable. Se repitió tres veces más, y en un caso cinco a la vez, {{repetir.por-caso}} veces por caso: terminado, fallido, cancelado en marcha, retirado de la cola, en marcha, en cola, a la vez y con otro texto. **{{repetir.vivo}} entraron una sola vez, corrieron una sola vez y contestaron cómo terminó aquel.**

**Con el servidor muerto en medio, {{repetir.muerto}}:** ocho envíos en cada una de {{repetir.muertes}} muertes. Estaban saliendo, en cola, en marcha, cancelándose, o ya terminados, fallidos o cancelados. De los que ya tenían final, contestaron el mismo de antes de la muerte {{repetir.mismo-final}}.

- **La clave vale por conversación, no por sesión.** Si alguien cambia la principal de la sesión, repetir «a la principal» entra de nuevo: {{repetir.otra.dos-veces}}. Repetido a la conversación del primer envío, bien {{repetir.otra.suya}}.
- **Con otro texto no avisa:** contesta lo del primero e ignora el nuevo. Si eso tiene que ser un error, lo compara el adaptador.
- **Una sola entrada no es un solo pedido al modelo.** Si el servidor muere con el modelo contestando, el SDK pide esa respuesta otra vez, dentro del mismo turno: pasó en {{repetir.otro-pedido}}. Un comando cortado no se repite: el modelo recibe que quedó interrumpido.

## Qué debería cambiar en el contrato (ram4-dev/rstack#92)

1. **Causa `observed`:** pide `sent_boot`, `seen_boot`, tokens de respuesta y `server_noted`. Es infraestructura si los dos arranques difieren, no hubo tokens y no hay nota. La «ventana corta» sale.
2. **Final de un turno:** dos cuentas, `foreign_in_turn` y `foreign_before`. `null` si no hubo nota.
3. **`turn.cancel` responde** `stopped`, `shared` o `already_ended`, y cuántos mensajes ajenos quedaron esperando.
4. **El adaptador de Roam aborta su tarea, nunca la conversación,** y se hace cargo de lo que eso deja: {{carrera.own-task.en-espera}} mensajes ajenos quedaron esperando. O retoma la sesión para que los conteste, que gasta un turno de modelo, o avisa que quedaron.
5. **Antes de enviar a una sesión ya usada,** se mira su cola: lo que espere entra en nuestra corrida.
6. **`session.archive` es sellar y archivar,** en ese orden, y se repite entero hasta tener respuesta. El sello es de la sesión, y se mira también en la conversación a la que va el envío. Recién así `session.archived: done` puede prometer que no corre ningún turno ni entra ningún envío de la factory, tampoco uno que ya estaba en camino, ni si alguien la restaura o le pone otra conversación principal. Archivar sin sellar no permite prometerlo.
7. **«Ya no corre nada» se parte en dos:** los turnos, que el adaptador puede prometer, y los procesos, que no. La máquina se libera con `done` más un margen de unos segundos (2 s, contra {{parar.comando.peor}} ms de lo peor visto; no cubre programas sueltos), o con una prueba de afuera si hay jaula. Lo mismo vale para `cancelled`.
8. **`submit_idempotent` vale si el envío nombra su conversación:** `Ref` tiene que llevarla, no solo la sesión. Nombrarla no saltea el sello.
9. **Mismo `command_id` con otro contenido:** lo rechaza el adaptador, porque el SDK no se queja.
10. **Una sesión perdida** tiene tres salidas: vacía y archivada, con algo adentro, o no encontrada. Las dos últimas las ve una persona.

Para pedirle a Earendil: un motivo tipado para la caída, y una clave al crear una sesión.

## Qué no dicen estos números

- Las muertes son `SIGKILL` del servidor, con sus workers vivos. No se probó un corte de luz ni un worker muerto con el servidor en pie.
- `interrupted` y `restart_limit`, los motivos que el SDK sí tipa, no salieron nunca: hacen falta varias caídas seguidas.
- Sellar con un mensaje ajeno adentro o en cola: la corrida ajena se deja, y al restaurar sigue. No se midió.
- Sellar no frena a los subagentes que nuestra corrida haya dejado en segundo plano. No se midió.
- Los errores que reportan los servidores se guardan en `resultados/errores.jsonl` desde la última revisión: de las tandas que no se repitieron (arranque, al filo, mismo arranque, crear, cancelar al arrancar, las dos carreras y las tres de repetir) no quedó registro. En las repetidas hubo {{errores.reportados}}.
- El modelo es simulado y contesta al instante. Los tiempos son de una máquina compartida y cargada: sirven de orden de magnitud.
- Vale para la 1.11.0. Con otra versión, corré la versión corta.

## Correrlas

Con el Pi de prueba [fuera del repo](../../CONTRIBUTING.md#preparar-el-entorno), en esta carpeta:

```sh
rm -rf node_modules && npm install --ignore-scripts --no-package-lock
ln -s "$(cd ../../../pi-roam/node_modules/@earendil-works && pwd)" node_modules/@earendil-works
npm run check
npm test                          # la corta: todo, pocas veces
npm run larga -- arranque         # una tanda larga; sin nombre, las lista
npm run informe                   # las tablas y cada número de acá; con -- --escribir, arma este archivo
```

La corta tarda unos 5 minutos, y unos 10 con otros 12 programas ocupando la máquina. Espera los hechos, no un plazo; lo que nunca llega falla a los 5 minutos.

Las largas pisan su archivo de [resultados](resultados). Usan `TMPDIR`, y cada una borra su carpeta al terminar. Solo matan servidores que abrieron ellas, por su PID.
