// The page, a session's cage and what a person is asked, in a real browser over real cages: in Spanish and English, on a
// computer and a phone, light and dark. Run: npm run test:browser, with CHROMIUM_BIN.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, rmSync } from "node:fs";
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
import { bash, eventually, HOME, madeUp, SCRATCH, SKIP, script, world } from "./world.ts";

const [language, viewport, colorScheme] =
	process.env.JAULA_LOOK === "phone"
		? (["es", { ...PHONE, width: Number(process.env.JAULA_WIDTH ?? PHONE.width) }, "dark"] as const)
		: (["en", DESKTOP, "light"] as const);
const FITS = "document.documentElement.scrollWidth <= innerWidth";
/** Whether every way back is whole on the page, and no words go under it. */
const CLEAR = `[...document.querySelectorAll("[data-jaula-take-back]")].every((button) => {
	const at = button.getBoundingClientRect();
	const range = document.createRange();
	const row = button.parentElement.parentElement;
	const texts = document.createTreeWalker(row, NodeFilter.SHOW_TEXT);
	for (let text = texts.nextNode(); text; text = texts.nextNode()) {
		if (button.contains(text)) continue;
		range.selectNodeContents(text);
		for (const box of range.getClientRects())
			if (box.right > at.left + 1 && box.left < at.right && box.bottom > at.top && box.top < at.bottom) return false;
	}
	return at.left >= 0 && at.right <= innerWidth && button.scrollWidth <= button.clientWidth + 1;
})`;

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
			const long = join(HOME, "proyecto", "unacarpetaconunnombremuylargoysinguiones".repeat(2));
			mkdirSync(madeUp(long), { recursive: true });
			const s = await w.session("Arreglar la tienda", box, [
				bash("echo x > ~/proyecto/app.js"),
				script(
					`return await tools.ask_to_open(${JSON.stringify({ what: join(HOME, "proyecto"), mode: "write", why: "El arreglo va en app.js, que está en esa carpeta." })})`,
				),
				"Te pedí permiso para escribir en proyecto.",
				bash("echo listo > ~/proyecto/listo.txt"),
				"Listo.",
			]);
			// One that works in a worktree: told before the machine is turned on.
			const repo = madeUp(join(HOME, "tienda"));
			const git = (...args: string[]) =>
				execFileSync("git", ["-C", repo, ...args], { env: { ...process.env, HOME }, stdio: "ignore" });
			mkdirSync(repo);
			git("init", "-q");
			git("commit", "-q", "--allow-empty", "-m", "base");
			git("worktree", "add", "-q", "-b", "rama", join(SCRATCH, "rama"));
			const tree = await w.session("En un worktree", box, ["ok"], join(SCRATCH, "rama"));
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
			await has('[data-jaula-outside="1"]');
			await browser.settled("[data-jaula-confirm]");
			assert.equal(await browser.evaluate(FITS), true);
			const colour = (selector: string) =>
				browser.evaluate(`getComputedStyle(document.querySelector(${JSON.stringify(selector)})).backgroundColor`);
			const turnsOn = await colour("[data-jaula-confirm] [data-things-confirm-go]");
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
			// What it cuts is said before a person says yes, on the card too.
			assert.match(
				String(await browser.evaluate('document.querySelector("[data-jaula-ask]").innerText')),
				/dejó corriendo ahí se corta|left running in it ends/,
			);
			await shot("ask");
			// For the whole machine it asks again, and may be left.
			await browser.click('[data-jaula-lasts="machine"]');
			await has("[data-jaula-confirm-wide]");
			await browser.settled("[data-jaula-confirm-wide]");
			await browser.click("[data-jaula-confirm-wide] [data-things-confirm-cancel]");
			await gone("[data-jaula-confirm-wide]");
			await browser.settled('[data-jaula-lasts="session"]');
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
			assert.equal(await browser.evaluate(CLEAR), true);
			const inSheet = () =>
				browser.evaluate('document.querySelector("[data-jaula-add-sheet]").innerText').then(String);
			// The cages' own folder is refused in the reader's words.
			await browser.click("[data-jaula-add]");
			await has("[data-jaula-add-sheet]");
			await browser.type("[data-jaula-what]", join(HOME, ".local/share/pi/jaula"));
			await browser.enter();
			await eventually("it says why", async () => /guarda las jaulas|keeps the cages/.test(await inSheet()));
			await browser.evaluate("history.back()");
			await gone("[data-jaula-add-sheet]");
			await browser.settled("[data-jaula-add]");
			await browser.click("[data-jaula-add]");
			await has("[data-jaula-add-sheet]");
			// A refusal is in words, and goes with the sheet.
			await browser.type("[data-jaula-what]", "proyecto");
			await browser.enter();
			await eventually("it says why", async () => /ruta completa|full path\./.test(await inSheet()));
			assert.doesNotMatch(await inSheet(), /args|pattern/);
			await browser.type("[data-jaula-what]", "x");
			await eventually(
				"it was about something else",
				async () => !/ruta completa\.|is no full path/.test(await inSheet()),
			);
			await browser.evaluate("history.back()");
			await gone("[data-jaula-add-sheet]");
			assert.doesNotMatch(
				String(await browser.evaluate("document.body.innerText")),
				/ruta completa\.|is no full path/,
			);
			await has("[data-jaula-add]");
			await browser.settled("[data-jaula-add]");
			await browser.click("[data-jaula-add]");
			await has("[data-jaula-add-sheet]");
			await browser.type("[data-jaula-what]", "5432");
			await eventually("it says that is a port", async () => /5432 (es un puerto|is a port)/.test(await inSheet()));
			await browser.evaluate("history.back()");
			await gone("[data-jaula-add-sheet]");
			await browser.settled("[data-jaula-add]");
			await browser.click("[data-jaula-add]");
			await has("[data-jaula-add-sheet]");
			await browser.type("[data-jaula-what]", join(HOME, ".aws"));
			await browser.settled("[data-jaula-add-sheet]");
			await has("[data-jaula-add-sheet] [data-jaula-warning=askSecret]");
			await shot("add");
			await browser.click("[data-jaula-open]");
			await eventually("it is opened", async () => (await w.now(s)).grants.length === 2);
			await gone("[data-jaula-add-sheet]");
			await w.allow(s, long, "read", "machine");
			await open(jaula);
			await has("[data-jaula-take-back]");
			await browser.settled(`[data-jaula-machine="${box}"]`);
			// Made anew twice at once, while Pi was on its way in: that is no trouble.
			assert.deepEqual((await w.view()).troubled, []);
			assert.equal(await browser.evaluate(FITS), true);
			await shot("on");
			await browser.evaluate('document.querySelector("[data-jaula-hole=Ports]").scrollIntoView()');
			await browser.settled("[data-jaula-hole=Ports]");
			await shot("holes");
			assert.equal(await browser.evaluate(CLEAR), true);
			const cut = `[...document.querySelectorAll("[data-jaula-hole] *")].filter((each) => each.scrollWidth > each.clientWidth + 1 && getComputedStyle(each).overflow !== "visible").map((each) => each.textContent)`;
			assert.deepEqual(await browser.evaluate(cut), []);
			await browser.click("[data-jaula-take-back]");
			await has("[data-jaula-confirm-back]");
			await browser.settled("[data-jaula-confirm-back]");
			await shot("back");
			assert.notEqual(await colour("[data-jaula-confirm-back] [data-things-confirm-go]"), turnsOn);
			assert.equal((await w.now(s)).grants.length, 3);
			await browser.click("[data-jaula-confirm-back] [data-things-confirm-go]");
			await eventually("it is taken back", async () => (await w.now(s)).grants.length === 2);
			// Allowed when it isn't there any more: the card says that nothing was opened.
			const fleeting = join(HOME, "proyecto", "fugaz");
			mkdirSync(madeUp(fleeting));
			const late = await w.session("Tarde", box, [
				script(`return await tools.ask_to_open(${JSON.stringify({ what: fleeting, mode: "read", why: "x" })})`),
				"Te lo pedí.",
				"Sigo.",
			]);
			await w.turn(late);
			const lateAt = late as string as WorkspaceId;
			await open(targetPath([w.pi, lateAt], { kind: "workspace", workspace: lateAt }));
			await has('[data-jaula-lasts="session"]');
			await browser.settled('[data-jaula-lasts="session"]');
			rmSync(fleeting, { recursive: true });
			await browser.click('[data-jaula-lasts="session"]');
			await has("[data-jaula-failed]");
			await shot("late");
			await w.idle(late);
			await open(jaula);
			await has(`[data-jaula-machine="${box}"]`);
			// A long name is read whole, and leads to its session.
			const name = "Una sesión con un nombre muy largo, de esos que no entran en ninguna pantalla y se cortaban";
			const lost = await w.session(name, box, [bash("true"), "ok"], w.folder("perdida"));
			rmSync(madeUp(join(SCRATCH, "perdida")), { recursive: true });
			await w.turn(lost);
			await has(`[data-jaula-troubled="${lost}"]`);
			const row = `document.querySelector('[data-jaula-troubled="${lost}"]')`;
			assert.equal(await browser.evaluate(`(${row}.closest("a") ?? ${row}.querySelector("a")) !== null`), true);
			assert.equal(
				await browser.evaluate(
					`[...${row}.querySelectorAll("*")].every((each) => each.scrollWidth <= each.clientWidth + 1 || getComputedStyle(each).display === "inline")`,
				),
				true,
			);
			// Its folder is back, and the cage is made again from its page: it says how that went, both times.
			const page = async (session: typeof s) => {
				const place = session as string as WorkspaceId;
				await open(
					targetPath(
						[w.pi, place],
						{ kind: "thing", workspace: place, thing: await thingOf(Cage, place) },
						{ kind: "settings" },
					),
				);
				await has("[data-jaula-cage]");
			};
			const remake = async () => {
				await browser.evaluate('document.querySelector("[data-jaula-remake]").scrollIntoView({ block: "center" })');
				await browser.settled("[data-jaula-remake]");
				await browser.click("[data-jaula-remake]");
				await has("[data-jaula-confirm]");
				await browser.settled("[data-jaula-confirm]");
				await browser.click("[data-jaula-confirm] [data-things-confirm-go]");
			};
			await page(lost);
			await has("[data-jaula-trouble=folder]");
			await remake();
			await eventually("it says that it can't", async () =>
				/no está|isn't there/.test(await browser.text("[data-jaula-confirm]")),
			);
			await browser.click("[data-jaula-confirm] [data-things-confirm-cancel]");
			await gone("[data-jaula-confirm]");
			w.folder("perdida");
			await remake();
			await has("[data-jaula-again]");
			await browser.wait(
				'(() => { const { top, bottom } = document.querySelector("[data-jaula-again]").getBoundingClientRect(); return top >= 0 && bottom <= innerHeight; })()',
			);
			await gone("[data-jaula-trouble]");
			await shot("again");
			// One in a worktree: that it can't commit, and what to open to it.
			await w.turn(tree);
			await page(tree);
			await has("[data-jaula-no-commit]");
			assert.ok((await browser.text("[data-jaula-no-commit]")).includes(join(HOME, "tienda/.git")));
			assert.equal(await browser.evaluate(FITS), true);
			await shot("tree");
			// The card says for how long it was opened, whoever answered it.
			await open(targetPath([w.pi, at], { kind: "workspace", workspace: at }));
			await has("[data-jaula-ask]");
			await eventually("for how long", async () =>
				/Para esta sesión|For this session/.test(await browser.text("[data-jaula-ask]")),
			);
			await open(jaula);
			await has(`[data-jaula-machine="${box}"]`);
			// Let out, its chat says so and how to shut it in again; in a cage it says nothing.
			const chat = targetPath([w.pi, at], { kind: "workspace", workspace: at });
			await open(chat);
			await has("[data-jaula-ask]");
			await gone("[data-jaula-out]");
			await w.cage(s, (held, ctx) => held.free({}, ctx));
			await has("[data-jaula-out]");
			assert.match(await browser.text("[data-jaula-out]"), /Ajustes → Jaula|Settings → Jaula/);
			assert.equal(await browser.evaluate(FITS), true);
			await shot("out");
			await w.jaula((edit, ctx) => edit.shut({ session: s }, ctx));
			await gone("[data-jaula-out]");
			await open(jaula);
			await has(`[data-jaula-machine="${box}"]`);
			// An account taken away: what that cuts is said first, and only then it is done.
			await browser.evaluate(
				`document.querySelector('[data-jaula-accounts="${box}"]').scrollIntoView({ block: "center" })`,
			);
			await browser.settled(`[data-jaula-accounts="${box}"]`);
			await browser.click(`[data-jaula-accounts="${box}"]`);
			await has('[data-jaula-account="github"]');
			await browser.settled('[data-jaula-account="github"]');
			await browser.click('[data-jaula-account="github"]');
			await has("[data-jaula-confirm-accounts]");
			await browser.settled("[data-jaula-confirm-accounts]");
			assert.match(await browser.text("[data-jaula-confirm-accounts]"), /se corta|left running in them ends/);
			await shot("accounts");
			const github = async () =>
				(await w.view()).machines.find(({ machine }) => (machine as string) === box)?.accounts.github;
			assert.equal(await github(), true);
			await browser.click("[data-jaula-confirm-accounts] [data-things-confirm-go]");
			await gone("[data-jaula-confirm-accounts]");
			assert.equal(await github(), false);
			assert.ok(existsSync(join(SCRATCH, "Arreglar la tienda")));
		} catch (error) {
			await shot("failed");
			throw error;
		} finally {
			await browser.close?.();
			await w.close();
		}
	},
);
