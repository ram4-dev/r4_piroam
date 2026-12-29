// The page, a session's cage and what a person is asked, in a real browser over real cages: in Spanish and English, on a
// computer and a phone, light and dark. Run: npm run test:browser, with CHROMIUM_BIN.
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { mkdir } from "node:fs/promises";
import { join } from "node:path";
import { it } from "node:test";
import {
	BACKGROUND_CONTEXT as context,
	idOf,
	LocaleChoice,
	ThingsList,
	until,
	type WorkspaceId,
} from "@earendil-works/pi-roam/v1";
import {
	BROWSER_SKIP,
	DESKTOP,
	owner as machineOwner,
	type OpenedPage,
	openPage,
	PHONE,
	SHOTS,
	targetPath,
} from "@earendil-works/pi-roam/v1/testing";
import { Cage, Jaula } from "../contract.ts";
import { bash, eventually, HOME, SCRATCH, SKIP, script, world } from "./world.ts";

const [language, viewport, colorScheme] =
	process.env.JAULA_LOOK === "phone" ? (["es", PHONE, "dark"] as const) : (["en", DESKTOP, "light"] as const);
const FITS = "document.documentElement.scrollWidth <= innerWidth";

it(
	`turns a machine on, answers an agent, opens and lets out (${language})`,
	{ skip: BROWSER_SKIP || SKIP },
	async () => {
		await mkdir(SHOTS, { recursive: true });
		let page: OpenedPage | undefined;
		const w = await world([], async (plugins) => {
			page = await openPage({ plugins: [...plugins], as: machineOwner, viewport, colorScheme }, context);
			return page.server;
		});
		const { browser, server, as, open } = page!;
		const shot = (name: string) => browser.screenshot(join(SHOTS, `jaula-${name}-${language}.png`));
		const has = (selector: string) => browser.wait(`document.querySelector(${JSON.stringify(selector)}) !== null`);
		const gone = (selector: string) => browser.wait(`document.querySelector(${JSON.stringify(selector)}) === null`);
		const thingOf = (kind: typeof Jaula | typeof Cage, workspace: WorkspaceId) =>
			w.asServer(async (ctx) => {
				const { list } = await ctx.get(ThingsList, { workspace, kind: kind.name, from: "" });
				return idOf(kind as typeof Jaula, (await until(list, ({ rows }) => rows.length > 0, ctx)).rows[0]!)!;
			});
		try {
			await (await server.client(as, context)).root(
				async (ctx) => (await ctx.get(LocaleChoice, {})).choose(language as never, ctx),
				context,
			);
			const box = await w.box("taller");
			const s = await w.session("Arreglar la tienda", box, [
				bash("echo x > ~/proyecto/app.js"),
				script(
					`return await tools.ask_to_open(${JSON.stringify({ what: join(HOME, "proyecto"), mode: "write", why: "El arreglo va en app.js, que está en esa carpeta." })})`,
				),
				"Te pedí permiso para escribir en proyecto.",
				bash("echo listo > ~/proyecto/listo.txt"),
				"Listo.",
			]);
			const jaula = targetPath(
				[w.pi],
				{ kind: "thing", workspace: w.pi, thing: await thingOf(Jaula, w.pi) },
				{ kind: "settings" },
			);
			await open(jaula);
			await has(`[data-jaula-machine="${box}"]`);
			await browser.settled(`[data-jaula-machine="${box}"]`);
			await shot("off");
			await browser.click(`[data-jaula-machine="${box}"]`);
			await has("[data-jaula-confirm]");
			await browser.settled("[data-jaula-confirm]");
			await shot("confirm");
			await browser.click("[data-jaula-confirm] button:last-of-type");
			await has(`[data-jaula-accounts="${box}"]`);
			assert.equal((await w.view()).machines.find(({ machine }) => (machine as string) === box)?.on, true);
			await gone("[data-jaula-confirm]");
			await w.turn(s, 90_000);
			// What it asks, in the session.
			await open(
				targetPath([w.pi, s as string as WorkspaceId], {
					kind: "workspace",
					workspace: s as string as WorkspaceId,
				}),
			);
			await has("[data-jaula-ask]");
			await browser.settled("[data-jaula-ask]");
			assert.equal(await browser.evaluate(FITS), true);
			await shot("ask");
			await browser.click('[data-jaula-lasts="session"]');
			await eventually("the agent goes on", () => existsSync(join(HOME, "proyecto/listo.txt")));
			await w.idle(s);
			// The session's cage.
			const at = s as string as WorkspaceId;
			await open(
				targetPath(
					[w.pi, at],
					{ kind: "thing", workspace: at, thing: await thingOf(Cage, at) },
					{ kind: "settings" },
				),
			);
			await has("[data-jaula-cage]");
			await browser.settled("[data-jaula-add]");
			assert.match(
				String(await browser.evaluate('document.querySelector("[data-jaula-cage]").innerText')),
				/proyecto/,
			);
			await shot("cage");
			await browser.click("[data-jaula-add]");
			await has("[data-jaula-add-sheet]");
			await browser.type("[data-jaula-what]", join(HOME, ".aws"));
			await browser.settled("[data-jaula-add-sheet]");
			await shot("add");
			await browser.click("[data-jaula-open]");
			await eventually("it is opened", async () => (await w.now(s)).grants.length === 2);
			await gone("[data-jaula-add-sheet]");
			await open(jaula);
			await has("[data-jaula-take-back]");
			await browser.settled(`[data-jaula-machine="${box}"]`);
			assert.equal(await browser.evaluate(FITS), true);
			await shot("on");
			await browser.evaluate('document.querySelector("[data-jaula-hole=Ports]").scrollIntoView()');
			await browser.settled("[data-jaula-hole=Ports]");
			await shot("holes");
			await browser.click("[data-jaula-take-back]");
			await eventually("it is taken back", async () => (await w.now(s)).grants.length === 1);
			assert.ok(existsSync(join(SCRATCH, "Arreglar la tienda")));
		} finally {
			await browser.close?.();
			await w.close();
		}
	},
);
