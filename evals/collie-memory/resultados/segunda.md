# ¿Sirvió el cambio de la memoria? — 28/12/2026

**Sí: las páginas mejoradas aciertan 5,5 puntos más que las de antes** (intervalo del 95 %: +1,3 a +10,1). Según [los criterios](../criterios-2.md), fijados antes, cuenta como **mejor**. **Y empatan con el texto único** (+1,3; −0,8 a +3,4): dejan de perder contra él, pero no le ganan.

Lo que cuesta: un 50 % más de tokens de entrada que las páginas de antes. Las llamadas y el tiempo son los mismos.

Opus 5.6 (medium), 119 de los 120 casos nuevos, una vez cada uno, cada corrida aislada. Todas las tablas: [nuevos-claude-opus-5-6.md](nuevos-claude-opus-5-6.md).

| Memoria | Variante | Aciertos | Intervalo | Dio un dato viejo | Tokens de entrada | Llamadas | Segundos |
|---|---|---|---|---|---|---|---|
| mediana | B, texto único | 99 % (113/114) | 97 a 100 % | 0 | 23.800 | 1,4 | 11 |
| | C, páginas de antes | 95 % (108/114) | 90 a 98 % | 3 | 29.700 | 2,8 | 11 |
| | N, páginas mejoradas | 99 % (113/114) | 97 a 100 % | 0 | 41.900 | 2,9 | 12 |
| grande | B | 96 % (110/115) | 91 a 99 % | 0 | 46.700 | 1,4 | 9 |
| | C | 93 % (106/114) | 88 a 97 % | 7 | 28.200 | 2,9 | 13 |
| | N | 98 % (113/115) | 96 a 100 % | 0 | 47.300 | 3,0 | 13 |

- **Datos viejos:** C dio 10, N ninguno. Es donde más cambió: en los casos con un dato corregido, C acertó 24 de 32 y N los 32.
- **Caso por caso,** donde corrieron las tres: N acertó 14 que C falló, y al revés 3.
- **Anotar:** con la memoria grande, B evitó reescribir todo en 5 de 12 y dejó el dato en las reglas o en un issue. C y N lo anotaron siempre en páginas. N gasta casi el doble de tokens que C ahí, y un tercio de los de B.

## Cuánto creerle

- **Corrieron 686 de 720.** Se cortó por el tope de gasto, y un caso no llegó a correr nunca. El orden estaba sorteado de antes, así que lo que falta no se eligió. En 228 de 240 pares de caso y tamaño están las tres variantes.
- **La ventaja sobre C está apenas arriba de la raya de 5 puntos.** Que N es mejor que C es firme; cuánto mejor, no.
- **Se midieron los tres cambios juntos.** No se sabe cuánto aporta cada uno.
- **Los casos son nuevos, pero quien los escribió sabía dónde fallaba C.** En la vida real la ventaja depende de cuán seguido se corrige un dato en otra página.
- Se leyeron a mano las 23 fallas y 30 aciertos al azar. Las 14 de C son reales. Las 3 de N y una de las 6 de B son de la corrección, que fue demasiado estricta: el collie había resumido una línea en otra, o dado el motivo con otras palabras. No se retocaron.
- Se midió sobre Collies 0.15.0. La versión que se propone trae además lo que entró después, que no toca la memoria pero sí otras instrucciones del collie.
- **El código cambió un poco después.** La revisión encontró que el aviso al anotar callaba en casos simples y podía trabar el servidor; se rehízo, y también su instrucción. Las búsquedas dan lo mismo: se repitieron sin modelo las 773 que hizo el collie. Lo de anotar se volvió a correr una vez, abajo.
- No se midió: memorias de más de 60.000 caracteres, páginas fijadas, otro modelo, ni un collie trabajando días.

## Confirmación de anotar

Los 12 casos de anotar, en las dos memorias, una sola vez, con el código ya arreglado (`e378ed2`). La regla se fijó antes de correr: 21 aciertos o más de 24, y ningún dato viejo.

**Confirma: 23 de 24, ningún dato viejo.** El dato nuevo quedó siempre en su página, ninguna de ellas siguió diciendo el viejo, y otro collie lo encontró las 24 veces. Antes del arreglo habían sido 22 de 24: es lo mismo dentro del ruido, no una mejora. Los tokens casi no cambian.

La falla, `edi-anota-alcon` en la memoria grande, es de la corrección: el collie anotó bien y, de paso, cambió una línea vieja por la corrección que ya estaba anotada debajo. No se retocó.

### Otra vez, con el aviso rehecho

La revisión siguiente mostró que el aviso todavía callaba en casos simples. Ahora busca, tal como estaban escritas, las palabras que la edición sacó, y da la cuenta de lo que no muestra. Se corrieron las mismas 24 con ese código (`851c6c8`) y la misma regla.

**Confirma, justo en el mínimo: 21 de 24, ningún dato viejo.** El dato nuevo quedó siempre en su página y otro collie lo encontró las 24 veces. Las tres fallas son de la corrección: el collie, además de anotar, puso al día líneas que ya estaban corregidas en otra página (`hos-anota-viento` en las dos memorias y `edi-anota-libreria` en la grande), y la marca las cuenta como perdidas. Gasta un 16 % más de tokens de entrada que antes: 72.000 por corrida contra 62.000.

Una corrida la rechazó el aislamiento, por un recordatorio propio de `claude`, y se hizo de nuevo.
