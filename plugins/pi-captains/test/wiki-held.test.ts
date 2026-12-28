// How long saving a page holds the server's thread, which every session of the Pi waits for, on a real server with as
// much memory as there may be.
import assert from "node:assert/strict";
import { it } from "node:test";
import { fileURLToPath } from "node:url";
import { captainServer } from "./captain-server.ts";

const ROOT = fileURLToPath(new URL("../", import.meta.url));
let seed = 7;
function next(most: number): number {
	seed = (seed * 48_271) % 2_147_483_647;
	return seed % most;
}
const word = () => `pal${String.fromCharCode(97 + next(26), 97 + next(26))}abra`;
function page(chars: number): string {
	let text = "";
	while (text.length < chars - 90) text += `- ${Array.from({ length: 6 }, word).join(" ")} ${next(9_999)}\n`;
	return text;
}
const rest = (ms: number) => new Promise((go) => setTimeout(go, ms));

/** The longest nothing else could run while `work` did. */
async function held(work: () => Promise<unknown>): Promise<number> {
	let longest = 0;
	let isOn = true;
	let last = performance.now();
	const tick = () => {
		const now = performance.now();
		longest = Math.max(longest, now - last);
		last = now;
		if (isOn) setImmediate(tick);
	};
	setImmediate(tick);
	await work();
	// What follows from it is worked out after it answered.
	await rest(200);
	isOn = false;
	return longest;
}

for (const [count, chars] of [
	[6, 56_000],
	[98, 4_000],
] as const)
	it(`saves one of ${count} pages of ${chars} characters without holding the thread for 100 ms`, async () => {
		const captain = await captainServer(ROOT, { mission: "" });
		try {
			await captain.lead(async (book, ctx) => {
				for (let n = 0; n < count; n++) await book.putPage({ page: `p${n}`, text: page(chars), about: "x" }, ctx);
			});
			for (const what of ["anew", "edited"]) {
				const times: number[] = [];
				for (let n = 0; n < 4; n++) {
					const [now] = (await captain.lead((book, ctx) => book.readPages({ pages: ["p1"] }, ctx))).pages;
					const text = what === "anew" ? page(chars) : now!.text.replace(/\d+/, String(70_000 + n));
					await rest(200);
					times.push(
						await held(() => captain.lead((book, ctx) => book.putPage({ page: "p1", text, rev: now!.rev }, ctx))),
					);
				}
				console.log(`${count} of ${chars}, ${what}: ${times.map(Math.round).join(", ")} ms`);
				// Other work of the machine can only add to it: the second best is what the saving itself takes.
				assert.ok(times.sort((a, b) => a - b)[1]! < 100, `${times}`);
			}
		} finally {
			await captain.close();
		}
	});
