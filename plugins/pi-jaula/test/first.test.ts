import { it } from "node:test";
import { bash, pause, read, SCRATCH, SKIP, world } from "./world.ts";

it("first", { skip: SKIP }, async () => {
	const w = await world();
	try {
		const box = await w.box("taller");
		await w.turnOn(box);
		console.log(JSON.stringify(await w.view(), null, 1).slice(0, 900));
		const s = await w.session("uno", box, [
			bash("id; pwd; ls -A ~ > ./casa.txt; touch ~/x 2> ./no.txt; echo hola > a.txt; tr '\\0' '\\n' < /proc/self/environ > env.txt; ps ax > ps.txt; cat /run/jaula/guard >> ps.txt"),
			"ok",
		]);
		await w.turn(s, 90_000);
		console.log(await w.answer(s), await w.location(s), await w.may(s, box), await w.may(s, w.device));
		for (const f of ["casa.txt", "no.txt", "a.txt", "env.txt", "ps.txt"]) console.log("--", f, "\n" + read(`${SCRATCH}/uno/${f}`));
		console.log(await w.now(s));
		await pause(100);
	} finally {
		await w.close();
	}
});
