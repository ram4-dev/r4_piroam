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

/** One line, and no word of it twice. */
const line = (chars: number) =>
	Array.from({ length: chars / 6 }, () => `x${next(99_999_999).toString(36)}`)
		.join(" ")
		.slice(0, chars);

for (const [count, chars, text, what] of [
	[6, 56_000, page, "pages"],
	[98, 4_000, page, "pages"],
	[6, 58_000, line, "pages of one line"],
] as const)
	it(`saves one of ${count} ${what} of ${chars} characters without holding the thread for 100 ms`, async () => {
		const captain = await captainServer(ROOT, { mission: "" });
		try {
			await captain.lead(async (book, ctx) => {
				for (let n = 0; n < count; n++) await book.putPage({ page: `p${n}`, text: text(chars), about: "x" }, ctx);
			});
			for (const how of ["anew", "edited"]) {
				const times: number[] = [];
				// A busy machine takes the thread away by itself, for as long: what the saving takes is there every time.
				for (let n = 0; n < 10 && times.filter((each) => each < 100).length < 2; n++) {
					const [now] = (await captain.lead((book, ctx) => book.readPages({ pages: ["p1"] }, ctx))).pages;
					const next = how === "anew" ? text(chars) : now!.text.replace(/\w+/, `y${70_000 + n}`);
					await rest(200);
					times.push(
						await held(() =>
							captain.lead((book, ctx) => book.putPage({ page: "p1", text: next, rev: now!.rev }, ctx)),
						),
					);
				}
				console.log(`${count} ${what} of ${chars}, ${how}: ${times.map(Math.round).join(", ")} ms`);
				assert.ok(times.filter((each) => each < 100).length === 2, `${times}`);
			}
		} finally {
			await captain.close();
		}
	});
