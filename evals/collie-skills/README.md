# ¿Sirven las skills de fábrica de los collies?

Tres pedidos inventados a un collie de verdad, con las skills encendidas y apagadas: partir un pedido en issues, retomar un trabajo y mandar un encargo vago. Otra corrida del mismo modelo corrige lo que hizo contra diez puntos por caso ([casos.ts](casos.ts)), sin saber cuál era cuál.

## Lo que dio (27/12/2026)

Opus 5.6 (medium), dos repeticiones. Puntos sobre 10:

| Caso | Con skills | Sin skills | Qué cambió |
|---|---|---|---|
| Partir en issues (`plan-issues`) | 10 y 10 | 7 y 8 | Con ella, un solo issue es dueño del estado del turno. Sin ella, cancelar y ofrecer el turno quedaron en dos issues que tocan el mismo código |
| Retomar (`recall`) | 9 y 9 | 7 y 8 | Poco: cuenta mejor por qué se revirtieron los intentos anteriores |
| Encargo vago (`sharpen`) | 10 y 10 | 8 y 9 | Poco: el encargo pide probar las alternativas y elegir por lo medido |

- El collie leyó sola la skill que correspondía en las seis corridas.
- **Cuesta más:** 277 tokens en cada pedido, por la lista, y leer la skill cuando la usa.

**Cuánto creerle: es una señal, no una prueba.** Son dos corridas por caso. Los puntos se escribieron antes de correr, pero los escribió quien adaptó las skills, así que premian lo que ellas piden. Sin skills el collie ya trabaja bien: donde más se nota es al partir. `captain`, `issue-dispatch` y `deploy` no se midieron.

Entre la primera corrida de `partir` y las demás se agregó una línea a `plan-issues` (en qué idioma escribir). Después de medir se acortó la lista, de 391 tokens a 277. Con la corta se corrió solo `partir`, una vez: leyó la skill y sacó 10. Las otras dos no, porque el cupo de la cuenta estaba alto.

## Correrlas

Gastan del cupo de la suscripción de `claude` en esa máquina, por eso no corren en el CI. Las once últimas costaron 1,80 USD a precio de lista. El entorno se prepara como dice [collie-memory](../collie-memory/README.md#correrlas), enlazando también esta carpeta.

```sh
npm run correr -- --solo partir --variantes con --repeticiones 1
```

`--tope` son dólares (3) y `--cupo-semana`, la parte del cupo semanal en la que para (0.5). Lo que escribió el modelo queda en `corridas.jsonl`, que no se sube.
