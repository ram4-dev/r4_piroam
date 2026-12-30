// The page in a real browser, on a computer and on a phone, in Spanish and English, light and dark, over a Pi with
// made-up sessions: npm run test:browser, with CHROMIUM_BIN; pictures go to PI_ROAM_SHOTS.
import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import { dirname, join } from "node:path";
import { it } from "node:test";
import {
	BACKGROUND_CONTEXT as context,
	LocaleChoice,
	type SessionId,
	ThingsList,
	until,
} from "@earendil-works/pi-roam/v1";
import { CodingApp } from "@earendil-works/pi-roam/v1/coding";
import {
	BROWSER_SKIP,
	DESKTOP,
	openPage,
	owner,
	PHONE,
	SHOTS,
	TEST_MODEL_PROVIDER,
} from "@earendil-works/pi-roam/v1/testing";
import { DeskKind } from "../contract.ts";
import type { Facts } from "../look.ts";
import type { Reason } from "../rules.ts";
import { Store } from "../store.ts";
import { box } from "./repos.ts";
import { copyPlugin, DAY, eventually, over, pause } from "./world.ts";

const q = (selector: string) => `document.querySelector(${JSON.stringify(selector)})`;
const GB = 1024 ** 2;

for (const [name, viewport, language, colorScheme] of [
	["computer-es-light", { ...DESKTOP, width: 1440 }, "es", "light"],
	["computer-en-dark", { ...DESKTOP, width: 1440 }, "en", "dark"],
	["phone-es-dark", { ...PHONE, width: 390 }, "es", "dark"],
	["phone-en-light", { ...PHONE, width: 390 }, "en", "light"],
] as const)
	it(`shows what it would do, on ${name}`, { skip: BROWSER_SKIP }, async () => {
		await mkdir(SHOTS, { recursive: true });
		const { at, close } = await box();
		const own = join(at, "p", "pi-cleanup");
		await copyPlugin(own);
		const page = await openPage({ plugins: [own, TEST_MODEL_PROVIDER], as: owner, viewport, colorScheme }, context);
		try {
			const { browser, server } = page;
			const w = await over(server, page.as);
			const es = language === "es";
			await (await server.client(page.as, context)).root(
				async (ctx) => (await ctx.get(LocaleChoice, {})).choose(language, ctx),
				context,
			);
			const desk = await w.asServer(async (ctx) => {
				const { list } = await ctx.get(ThingsList, { workspace: w.pi, kind: DeskKind.name, from: "" });
				return (await until(list, ({ rows }) => rows.length > 0, ctx)).rows[0]!.thing;
			});
			const open = async (ready: string) => {
				await page.open(`/at/w/${w.pi}/t/${desk}?app=${CodingApp}`);
				await browser.wait(`${q(ready)} !== null`);
			};
			const shot = async (what: string, over = "[data-cleanup] h1") => {
				await browser.settled(over);
				assert.equal(await browser.evaluate("document.documentElement.scrollWidth <= innerWidth"), true, what);
				await browser.screenshot(join(SHOTS, `${name}-${what}.png`));
			};
			await open("[data-cleanup-empty]");
			await shot("empty");
			const has = (selector: string) => browser.evaluate<boolean>(`${q(selector)} !== null`);
			assert.ok(await has("[data-cleanup-again]"), "with nothing to show, it can still be asked to look");

			// A note that can't be read stops the round: it is said in the reader's words, and goes by itself.
			const odd = await w.session(es ? "Otra tarea" : "Another task");
			await w.noted(odd);
			const spoil = async (facts: string) => {
				const { machine, folder } = (await w.notes()).find((note) => note.session === odd)!;
				await w.asServer(async (ctx) =>
					(await ctx.get(Store, {})).looked({ session: odd, machine, folder, archivedAt: 0, at: 1, facts }, ctx),
				);
			};
			const says = (words: string) => `${q("[data-cleanup]")}.innerText.includes(${JSON.stringify(words)})`;
			const failing = es
				? "No se pudo leer: las carpetas. Mientras tanto, no se dice que ninguna carpeta se borraría."
				: "Couldn't read the folders. Until it can, no folder is said to be deleted.";
			await spoil(`{"shape":1}`);
			await browser.evaluate(`${q("[data-cleanup-again]")}.click()`);
			await browser.wait(says(failing));
			assert.doesNotMatch(await browser.evaluate<string>(`${q("[data-cleanup]")}.innerText`), /JSON|Unexpected/);
			await shot("failing");
			await spoil("");
			await browser.evaluate(`${q("[data-cleanup-again]")}.click()`);
			await browser.wait(`!${says(failing)}`);

			// What was seen of each is put in the store: the machine and GitHub have tests of their own.
			const pull = { merged: true, open: false, endedAt: Date.now() - 3 * DAY };
			type Seen = { readonly sizeKb: number; readonly found: readonly Reason[]; readonly prs: readonly number[] };
			const seen = (sizeKb: number, found: readonly Reason[] = [], ...prs: number[]): Seen => ({
				sizeKb,
				found,
				prs,
			});
			const factsOf = ({ sizeKb, found, prs }: Seen, folder: string): Facts => ({
				...{
					shape: 1,
					folder,
					home: server.home,
					scratchRoot: dirname(folder),
					gone: false,
					real: folder,
					links: [],
				},
				...{ found, sizeKb, repos: [] },
				commits: { at: Date.now(), triedAt: Date.now(), failed: null, found: [], proofs: [] },
				pulls: {
					...{ at: Date.now(), triedAt: Date.now(), failed: null },
					all: prs.map((n) => ({ ...pull, url: `https://github.com/acme/tienda/pull/${n}` })),
				},
			});
			const made: { session: SessionId; days: number; look: Seen | undefined }[] = [];
			const archive = async (title: string, days: number, look: Seen | undefined) => {
				const session = await w.session(title);
				await w.noted(session);
				await w.archive(session);
				made.push({ session, days, look });
			};
			await archive(es ? "Arreglar el buscador" : "Fix the search", 4, seen(2.3 * GB, [], 41, 44, 47));
			await archive(es ? "Subir fotos del producto" : "Upload product photos", 2, seen(0.9 * GB, [], 38));
			await archive(
				es ? "Probar otro carrito" : "Try another cart",
				6,
				seen(1.4 * GB, [
					{ key: "ignored", names: ["tienda/.env", "tienda/dist/"] },
					{ key: "commits", names: ["carrito-nuevo"] },
				]),
			);
			await archive(
				es ? "Medir la portada" : "Measure the home page",
				3,
				seen(0.2 * GB, [{ key: "programs", names: ["node"] }]),
			);
			await archive(
				es ? "Notas de la reunión" : "Meeting notes",
				9,
				seen(12, [{ key: "loose", names: ["notas.md"] }]),
			);
			await archive(es ? "Cambiar los colores" : "Change the colors", 0, undefined);
			await eventually("all are known to be archived", async () =>
				(await w.notes()).every(({ session, archivedAt }) => session === odd || archivedAt > 0),
			);
			// The plugin's own round ends first: it would set the dates right.
			await pause(4_000);
			for (const { session, days, look } of made) {
				if (look === undefined) continue;
				const { machine, folder, archivedAt: at } = (await w.notes()).find((note) => note.session === session)!;
				const archivedAt = at - days * DAY;
				await w.asServer(async (ctx) => {
					const store = await ctx.get(Store, {});
					await store.archived({ session, at: archivedAt, deleted: false }, ctx);
					const seen = { at: Date.now(), facts: JSON.stringify(factsOf(look, folder)) };
					await store.looked({ session, machine, folder, archivedAt, ...seen }, ctx);
				});
			}
			// Until the machine they were seen on is asked, it is named, and its folders wait.
			await open("[data-cleanup-group]");
			const named = es
				? "No se pudo comprobar esta máquina: This device. Mientras tanto, no se dice que ninguna de sus carpetas se borraría; las demás siguen igual."
				: "Couldn't check this machine: This device. None of its folders is said to be deleted meanwhile; the others stand.";
			await browser.wait(`${says(named)} || ${q("[data-cleanup-group=go]")} !== null`);
			if (await browser.evaluate<boolean>(says(named))) await shot("machine");
			await browser.wait(`${q("[data-cleanup-group=go]")} !== null`);
			await browser.wait(`document.querySelectorAll("[data-cleanup-folder]").length === 6`);
			const words = await browser.evaluate<string>(`${q("[data-cleanup]")}.innerText`);
			assert.match(words, es ? /Modo muestra: no se borra nada\./ : /Preview only: nothing is deleted\./);
			assert.match(words, es ? /Se borrarían 2 carpetas/ : /2 folders would be deleted/);
			assert.match(
				words,
				es
					? /Commits que no se encontraron en una rama de GitHub: carrito-nuevo\./
					: /Commits that weren't found in a branch on GitHub: carrito-nuevo\./,
			);
			assert.match(words, /acme\/tienda#41/);
			await shot("list");
			const heights = (selector: string) =>
				browser.evaluate<number[]>(
					`[...document.querySelectorAll(${JSON.stringify(selector)})].map((each) => each.getBoundingClientRect().height)`,
				);
			const links = await heights("[data-cleanup-folder] a[target=_blank]");
			assert.ok(links.length === 4 && links.every((height) => height >= 24), `links of ${links} px`);
			// What it is looking at has its line while there is nothing to say in it.
			assert.deepEqual(await heights("[data-cleanup-line]"), [24]);
			// The only thing to press is to look again.
			const buttons = await browser.evaluate<number>(`document.querySelectorAll("[data-cleanup] button").length`);
			assert.equal(buttons, 1);
			await browser.evaluate(`${q("[data-cleanup-group=wait]")}.scrollIntoView({ block: "end" })`);
			await shot("end", "[data-cleanup-group=wait] li");
			const pressed = Date.now();
			await browser.evaluate(`${q("[data-cleanup-again]")}.click()`);
			await eventually("each is looked at again", async () =>
				(await w.notes()).every(
					({ session, archivedAt, lookedAt }) =>
						session === odd || archivedAt > Date.now() - DAY || lookedAt > pressed,
				),
			);
			assert.deepEqual(browser.errors, []);
		} finally {
			await page.close(context);
			await close();
		}
	});
