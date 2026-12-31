# Casos del TypeScript para RStack Factory

El núcleo de [RStack Factory](https://github.com/ram4-dev/rstack/issues/90) porta a Blood reglas que hoy corren acá, en `pi-balancer` y `pi-verdicts`. Estos casos dicen qué contesta el TypeScript a cada entrada, para comparar los dos.

Las salidas salen de correr el código de los plugins. No hay ninguna escrita a mano, ni una copia del código.

## Archivos

| Archivo | Qué es |
|---|---|
| `casos.ndjson` | Un caso por línea, ordenados por `id` |
| `manifiesto.json` | Cuántos son, de qué commits salieron, con qué Pi Roam, y el `sha256` de `casos.ndjson` tal como está en disco |
| `entradas/` | Las entradas, y qué número prueba cada una |

```json
{"commit":"…","edge":"at","fn":"limits.usualMinRam","id":"limits.usualMinRam.at","input":{"ramTotalGb":8},"output":1,"rule":"min-ram-size-8"}
```

- **`commit`** es el último que cambió algún archivo que corre para esa función.
- **`rule` y `edge`** están en los casos de un número: `below`, `at` y `above` son uno menos, justo y uno más.

## Comandos

Hace falta Pi Roam enlazado en los plugins, como dice [Preparar el entorno](../../CONTRIBUTING.md#preparar-el-entorno). Todos corren desde la raíz, sin red ni modelos.

```sh
node scripts/casos-factory/casos.mjs comparar     # qué casos cambian con el código de ahora
node scripts/casos-factory/casos.mjs generar      # los vuelve a escribir
node scripts/casos-factory/casos.mjs contestar    # contesta entradas, para el diferencial
node scripts/casos-factory/casos.mjs cobertura    # qué partes del código no corre ningún caso
node --test scripts/casos-factory/test/*.test.mjs
```

### Cuando cambia un plugin

Por ejemplo, cuando entre la PR #180, con `main` al día:

```sh
node scripts/casos-factory/casos.mjs comparar && echo "ninguna salida cambió"
node scripts/casos-factory/casos.mjs generar
git diff --stat scripts/casos-factory
```

`comparar` nombra cada caso que cambió, con el valor de antes y el de ahora, y sale con 1. Si el código lanza, o contesta algo que no tiene forma en JSON, el caso sale como `falla` y sigue con los demás. Se corre **antes** de `generar`, que pisa los viejos. Contra los de otro commit: `git show <commit>:scripts/casos-factory/casos.ndjson > antes.ndjson` y `comparar antes.ndjson`. Con `--fuente <carpeta>` usa el código de otro checkout, por ejemplo el de una PR sin mergear.

`generar` necesita los plugins commiteados y la historia completa: si no, no podría decir de qué commit salen.

### El diferencial

`contestar` lee un JSON por línea y escribe una respuesta por línea, en el mismo orden:

```text
→ {"id":"1","fn":"limits.usualMinRam","input":{"ramTotalGb":7.5}}
← {"id":"1","output":1}
→ {"id":"2","fn":"nada","input":{}}
← {"error":"no function is \"nada\": …","id":"2"}
```

Una línea que no se puede leer se contesta con `error` y no corta las demás.

## Cómo leerlos

- **Claves:** en orden de sus unidades UTF-16, sin espacios. El orden de una clave nunca significa nada.
- **Listas:** su orden sí importa. En `queue.run`, `machines` es la lista de máquinas en el orden en que Pi las da, y lo que depende de un orden usa ese. Las listas que el TypeScript arma con el orden de las claves de `dispatch.json` (`machines`, `repos`, `problems`) van ordenadas; compará las tuyas ordenadas igual.
- **Un repo dos veces en `dispatch.json`** (`acme/x` y `ACME/X`): el problema nombra al segundo del archivo. Es lo único que depende del orden de sus claves.
- **Textos:** sin medios caracteres UTF-16 (`"\ud800"`): son un error.
- **Números:** decimales de doble precisión, sin exponente, `-0` ni enteros de más de 2^53. Un entero va sin `.0`, también donde puede haber decimales. Lo que no se puede escribir así es un error.
- **Tiempos:** milisegundos desde un 0 inventado. Ninguno sale del reloj.
- **`null`:** también es lo que contesta una función que no devuelve nada, como `verdict.verdictOf` sin veredicto. Un campo sin valor no está.
- **`{"invalid":"/ruta"}`:** no es una entrada; la ruta es la de lo primero que está mal. Se comprueba antes de correr, con los esquemas de los plugins y con [lo que un Pi puede decir](#lo-que-un-pi-puede-decir).
- **`not JSON`:** el detalle lo redacta el parser de Node, así que no va.
- **Largos y orden de textos:** en unidades UTF-16, como en JavaScript.

## Funciones

| `fn` | Código |
|---|---|
| `choose.*` | `choose.ts`: quién puede, por qué no los demás, y en qué orden |
| `limits.*` | `limits.ts` |
| `governed.governed` | `governed.ts` |
| `dispatch.parse`, `.view`, `.path`, `.file` | `dispatch.ts`. `.file` es lo que queda guardado al cambiar el archivo: lo último válido |
| `queue.order`, `.store` | `store.ts`: el orden, y cada operación sobre las filas |
| `queue.keep` | `queue.ts`: guardar una máquina, 10 minutos por hora |
| `queue.run` | `queue.ts`, `placer.ts`, `taken.ts` y `store.ts` juntos, paso a paso |
| `queue.changed`, `.words` | `placer.ts`: una máquina que ahora es otra, y el motivo en una línea |
| `holds.count` | `taken.ts`: los lugares tomados, y cuáles vencen |
| `verdict.*`, `publish.*` | `verdict.ts` y `publish.ts` |

`queue.*` y `holds.*` usan su almacén de verdad, en memoria. Lo que le preguntan a Pi (máquinas, medidas, sesiones) lo contesta el caso, desde `lib/mundo.mjs`. En `queue.run`, los avisos van separados por tipo (`granted`, `opened`, `moved`, `ended`), porque entre dos tipos no hay un orden fijo.

### Lo que un Pi puede decir

`lib/mundo.mjs` no contesta nada propio: los motivos de afuera (`problem`, `noFolder`, `failure`) los trae la entrada. Lo que ningún Pi podría decir es `invalid`:

- una medida que Linux no puede expresar: con más de un decimal, bajo cero, más de 100 %, una CPU menor que su carga, o falta de memoria con más del 25 % libre;
- una máquina que no contesta sin decir por qué, dos con el mismo `id`, o un paso sobre una que no está;
- una sesión terminada para siempre que sigue trabajando, o un lugar guardado para una que nadie nombra.

Una medida imposible pero expresable, como más RAM libre que total, sí corre: la rechaza el Balancer, con sus palabras.

## Números de «Placement»

| Regla | `rule` |
|---|---|
| 60 % de espera de CPU, o 2 tareas por núcleo | `cpu-wait-60`, `load-per-core-2` |
| 50 % de swap, solo con un 25 % de RAM o menos | `swap-50`, `swap-little-left-25` |
| 1 GB de RAM libre hasta 8 GB, y 1,5 desde ahí | `min-ram-1`, `min-ram-1.5`, `min-ram-size-8` |
| 3 GB de disco | `min-disk-3` |
| Urgente a las 2 h | `urgent-2h` |
| 60 s entre aperturas | `pause-60s` |
| Vence a las 24 h | `expires-24h` |
| Se guarda una máquina desde los 30 min, 10 por hora | `patience-30min`, `kept-10min`, `kept-again-60min` |
| Reservas: 2 min sin abrir, 5 sin trabajo, 3 recién abierta | `hold-opening-2min`, `hold-waiting-5min`, `hold-fresh-3min` |

## Lo que no cubren

- **Worktrees, avisos de máquina exigida y pantallas:** no se portan.
- **Dos cosas a la vez:** cancelar mientras se elige, una apertura más lenta que los 2 minutos, o un plugin que se apaga con su lugar ya dado.
- **Esperas reales:** los 8 s para medir una máquina o buscar una carpeta. En los casos nada tarda; la que no contesta lo dice.
- **Cómo se mide una máquina** (`measure.ts`): en macOS, con un texto roto, o con más de un comando pesado. Se queda en el Balancer, y los casos dan la medida ya hecha.
- **La carpeta habitual de quien pide,** y el aviso cuando una persona cancela.
- **Lo que `server.ts` de `pi-verdicts` decide antes de publicar:** que el rol sea `verifier`, y seguir una cola 3 días.
- **Dos máquinas con el mismo nombre, igual de llenas:** el código no define cuál va primero.
- **Un mínimo infinito en `dispatch.json`** (`1e400`): el código lo acepta y no tiene forma en JSON.
