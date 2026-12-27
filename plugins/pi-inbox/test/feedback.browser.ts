// Saying whether what was marked was right, in a real browser over the real Mail and WhatsApp, with invented people:
// npm run test:browser, with CHROMIUM_BIN; pictures go to PI_ROAM_SHOTS. LOOK=pi-glass-look for the other look.
import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import { join } from "node:path";
import { it } from "node:test";
import { fileURLToPath } from "node:url";
import { type Ctx, BACKGROUND_CONTEXT as context, LocaleChoice } from "@earendil-works/pi-roam/v1";
import { CodingApp } from "@earendil-works/pi-roam/v1/coding";
import { BROWSER_SKIP, DESKTOP, openPage, owner, PHONE, SHOTS } from "@earendil-works/pi-roam/v1/testing";
import { Sorting } from "../contract.ts";
import { Feedback } from "../feedback.contract.ts";
import { FeedbackStore } from "../feedback-store.ts";
import { deepseek, endpoint, MODEL } from "./deepseek.ts";

const PLUGINS = fileURLToPath(new URL("../../", import.meta.url));
const at = (name: string) => join(PLUGINS, name);
const { ANA, HISTORY, inside, message, outside } = await import(at("pi-whatsapp/test/world.ts"));
const post = await import(at("pi-mail/test/world.ts"));
const { threadId } = await import(at("pi-mail/route.ts"));
const { mail } = await import(at("pi-mail/test/imap-server.ts"));
const LOOK = process.env.LOOK ?? "pi-ram4-look";
const WIDE = { ...DESKTOP, width: 1280, height: 860 };
const q = (selector: string) => `document.querySelector(${JSON.stringify(selector)})`;
/** Of each text in sight inside `selector`: those under 4.5 to 1 (WCAG 2.2). Of a see-through ground, over what is under it. */
const faint = (selector: string) => `(() => {
	const paint = document.createElement("canvas").getContext("2d", { willReadFrequently: true });
	const over = (color, under) => {
		paint.fillStyle = \`rgb(\${under.join(" ")})\`;
		paint.fillRect(0, 0, 1, 1);
		paint.fillStyle = color;
		paint.fillRect(0, 0, 1, 1);
		return [...paint.getImageData(0, 0, 1, 1).data].slice(0, 3);
	};
	const light = (rgb) => {
		const [r, g, b] = rgb.map((each) => each / 255).map((each) => (each <= 0.04045 ? each / 12.92 : ((each + 0.055) / 1.055) ** 2.4));
		return 0.2126 * r + 0.7152 * g + 0.0722 * b;
	};
	const dark = matchMedia("(prefers-color-scheme: dark)").matches;
	const groundOf = (element) => {
		const grounds = [];
		for (let at = element; at !== null; at = at.parentElement) grounds.unshift(getComputedStyle(at).backgroundColor);
		return grounds.reduce((under, color) => over(color, under), dark ? [0, 0, 0] : [255, 255, 255]);
	};
	return [...document.querySelectorAll(${JSON.stringify(selector)})].flatMap((root) => [root, ...root.querySelectorAll("*")])
		.filter((each) => each.checkVisibility({ visibilityProperty: true }) && [...each.childNodes].some((node) => node.nodeType === 3 && node.data.trim() !== ""))
		.flatMap((each) => {
			const ground = groundOf(each);
			const [most, least] = [light(over(getComputedStyle(each).color, ground)), light(ground)].sort((a, b) => b - a);
			const has = (most + 0.05) / (least + 0.05);
			return has < 4.5 ? [each.textContent + " " + has.toFixed(2)] : [];
		});
})()`;
const fits = "document.documentElement.scrollWidth <= innerWidth";

async function start(language: "es" | "en", viewport: typeof DESKTOP, colorScheme: "dark" | "light" = "dark") {
	await mkdir(SHOTS, { recursive: true });
	const out = outside();
	const letters = await post.outside();
	const plugins = [at("pi-inbox"), at("pi-whatsapp"), at("pi-mail"), at(LOOK)];
	const page = await openPage({ plugins, as: owner, viewport, colorScheme }, context);
	const { browser, server } = page;
	await browser.call("Page.addScriptToEvaluateOnNewDocument", {
		source:
			"const e=console.error;console.error=(...a)=>e(...a.map((x)=>x?.failed?JSON.stringify(x.failed.map((f)=>({...f,why:String(f.error?.stack??f.error)}))):x?.error?String(x.error.stack??JSON.stringify(x.error)):typeof x==='object'?JSON.stringify(x):x))",
	});
	const client = await server.client(page.as, context);
	await client.root(async (ctx) => (await ctx.get(LocaleChoice, {})).choose(language, ctx), context);
	const w = await inside(server);
	await w.connect((connect: { link: (...all: object[]) => unknown }, ctx: object) => connect.link({}, ctx));
	await w.mine((line: { qr?: unknown }) => line.qr !== undefined, "the QR");
	await out.scan();
	await out.emit("messaging-history.set", HISTORY());
	await w.mine((line: { state: string }) => line.state === "on", "linked");
	const { icloud } = letters;
	const mine = "nadie.de.prueba@icloud.com";
	const put = (from: string, subject: string, text: string, hours: number, head = {}) =>
		icloud.arrive(mail(from, subject, text, { To: mine, ...head }, new Date(Date.now() - hours * 3_600_000)));
	put("Lucía Paz <lucia@cliente.example>", "Contrato 2027: falta tu visto", "¿Lo podés mirar antes del 14?", 0.5);
	put("Martín Suárez <martin@obra.example>", "Fecha de inicio", "Tengo el presupuesto aprobado, ¿cuándo arrancan?", 1);
	put("Sofía Vidal <sofia@estudio.example>", "Café la semana que viene", "¿Te queda bien el martes?", 2);
	put("Vera Gil <vera@consultorio.example>", "Turno del jueves", "¿Lo pasamos a la tarde?", 2.5);
	put("Bruno Sosa <bruno@taller.example>", "Clave del panel", "Te paso la nueva: pampero 22", 30);
	put("Tienda Ejemplo <novedades@tienda.example>", "Tu resumen de diciembre", "Gracias por comprar este año.", 3, {
		"List-Unsubscribe": "<https://tienda.example/baja>",
	});
	put("Hosting Ejemplo <avisos@hosting.example>", "El sitio está caído", "No responde desde las 9:40.", 4, {
		"Auto-Submitted": "auto-generated",
	});
	const m = await post.inside(server);
	await m.connect((connect: { password: (...all: object[]) => unknown }, ctx: object) =>
		connect.password(
			{
				...{ kind: "icloud", name: "Estudio", address: mine, password: post.APP_PASSWORD },
				...{ others: [], from: m.pi },
			},
			ctx,
		),
	);
	await m.mine(
		(all: readonly { state: string; filling: boolean; unread: number }[]) =>
			all.length === 1 && all.every(({ state, filling, unread }) => state === "on" && !filling && unread > 0),
		"the account",
	);
	const has = (selector: string) => browser.wait(`${q(selector)} !== null`);
	type Held = Awaited<ReturnType<typeof hold>>;
	const hold = (ctx: Ctx) => ctx.get(Feedback, {});
	const mineOf = <T>(fn: (held: Held, ctx: Ctx) => Promise<T>) =>
		client.root(async (ctx) => {
			const held = await hold(ctx as Ctx);
			try {
				return await fn(held, ctx as Ctx);
			} finally {
				held.release();
			}
		}, context);
	/** The conversations of the account, by their rows' ids. */
	type Listed = { account: string; thread: string; subject: string; at: number };
	const conversations: { id: string; subject: string; at: number }[] = await m.read(
		async (read: { rows: (...all: object[]) => Promise<{ rows: Listed[] }> }, ctx: object) =>
			(await read.rows({ account: "", view: "all", words: "", people: [], limit: 50 }, ctx)).rows.map(
				({ account, thread, subject, at }) => ({ id: threadId(account, thread), subject, at }),
			),
	);
	return {
		...{ out, letters, page, browser, server, has, mineOf, conversations, pi: m.pi },
		gone: (selector: string) => browser.wait(`${q(selector)} === null`),
		press: async (selector: string) => {
			await has(selector);
			await browser.evaluate(`${q(selector)}.click()`);
		},
		/** What is kept, by what was said of each. */
		kept: async () =>
			(await mineOf((held, ctx) => held.page({ wrong: false, skip: 0, limit: 500 }, ctx))).rows.map(
				({ marked, important, kept, text }) => [marked, important, kept, text] as const,
			),
		open: async () => {
			await page.open(`/at/w/${m.pi}?app=${CodingApp}`);
			await browser.wait(`${q("[data-inbox-open]")} !== null || ${q("[data-inbox-list]")} !== null`);
			await browser.evaluate(`${q("[data-inbox-open]")}?.click()`);
			await has("[data-inbox-list]");
			await has("[data-inbox-row^='Contrato'][data-waits]");
			await has("[data-inbox-row='Ana Ríos'][data-waits]");
		},
		/** `over`: something in the middle of what is seen. */
		shot: async (name: string, over = "[data-inbox-board]") => {
			await browser.settled(over);
			await browser.screenshot(join(SHOTS, `${name}.png`));
		},
		clear: async (selector: string) => assert.deepEqual(await browser.evaluate(faint(selector)), [], selector),
		during: async (fn: () => Promise<void>) => {
			try {
				await fn();
				// Of a plugin that isn't installed, Chord says once in the console that nobody serves it.
				const known = /"unbound_long","waitingFor":"registry ram4\./;
				assert.deepEqual(
					browser.errors.filter((each) => !known.test(each)),
					[],
				);
			} catch (error) {
				await browser.screenshot(join(SHOTS, "fallo.png")).catch(() => undefined);
				console.log(browser.errors);
				throw error;
			} finally {
				await page.close(context);
				await letters.close();
				out.end();
			}
		},
	};
}
type Started = Awaited<ReturnType<typeof start>>;
const doneOf = (row: string) => `li:has(> [data-inbox-row${row}]) > [data-inbox-act=done]`;
/** Some more answers, of what there is, for the screen to have something to say. */
async function before(p: Started): Promise<void> {
	const some = [
		["Contrato", "yes", true],
		["Turno", "yes", false],
		["El sitio", "no", true],
		["Clave", "yes", true],
	] as const;
	for (const [n, [subject, marked, important]] of some.entries()) {
		const { id, at } = p.conversations.find((each) => each.subject.startsWith(subject))!;
		await p.mineOf((held, ctx) =>
			held.answer(
				{
					// As if it were another one of theirs: each message has one.
					...{ source: "mail", conversation: id, came: at + n + 1, marked, important, raise: false },
					...{ rule: marked === "yes" ? "direct" : "none" },
					reason: marked === "yes" ? "Te escribió una persona" : "",
				},
				ctx,
			),
		);
	}
}

for (const language of ["es", "en"] as const)
	it(
		`asks once it is done, and what is answered can be seen, corrected and deleted (${language})`,
		{
			skip: BROWSER_SKIP,
		},
		async () => {
			const p = await start(language, WIDE);
			await p.during(async () => {
				await p.open();
				// Done with: it is asked in the same notice. No answer, and nothing is kept.
				await p.press(doneOf("^='Fecha de inicio'"));
				await p.has("[data-inbox-note=done] [data-inbox-asked]");
				await p.gone("[data-inbox-row^='Fecha'][data-waits]");
				await p.has("[data-inbox-note=done] [data-inbox-undo]");
				await p.clear("[data-inbox-note]");
				await p.shot(`${language}-pregunta`);
				await p.gone("[data-inbox-note]");
				assert.deepEqual(await p.kept(), []);

				// Answered with one press; taken back, neither is so.
				await p.press(doneOf("^='Contrato'"));
				await p.press("[data-inbox-answer=no]");
				await p.has("[data-inbox-note=answered]");
				await p.gone("[data-inbox-asked]");
				assert.deepEqual(await p.kept(), [["yes", false, "text", "¿Lo podés mirar antes del #?"]]);
				await p.press("[data-inbox-undo]");
				await p.has("[data-inbox-row^='Contrato'][data-waits]");
				assert.deepEqual(await p.kept(), []);

				// Of WhatsApp too.
				await p.press(doneOf("='Ana Ríos'"));
				await p.press("[data-inbox-answer=yes]");
				await p.has("[data-inbox-note=answered]");
				assert.deepEqual(
					(await p.kept()).map(([marked, important, kept]) => [marked, important, kept]),
					[["yes", true, "text"]],
				);

				// Never of a sender: what was answered stays, and its words go.
				await p.press(doneOf("^='Café'"));
				await p.press("[data-inbox-answer=no]");
				await p.has("[data-inbox-note=answered]");
				assert.equal((await p.kept())[0]![3], "¿Te queda bien el martes?");
				await p.press("[data-inbox-tell=quiet]");
				for (let tries = 0; (await p.kept())[0]![2] !== "out" && tries < 50; tries += 1)
					await new Promise((resolve) => setTimeout(resolve, 100));
				assert.deepEqual((await p.kept())[0], ["yes", false, "out", ""]);

				// The other mistake: in the row, and in the message.
				assert.equal(
					await p.browser.evaluate(`${q("li:has(> [data-inbox-row^='Contrato']) [data-inbox-act=important]")}`),
					null,
				);
				const site = "[data-inbox-row^='El sitio']";
				await p.browser.evaluate(`${q(site)}.dispatchEvent(new PointerEvent("pointerover", { bubbles: true }))`);
				await p.press(`li:has(> ${site}) [data-inbox-act=important]`);
				await p.has("[data-inbox-note=important]");
				assert.deepEqual((await p.kept())[0]!.slice(0, 3), ["no", true, "text"]);
				await p.gone(`li:has(> ${site}) [data-inbox-act=important]`);
				await p.press("[data-inbox-row^='Tu resumen']");
				await p.has("[data-inbox-missed]");
				await p.clear("[data-inbox-missed]");
				await p.shot(`${language}-mensaje`);
				await p.press("[data-inbox-missed]");
				await p.gone("[data-inbox-missed]");
				assert.equal((await p.kept()).length, 4);
				// What was marked, once it was opened, isn't one that was missed.
				await p.press("[data-inbox-row^='Contrato']");
				await p.has("[data-mail-thread^=Contrato]");
				await p.gone("[data-inbox-row^='Contrato'][data-waits]");
				assert.equal(await p.browser.evaluate(q("[data-inbox-missed]")), null);
				await p.press("[data-inbox-back]");
				await p.gone("[data-inbox-conversation]");

				// All at once isn't asked one by one.
				await p.out.emit("messages.upsert", {
					type: "notify",
					messages: [message(ANA, "¿Y el lunes?", { id: "Z9" })],
				});
				await p.has("[data-inbox-row='Ana Ríos'][data-waits]");
				await p.press("[data-inbox-all-ask]");
				await p.press("[data-inbox-all-yes]");
				await p.has("[data-inbox-note=done]");
				await new Promise((resolve) => setTimeout(resolve, 600));
				assert.equal(await p.browser.evaluate(q("[data-inbox-asked]")), null);
				assert.equal((await p.kept()).length, 4);

				// The screen: what there is, corrected, deleted, and as a file.
				await before(p);
				await p.press("[data-inbox-settings-open]");
				await p.has("[data-inbox-settings='8']");
				await p.browser.wait(`document.querySelectorAll("[data-inbox-kept]").length === 8`);
				await p.browser.wait(`${q("[data-inbox-count=missed]")}.innerText.includes("3")`);
				await p.clear("[data-inbox-settings]");
				assert.equal(await p.browser.evaluate(fits), true);
				await p.shot(`${language}-ajustes`);
				await p.press("[data-inbox-answers=wrong]");
				await p.browser.wait(`document.querySelectorAll("[data-inbox-kept]").length === 5`);
				await p.press("[data-inbox-kept] [data-inbox-correct=no]");
				await p.browser.wait(`document.querySelectorAll("[data-inbox-kept]").length === 4`);
				await p.press("[data-inbox-answers=all]");
				await p.browser.wait(`document.querySelectorAll("[data-inbox-kept]").length === 8`);
				await p.browser.evaluate(`(() => {
				globalThis.saved = [];
				const make = URL.createObjectURL;
				URL.createObjectURL = (blob) => (blob.text().then((text) => saved.push(text)), make.call(URL, blob));
				HTMLAnchorElement.prototype.click = function () { saved.push(this.download); };
			})()`);
				// Its own buttons aren't links: only the file's was changed.
				await p.browser.evaluate(`${q("[data-inbox-export]")}.click()`);
				await p.browser.wait("saved.length === 2");
				const saved = (await p.browser.evaluate("saved")) as string[];
				assert.match(saved.find((each) => each.startsWith("inbox-"))!, /^inbox-\d{4}-\d\d-\d\d\.jsonl$/);
				const lines = saved
					.find((each) => each.startsWith("{"))!
					.trimEnd()
					.split("\n");
				assert.equal(lines.length, 8);
				assert.ok(lines.every((each) => JSON.parse(each).format === "ram4.inbox.feedback/1"));
				assert.doesNotMatch(lines.join(), /pampero|9:40|lucia@/);
				await p.press("[data-inbox-kept] [data-inbox-forget]");
				await p.has("[data-inbox-settings='7']");

				// Not to be asked any more.
				await p.press("[data-inbox-ask]");
				for (let tries = 0; (await p.mineOf(async (held) => held.feedback.value.ask)) && tries < 50; tries += 1)
					await new Promise((resolve) => setTimeout(resolve, 100));
				await p.press("[data-inbox-forget-all]");
				await p.press("[data-inbox-forget-all-yes]");
				await p.has("[data-inbox-no-answers]");
				await p.press("[data-inbox-settings-back]");
				await p.out.emit("messages.upsert", {
					type: "notify",
					messages: [message(ANA, "¿Podés mañana?", { id: "Z8" })],
				});
				await p.press(doneOf("='Ana Ríos'"));
				await p.has("[data-inbox-note=done]");
				await new Promise((resolve) => setTimeout(resolve, 600));
				assert.equal(await p.browser.evaluate(q("[data-inbox-asked]")), null);
				assert.deepEqual(await p.kept(), []);
			});
		},
	);

for (const scheme of ["dark", "light"] as const)
	it(`on a phone, ${scheme}`, { skip: BROWSER_SKIP }, async () => {
		const p = await start("es", PHONE, scheme);
		await p.during(async () => {
			await p.open();
			await p.press(doneOf("^='Contrato'"));
			await p.has("[data-inbox-asked]");
			assert.equal(await p.browser.evaluate(fits), true);
			await p.gone("[data-inbox-row^='Contrato'][data-waits]");
			await p.clear("[data-inbox-note]");
			// A finger's worth of room, each.
			const small = `[...document.querySelectorAll("[data-inbox-answer]")].filter((each) => each.getBoundingClientRect().height < 24 || each.getBoundingClientRect().width < 44).length`;
			assert.equal(await p.browser.evaluate(small), 0);
			await p.shot(`celular-${scheme}-pregunta`);
			await p.press("[data-inbox-answer=yes]");
			await p.has("[data-inbox-note=answered]");
			// Held down, its choices say it in words.
			await p.browser.evaluate(
				`${q("[data-inbox-row^='El sitio']")}.dispatchEvent(new MouseEvent("contextmenu", { bubbles: true, cancelable: true }))`,
			);
			await p.has("[data-inbox-choice=important]");
			await p.shot(`celular-${scheme}-gesto`);
			await p.press("[data-inbox-choice=important]");
			await p.browser.wait(`${q("[data-inbox-note=important]")} !== null && ${q("[data-inbox-choices]")} === null`);
			await before(p);
			await p.press("[data-inbox-settings-open]");
			await p.has("[data-inbox-settings='6']");
			await p.browser.wait(`document.querySelectorAll("[data-inbox-kept]").length === 6`);
			assert.equal(await p.browser.evaluate(fits), true);
			await p.clear("[data-inbox-settings]");
			await p.shot(`celular-${scheme}-ajustes`, "[data-inbox-count=missed]");
			await p.browser.evaluate(`${q("[data-inbox-kept]")}.scrollIntoView({ block: "start" })`);
			await p.shot(`celular-${scheme}-respuestas`, "[data-inbox-kept]");
		});
	});

for (const [language, viewport, scheme] of [
	["es", WIDE, "dark"],
	["en", PHONE, "light"],
] as const)
	it(
		`as examples only once they saw which would go, and off with one press (${language})`,
		{
			skip: BROWSER_SKIP,
		},
		async () => {
			const ai = await deepseek(() => "news");
			const p = await start(language, viewport, scheme);
			await p.during(async () => {
				await p.open();
				await before(p);
				const name = `ejemplos-${language}`;
				const open = async () => {
					await p.open();
					await p.press("[data-inbox-settings-open]");
					await p.has("[data-inbox-examples=off]");
				};
				await open();
				// With nobody to send them to, there is nothing to agree to.
				await p.has("[data-inbox-examples-no-ai]");
				await p.press("[data-inbox-examples-see]");
				await p.has("[data-inbox-pool='3']");
				assert.equal(await p.browser.evaluate(q("[data-inbox-examples-yes]")), null);
				const provider = await endpoint(p.server, p.pi, p.page.as, ai.host);
				const to = { provider, model: MODEL, host: ai.host, zone: "UTC" };
				const as = <T>(fn: (ctx: Ctx) => Promise<T>) =>
					p.server.client(p.page.as, context).then((client) => client.root((ctx) => fn(ctx as Ctx), context));
				await as(async (ctx) => {
					const held = await ctx.get(Sorting, {});
					await held.turn({ to }, ctx);
					held.release();
				});
				await open();
				await p.has(`[data-inbox-examples-to='${ai.host}']`);
				assert.equal(await p.browser.evaluate(q("[data-inbox-examples-yes]")), null, "not before they see them");
				await p.press("[data-inbox-examples-see]");
				await p.has("[data-inbox-examples-yes]");
				assert.equal(await p.browser.evaluate(fits), true);
				await p.clear("[data-inbox-examples]");
				await p.browser.evaluate(`${q("[data-inbox-examples]")}.scrollIntoView({ block: "start" })`);
				await p.shot(`${name}-ver`, "[data-inbox-examples-see]");
				await p.press("[data-inbox-examples-yes]");
				await p.has("[data-inbox-examples=on]");
				// Few: it says so, and draws no number.
				await p.press("[data-inbox-measure]");
				await p.has("[data-inbox-measure-short=few]");
				assert.equal(await p.browser.evaluate(q("[data-inbox-measured]")), null);
				await p.press("[data-inbox-examples-off]");
				await p.has("[data-inbox-examples=off]");
				const arm = { right: 21, lost: 6, extra: 3, none: 0 };
				const result = {
					at: Date.now(),
					model: MODEL,
					count: 30,
					without: arm,
					with: { ...arm, right: 27, lost: 2, extra: 1 },
				};
				await p.server.host.root(async (ctx) => {
					const agreed = {
						on: true,
						provider,
						host: ai.host,
						result: JSON.stringify({ ...result, verdict: "better" }),
					};
					await (await ctx.get(FeedbackStore, {})).agree({ person: p.page.as.person, agreed }, ctx);
				}, context);
				await p.open();
				await p.press("[data-inbox-settings-open]");
				await p.has("[data-inbox-measured=better]");
				assert.equal(await p.browser.evaluate(fits), true);
				await p.clear("[data-inbox-examples]");
				await p.browser.evaluate(`${q("[data-inbox-examples]")}.scrollIntoView({ block: "start" })`);
				await p.shot(`${name}-medido`, "[data-inbox-examples-see]");
				await p.press("[data-inbox-examples-off]");
				await p.has("[data-inbox-examples=off]");
			});
			ai.close();
		},
	);
