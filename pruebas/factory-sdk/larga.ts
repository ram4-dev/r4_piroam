// The long run: `npm run larga -- <experiment> [times]`, its rows to `resultados/<experiment>.jsonl` (written anew).

import { writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import {
	ajenas,
	alFilo,
	arranque,
	cancelarAlArrancar,
	carrera,
	carreraAlEntrar,
	crear,
	mismoArranque,
	type Take,
	toFile,
} from "./experimentos.ts";

const ALL: Record<string, [times: number, run: (times: number, take: Take) => Promise<void>]> = {
	arranque: [100, arranque],
	"al-filo": [100, alFilo],
	"mismo-arranque": [50, mismoArranque],
	crear: [200, crear],
	"cancelar-al-arrancar": [40, cancelarAlArrancar],
	ajenas: [100, ajenas],
	carrera: [100, carrera],
	"carrera-al-entrar": [100, carreraAlEntrar],
};
const [name = "", times] = process.argv.slice(2);
const found = ALL[name];
if (found === undefined) {
	console.error(`Cuál: ${Object.keys(ALL).join(", ")}`);
	process.exit(2);
}
const path = fileURLToPath(new URL(`./resultados/${name}.jsonl`, import.meta.url));
writeFileSync(path, "");
const began = Date.now();
await found[1](Number(times ?? found[0]), toFile(path));
console.log(`${name}: ${Math.round((Date.now() - began) / 1000)} s`);
process.exit(0);
