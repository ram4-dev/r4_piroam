# Cambios

## [0.3.0]

- Una sesión encerrada por otro plugin cuenta en la máquina donde está, si ese plugin lo dice (`Cages`, en `contract.server.ts`).

## [0.2.0]

- Las máquinas pasan de la barra lateral a la de arriba: un par de columnas por cada una, su CPU y su memoria, y un signo rojo si a alguna le falta algo.
- Al pasar el puntero o tocarlas se abre la lista de siempre, con los números y el gráfico de cada una.
- En el celular está solo el botón, y se mide mientras la lista está abierta.

## [0.1.2]

- La sección y el detalle de una máquina siguen las esquinas del tema; antes eran siempre rectas.

## [0.1.1]

- Las Mac se miden: antes decían «no se puede medir».
- Una máquina que no se puede medir se vuelve a probar cada minuto mientras alguien mira, no cada 10.

## [0.1.0]

- Una sección **Máquinas** en la barra lateral: CPU, memoria y un gráfico de los últimos 10 minutos de cada máquina conectada, en vivo.
- Al tocar una, su última hora, el disco, el swap, la carga, hace cuánto está encendida y las sesiones que trabajan ahí.
- Dice cuál está sin conexión y desde cuándo, y avisa en rojo solo si le falta memoria o disco.
