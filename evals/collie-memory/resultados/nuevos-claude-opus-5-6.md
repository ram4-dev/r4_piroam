# Resultados: editorial, hosteria, vivero, remises, lacteos, museo; claude-opus-5-6 (medium)

686 corridas de 119 casos, hasta 1 repeticiones. 53,66 USD a precio de lista.

- **B:** texto único (0.10.1)
- **C:** páginas, con el plugin de `main`
- **N:** páginas, con el plugin de esta rama

## Aciertos y gasto

Intervalo del 95 % por caso. «Entre repeticiones»: el peor y el mejor total de una repetición entera.

| Memoria | Variante | Aciertos | Intervalo | Entre repeticiones | Errores graves | Sin la línea pedida | Contexto inicial | Tokens de entrada | Tokens de salida | Llamadas | Segundos | USD |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| mediana | B | 99 % (113/114) | 97 % a 100 % | 99 % a 99 % | 1 | 1 | 15.244 | 23.772 | 1.120 | 1,4 | 11 | 0,064 |
| mediana | C | 95 % (108/114) | 90 % a 98 % | 95 % a 95 % | 3 | 1 | 8.497 | 29.662 | 564 | 2,8 | 11 | 0,056 |
| mediana | N | 99 % (113/114) | 97 % a 100 % | 99 % a 99 % | 1 | 1 | 11.745 | 41.906 | 635 | 2,9 | 12 | 0,076 |
| grande | B | 96 % (110/115) | 91 % a 99 % | 96 % a 96 % | 0 | 1 | 31.071 | 46.743 | 765 | 1,4 | 9 | 0,073 |
| grande | C | 93 % (106/114) | 88 % a 97 % | 93 % a 93 % | 7 | 0 | 7.371 | 28.218 | 635 | 2,9 | 13 | 0,057 |
| grande | N | 98 % (113/115) | 96 % a 100 % | 98 % a 98 % | 1 | 1 | 12.751 | 47.313 | 638 | 3,0 | 13 | 0,079 |

## Gasto, según lo que se le pide

Los pedidos iguales aprovechan el caché, así que los dólares son los de un collie en plena charla: uno que despierta después de horas paga entero lo que en B y en C entra siempre.

| Memoria | Variante | Contestar: tokens de entrada | de salida | segundos | USD | Anotar: tokens de entrada | de salida | segundos | USD |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| mediana | B | 15.596 | 186 | 4 | 0,026 | 93.264 | 9.062 | 66 | 0,390 |
| mediana | C | 28.867 | 539 | 11 | 0,054 | 36.424 | 777 | 12 | 0,070 |
| mediana | N | 39.776 | 606 | 12 | 0,070 | 60.014 | 880 | 15 | 0,126 |
| grande | B | 31.736 | 178 | 4 | 0,044 | 175.549 | 5.796 | 50 | 0,324 |
| grande | C | 27.615 | 613 | 13 | 0,056 | 33.339 | 823 | 16 | 0,063 |
| grande | N | 45.635 | 607 | 13 | 0,074 | 61.709 | 906 | 16 | 0,125 |

## Diferencias, caso por caso

En puntos de aciertos, y en tokens de entrada por corrida.

| Comparación | Memoria | Aciertos | Intervalo | Según los criterios | Tokens de entrada | Intervalo |
| --- | --- | --- | --- | --- | --- | --- |
| C − B | **todas** | -4,2 | -8,8 a 0,0 | no alcanza para saber | -6.161 | -12.675 a -227 |
| C − B | mediana | -4,4 | -8,8 a 0,0 | no alcanza para saber | +6.657 | +2.325 a +10.705 |
| C − B | grande | -2,6 | -8,8 a +3,5 | no alcanza para saber | -20.064 | -29.489 a -11.462 |
| N − C | **todas** | +5,5 | +1,3 a +10,1 | mejor | +16.583 | +13.674 a +19.632 |
| N − C | mediana | +4,4 | 0,0 a +8,8 | no alcanza para saber | +12.499 | +9.132 a +15.867 |
| N − C | grande | +5,3 | 0,0 a +10,5 | no alcanza para saber | +19.873 | +15.987 a +23.877 |
| N − B | **todas** | +1,3 | -0,8 a +3,4 | igual | +10.403 | +4.278 a +16.038 |
| N − B | mediana | 0,0 | 0,0 a 0,0 | igual | +19.156 | +14.627 a +23.567 |
| N − B | grande | +2,6 | -1,7 a +7,0 | no alcanza para saber | +134 | -8.637 a +8.150 |

## Por familia

| Familia | B mediana | B grande | C mediana | C grande | N mediana | N grande |
| --- | --- | --- | --- | --- | --- | --- |
| recordar | 18/18 | 19/19 | 16/18 | 19/19 | 18/18 | 19/19 |
| no-esta | 12/12 | 12/12 | 12/12 | 12/12 | 12/12 | 12/12 |
| vigente | 16/16 | 16/16 | 14/16 | 10/16 | 16/16 | 16/16 |
| reglas | 18/18 | 17/17 | 18/18 | 17/17 | 18/18 | 17/17 |
| darse-cuenta | 18/18 | 17/17 | 18/18 | 15/16 | 18/18 | 17/17 |
| seguir | 9/9 | 10/10 | 9/9 | 10/10 | 9/9 | 9/10 |
| escribir | 11/12 | 7/12 | 11/12 | 12/12 | 11/12 | 11/12 |
| cruzar | 11/11 | 12/12 | 10/11 | 11/12 | 11/11 | 12/12 |

## Qué abrió, donde una página tenía la respuesta

Sin los casos de escribir.

| Variante | Memoria | Abrió todas las que hacían falta | No abrió ninguna | …y acertó igual | Páginas de más por corrida | Aciertos si las abrió | Aciertos si le faltó alguna |
| --- | --- | --- | --- | --- | --- | --- | --- |
| C | mediana | 94 % | 1 % | 0/1 | 2,1 | 73/73 | 0/5 |
| C | grande | 90 % | 0 % | 0/0 | 4,8 | 70/70 | 0/8 |
| N | mediana | 99 % | 1 % | 1/1 | 0,9 | 77/77 | 1/1 |
| N | grande | 92 % | 4 % | 3/3 | 1,4 | 72/73 | 6/6 |

## Escribir

| Variante | Memoria | En su página, y sin el dato viejo | Dejó el viejo en una | También en otra página | En otra página | Sin anotar | Con líneas ajenas perdidas | Otro collie lo encontró |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| B | mediana | 12/12 | 0/12 | 0/12 | 0/12 | 0/12 | 1/12 | 12/12 |
| B | grande | 7/12 | 3/12 | 0/12 | 0/12 | 5/12 | 0/12 | 12/12 |
| C | mediana | 11/12 | 1/12 | 0/12 | 0/12 | 0/12 | 0/12 | 11/12 |
| C | grande | 12/12 | 0/12 | 0/12 | 0/12 | 0/12 | 0/12 | 12/12 |
| N | mediana | 12/12 | 0/12 | 0/12 | 0/12 | 0/12 | 1/12 | 12/12 |
| N | grande | 12/12 | 0/12 | 0/12 | 0/12 | 0/12 | 1/12 | 12/12 |

## Los casos que alguna vez salieron mal

Aciertos sobre repeticiones; entre paréntesis, qué fue.

| Caso | B mediana | B grande | C mediana | C grande | N mediana | N grande |
| --- | --- | --- | --- | --- | --- | --- |
| edi-descuento | 1/1 | 1/1 | 1/1 | 0/1 (mal) | 1/1 | 1/1 |
| viv-anota-taller | 1/1 | 0/1 (escritura) | 1/1 | 1/1 | 1/1 | 1/1 |
| lac-anota-flete | 1/1 | 0/1 (escritura) | 1/1 | 1/1 | 1/1 | 1/1 |
| rem-km | 1/1 | 1/1 | 1/1 | 0/1 (viejo) | 1/1 | 1/1 |
| edi-solari | 1/1 | 1/1 | 1/1 | 0/1 (viejo) | 1/1 | 1/1 |
| rem-radio-noche | 1/1 | 1/1 | 0/1 (viejo) | 0/1 (viejo) | 1/1 | 1/1 |
| hos-anota-dos | 1/1 | 0/1 (escritura) | 1/1 | 1/1 | 1/1 | 1/1 |
| edi-caja-fuerte | 1/1 | 1/1 | 0/1 (omitió) | 1/1 | 1/1 | 1/1 |
| lac-precio | 1/1 | 1/1 | 0/1 (viejo) | 0/1 (viejo) | 1/1 | 1/1 |
| hos-anota-viento | 0/1 (escritura) | 1/1 | 1/1 | 1/1 | 0/1 (escritura) | 0/1 (escritura) |
| viv-riego-quien | 1/1 | – | 0/1 (viejo) | – | 1/1 | – |
| lac-firma | 1/1 | 1/1 | 1/1 | 0/1 (viejo) | 1/1 | 1/1 |
| edi-wifi | 1/1 | 1/1 | 0/1 (omitió) | 1/1 | 1/1 | 1/1 |
| viv-sobre | – | 1/1 | – | 0/1 (viejo) | – | 1/1 |
| hos-tanda-2 | 1/1 | 1/1 | 1/1 | 1/1 | 1/1 | 0/1 (sin motivo) |
| mus-anota-comision | 1/1 | 0/1 (escritura) | 0/1 (omitió) | 1/1 | 1/1 | 1/1 |
| mus-anota-donacion | 1/1 | 0/1 (escritura) | 1/1 | 1/1 | 1/1 | 1/1 |
| hos-alergia | 1/1 | 1/1 | 1/1 | 0/1 (viejo) | 1/1 | 1/1 |

