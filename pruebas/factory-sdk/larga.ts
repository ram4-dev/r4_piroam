// The long run: `npm run larga -- <experiment> [times]`, its rows to `resultados/<experiment>.jsonl` (written anew).

import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import {
	ajenaDespues,
	ajenas,
	alFilo,
	archivar,
	archivarAlMorir,
	arranque,
	cancelarAlArrancar,
	carrera,
	carreraAlEntrar,
	crear,
	demorado,
	mismoArranque,
	repetir,
	repetirAlMorir,
	repetirEnOtra,
	restaurar,
	sellarEnOtra,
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
	"ajena-despues": [40, ajenaDespues],
	carrera: [100, carrera],
	"carrera-al-entrar": [100, carreraAlEntrar],
	archivar: [30, archivar],
	"archivar-al-morir": [60, archivarAlMorir],
	demorado: [40, demorado],
	"sellar-en-otra": [30, sellarEnOtra],
	restaurar: [20, restaurar],
	repetir: [100, repetir],
	"repetir-en-otra": [40, repetirEnOtra],
	"repetir-al-morir": [100, repetirAlMorir],
};
const [name = "", times] = process.argv.slice(2);
const found = ALL[name];
if (found === undefined) {
	console.error(`Cuál: ${Object.keys(ALL).join(", ")}`);
	process.exit(2);
}
const path = fileURLToPath(new URL(`./resultados/${name}.jsonl`, import.meta.url));
writeFileSync(path, "");
// The errors its servers report, by experiment: those of this one written anew.
const errors = fileURLToPath(new URL("./resultados/errores.jsonl", import.meta.url));
const others = existsSync(errors) ? readFileSync(errors, "utf8").split("\n").filter(Boolean) : [];
const kept = others.filter((line) => (JSON.parse(line) as { tanda: string }).tanda !== name);
writeFileSync(errors, kept.map((line) => `${line}\n`).join(""));
const began = Date.now();
await found[1](Number(times ?? found[0]), toFile(path, errors, name));
console.log(`${name}: ${Math.round((Date.now() - began) / 1000)} s`);
process.exit(0);
