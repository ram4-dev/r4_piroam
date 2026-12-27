// Talking with an agent about what one is looking at in the Inbox, in a real browser: `browser-world.ts` says what it stands on. The agent
// is Pi's own, with a model's machine here in its place.
import assert from "node:assert/strict";
import { join } from "node:path";
import { it } from "node:test";
import { idOf, ThingsList, until, Workspace, type WorkspaceId, withTicks } from "@earendil-works/pi-roam/v1";
import { SessionDefaultsKind, SessionWorkspace } from "@earendil-works/pi-roam/v1/sessions";
import { BROWSER_SKIP, PHONE, SHOTS, within } from "@earendil-works/pi-roam/v1/testing";
import { setWorld } from "../world.ts";
import { ALL, ANA, during, fits, message, PLUGINS, q, type Started, start, WIDE } from "./browser-world.ts";
import { deepseek, endpoint, MODEL } from "./deepseek.ts";

const SAYS = "Te lo dejé en la caja: decile que lo mirás hoy.";
const DRAFT = (text: string) =>
	`await tools.ram4__inbox__reading__draft({ text: ${JSON.stringify(text)} }); return "ok";`;
/** Every session there is made with a model that says `SAYS`, after as long as its `state.late`. */
async function answering(p: Started, says: () => string = () => SAYS) {
	const ai = await deepseek(says, String);
	const refuse = { why: "" };
	setWorld({ every: 300, settle: 0, refuse: () => refuse.why, heard: (error) => console.log("HEARD", error) });
	const provider = await endpoint(p.server, p.pi, p.page.as, ai.host);
	await p.asServer(async (ctx) => {
		const { list } = await ctx.get(ThingsList, { workspace: p.pi, kind: SessionDefaultsKind.name, from: "" });
		const { rows } = await until(list, ({ rows }) => rows.length > 0, within("the defaults", ctx));
		const at = { workspace: p.pi, thing: idOf(SessionDefaultsKind, rows[0]!)! };
		const model = { provider, model: MODEL, thinking: "off" } as never;
		await withTicks(await ctx.get(SessionDefaultsKind.contract, at), "edit")!.setFields({ model }, ctx);
	});
	return Object.assign(ai, { refuse });
}
const sessions = (p: Started) =>
	p.asServer(async (ctx) => {
		const { children } = await ctx.get(Workspace, { workspace: p.pi as WorkspaceId });
		const { rows } = await until(children, () => true, ctx);
		return rows.filter(({ kind }) => kind === SessionWorkspace.name).map(({ name }) => name);
	});
const MAIL_ROW = "[data-inbox-row='Contrato: falta tu visto']";
const key = (p: Started, on: string, name: string, more = "") =>
	p.browser.evaluate(
		`${on}.dispatchEvent(new KeyboardEvent("keydown", { key: "${name}", bubbles: true, cancelable: true, ${more} }))`,
	);
const menu = (p: Started, row: string) =>
	p.browser.evaluate(`${q(row)}.dispatchEvent(new MouseEvent("contextmenu", { bubbles: true, cancelable: true }))`);
/** Each text in `within` under 4.5 to 1 with what is behind it (WCAG 2.2), and each thing to press under 24 px. */
const FAINT = (within: string) => `(() => {
	const paint = new OffscreenCanvas(1, 1).getContext("2d", { willReadFrequently: true });
	const over = (color, under) => {
		paint.fillStyle = \`rgb(\${under.join(" ")})\`; paint.fillRect(0, 0, 1, 1);
		paint.fillStyle = color; paint.fillRect(0, 0, 1, 1);
		return [...paint.getImageData(0, 0, 1, 1).data].slice(0, 3);
	};
	const light = (rgb) => { const [r, g, b] = rgb.map((v) => v / 255).map((v) => v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
	const contrast = (a, b) => { const [x, y] = [light(a), light(b)].sort((m, n) => n - m); return (x + 0.05) / (y + 0.05); };
	const ground = (element) => { const all = []; for (let at = element; at !== null; at = at.parentElement) all.unshift(getComputedStyle(at).backgroundColor); return all.reduce((under, color) => over(color, under), matchMedia("(prefers-color-scheme: dark)").matches ? [20, 20, 25] : [255, 255, 255]); };
	const root = document.querySelector(${JSON.stringify(within)});
	// The hours in Pi's own transcript are as Pi's sessions have them, in each look.
	// Pi's own buttons, as a look paints them: that look answers for them.
	const painted = (e) => { const b = e.closest("button"); return b !== null && getComputedStyle(b).backgroundImage !== "none"; };
	const texts = [...root.querySelectorAll("*")].filter((e) => e.checkVisibility() && !e.closest(":disabled") && !e.closest("[data-inbox-chat-said] time") && !painted(e) && [...e.childNodes].some((n) => n.nodeType === 3 && n.data.trim() !== ""));
	const faint = texts.flatMap((e) => { const c = contrast(over(getComputedStyle(e).color, ground(e)), ground(e)); return c < 4.5 ? [e.textContent.slice(0, 40) + " " + c.toFixed(2)] : []; });
	const small = [...root.querySelectorAll("button, a, textarea:not([aria-hidden])")].filter((e) => !e.closest("[data-inbox-chat-said]") && e.checkVisibility() && e.getBoundingClientRect().height < (e.tagName === "A" ? 16 : 24)).map((e) => "small " + e.outerHTML.slice(0, 200));
	return [...faint, ...small];
})()`;
/** What never ends, as a sign that somebody works, isn't waited for. */
const still = (p: Started, within: string) =>
	p.browser.wait(
		`${q(within)} !== null && !${q(within)}.getAnimations({ subtree: true }).some((each) => each.effect?.getComputedTiming().endTime !== Infinity && each.playState === "running")`,
	);
const readable = async (p: Started, within: string) => {
	await still(p, within);
	assert.deepEqual(await p.browser.evaluate(FAINT(within)), []);
	assert.ok(await p.browser.evaluate(fits), "it fits");
};
const shot = async (p: Started, name: string, within: string) => {
	await p.browser.evaluate("document.activeElement?.blur()");
	await still(p, within);
	await p.browser.screenshot(join(SHOTS, `${name}.png`));
};
const CHAT = "[data-inbox-chat]";

const BOX = `${CHAT} [contenteditable]`;
/** Written with the keyboard's own events, in the box that has the focus. */
const type = async (p: Started, text: string) => {
	await p.browser.call("Input.insertText", { text });
};
const enter = async (p: Started) => {
	for (const type of ["keyDown", "keyUp"])
		await p.browser.call("Input.dispatchKeyEvent", {
			...{ type, key: "Enter", code: "Enter", windowsVirtualKeyCode: 13 },
			...(type === "keyDown" ? { text: "\r" } : {}),
		});
};
const leave = async (p: Started) => {
	for (const type of ["keyDown", "keyUp"])
		await p.browser.call("Input.dispatchKeyEvent", {
			type,
			key: "Escape",
			code: "Escape",
			windowsVirtualKeyCode: 27,
		});
};
/** Where one writes is that box. */
const inBox = (p: Started) =>
	p.browser.wait(
		`document.activeElement?.closest(${JSON.stringify(CHAT)}) !== null && document.activeElement.isContentEditable`,
	);
const sentBy = (box: { boxes: { use: string; mails?: unknown[] }[] }) =>
	box.boxes.find(({ use }) => use === "\\Sent")?.mails?.length ?? 0;

it(
	"a mail is talked about right over it: asked, answered, asked more, and its draft waits in the box for the person",
	{ skip: BROWSER_SKIP },
	async () => {
		const p = await start(ALL);
		const ai = await answering(p);
		try {
			await during(p, async () => {
				await p.link();
				await p.accounts();
				await p.open();
				await p.waits(2);
				await p.press(MAIL_ROW);
				await p.has(`${CHAT}[data-inbox-chat=new]`);
				await p.has(BOX);
				await p.browser.wait(`${q("[data-inbox-gives]")}.innerText.includes("1 mensaje")`);
				await readable(p, CHAT);
				await shot(p, "chat-1-plegado", CHAT);
				// All of it is in sight, and may be made less, before it goes.
				await p.press("[data-inbox-gives]");
				await p.browser.wait(`${q("[data-inbox-given]")}?.innerText.includes("pudiste")`);
				await p.has("[data-inbox-reads]");
				await readable(p, CHAT);
				await p.press("[data-inbox-gives]");
				const before = await sessions(p);
				ai.state.late = 1_500;
				ai.state.scripts.push(DRAFT("Hola Lucía:\n\nLo miro hoy y te digo."));
				// Pressed twice, it is one.
				await p.browser.evaluate(`{ const b = ${q("[data-inbox-idea=reply]")}; b.click(); b.click(); }`);
				await p.has(`${CHAT}[data-inbox-chat=open] [data-inbox-chat-said]`);
				await p.browser.wait(`${q(MAIL_ROW)}.innerText.includes("Lo tiene una sesión nueva")`);
				await p.waits(1);
				// Left in the box where one answers; the chat makes room for it.
				await p.has("[data-inbox-chat-drafted]");
				await p.has(`${CHAT}[data-inbox-chat=small]`);
				await p.browser.wait(
					`[...document.querySelectorAll("[data-inbox-conversation=mail] [contenteditable]")].some((each) => each.closest("[data-inbox-chat]") === null && each.innerText.includes("Lo miro hoy"))`,
				);
				assert.equal(sentBy(p.letters.icloud), 0, "nothing went");
				await p.has("[data-inbox-errand-state=answered]");
				await readable(p, CHAT);
				await shot(p, "chat-2-borrador", CHAT);
				const now = await sessions(p);
				assert.deepEqual(
					now.filter((name) => !before.includes(name)),
					["Lucía Paz: Contrato: falta tu visto"],
				);
				await p.press("[data-inbox-chat-open]");
				await p.browser.wait(`${q("[data-inbox-chat-said]")}.innerText.includes("Te lo dejé en la caja")`);
				await p.has("[data-inbox-chat-cut]");
				await p.has("[data-inbox-chat-work]");
				// And one goes on right there.
				await p.has(`[data-inbox-chat-said] [contenteditable]`);
				await p.browser.evaluate(`${q("[data-inbox-chat-said] [contenteditable]")}.focus()`);
				ai.state.late = 0;
				const asked = ai.got.length;
				await type(p, "¿Qué fecha tiene?");
				await enter(p);
				for (let n = 0; n < 100 && ai.got.length === asked; n += 1) await new Promise((r) => setTimeout(r, 100));
				assert.match(ai.got.at(-1)!.raw, /¿Qué fecha tiene\?/);
				assert.equal(sentBy(p.letters.icloud), 0, "what is said to an agent goes to nobody else");
				await readable(p, "[role=dialog]");
				await shot(p, "chat-3-hablando", "[role=dialog]");
				// Escape makes it small, and all of it is there again; also after leaving and coming back.
				await p.browser.evaluate(`${q("[data-inbox-chat-said] [contenteditable]")}.focus()`);
				await leave(p);
				await p.has(`${CHAT}[data-inbox-chat=small]`);
				await p.open();
				await p.press(MAIL_ROW);
				await p.press("[data-inbox-chat-open]");
				await p.browser.wait(`${q("[data-inbox-chat-said]")}?.innerText.includes("¿Qué fecha tiene?")`);
				// Let work on the machine only after it is said what that is; and its reading is stopped with one press.
				await p.press("[data-inbox-chat-work]");
				await p.browser.wait(`${q("[data-inbox-chat-letting]")}.innerText.includes("de afuera")`);
				await readable(p, "[role=dialog]");
				await p.press("[data-inbox-chat-work-yes]");
				await p.gone("[data-inbox-chat-letting]");
				await p.gone("[data-inbox-chat-work]");
				await p.press("[data-inbox-chat-cut]");
				await p.gone("[data-inbox-chat-cut]");
			});
		} finally {
			ai.close();
		}
	},
);

it(
	"a chat, by keyboard and in a phone: its two boxes are never one, a code is warned of, and what fails loses nothing",
	{ skip: BROWSER_SKIP },
	async () => {
		const p = await start(ALL);
		const ai = await answering(p, () => "Dale.");
		try {
			await during(p, async () => {
				await p.link();
				await p.out.arrive(message(ANA, "te paso el código del portón: 4821", { id: "COD", ago: -2 }));
				await p.open();
				const row = "[data-inbox-row='Ana Ríos']";
				await p.browser.wait(`${q(row)}?.innerText.includes("portón")`);
				const out = p.out.sent.length;
				// `a`, at a row: it opens with the agent's box ready.
				await p.browser.evaluate(`${q(row)}.focus()`);
				await key(p, "document.activeElement", "a");
				await inBox(p);
				await p.has("[data-inbox-secret]");
				// The person's own box is another, with another name, and hasn't the focus.
				const theirs = "[data-inbox-conversation=whatsapp] textarea";
				await p.has(theirs);
				assert.equal(
					await p.browser.evaluate(
						`${q(theirs)}.closest(${JSON.stringify(CHAT)}) === null && document.activeElement !== ${q(theirs)}`,
					),
					true,
				);
				await p.browser.wait(`${q("[data-inbox-chat-to]")}.innerText.includes("Al agente")`);
				ai.refuse.why = "están llenas";
				await type(p, "Decime qué hago");
				await enter(p);
				await p.browser.wait(`${q(CHAT)}.innerText.includes("están llenas")`);
				await p.browser.wait(`${q(BOX)}.innerText.includes("Decime qué hago")`);
				ai.refuse.why = "";
				await p.browser.size(PHONE);
				await readable(p, CHAT);
				ai.state.scripts.push(DRAFT("Dale, el lunes."));
				// With a finger, Enter is another line: its button sends.
				await p.browser.wait(`${q(BOX)}.innerText.includes("Decime qué hago")`);
				await p.press(`${CHAT} button[type=submit]`);
				await p.browser.wait(`${q(theirs)}?.value === "Dale, el lunes."`);
				await p.press("[data-inbox-chat-open]");
				await p.browser.wait(`${q("[data-inbox-chat-said]")}?.innerText.includes("Dale.")`);
				await readable(p, "[role=dialog]");
				// What it is about is in sight over it.
				assert.ok(
					(await p.browser.evaluate<number>(`${q("[role=dialog]")}.getBoundingClientRect().top / innerHeight`)) >
						0.3,
				);
				await shot(p, "chat-4-celular", "[role=dialog]");
				assert.equal(p.out.sent.length, out, "nothing went by WhatsApp");
				await p.press("[data-inbox-chat-small]");
				// Done with, it reads no more and is told no more; the talk is there all the same.
				await p.press("[data-inbox-back]");
				await p.browser.wait(`${q(row)}?.innerText.includes("te contestó")`);
				await p.press(`li:has(> ${row}) [data-inbox-act=done]`);
				await p.browser.wait(`!(${q(row)}?.innerText ?? "").includes("te contestó")`);
				await menu(p, row);
				await p.press("[data-inbox-choice=ask]");
				await p.press("[data-inbox-chat-open]");
				await p.gone("[data-inbox-chat-cut]");
				// Another one, looked for by name.
				await p.press("[data-inbox-chat-again]");
				await p.press("[data-inbox-who]");
				await p.fill("[data-inbox-who-find]", "web");
				await p.press("[data-inbox-who-one='Collie Web']");
				await p.has("[data-inbox-chat-able]");
				await readable(p, CHAT);
				await p.press("[data-inbox-idea=sum]");
				await p.has("[data-inbox-chat-cut]");
				await p.press("[data-inbox-chat-small]");
				// Archived from its row, it is read no more, though it is taken back.
				await p.press("[data-inbox-back]");
				await p.browser.wait(`${q(row)}?.innerText.includes("Collie Web")`);
				await menu(p, row);
				await p.press("[data-inbox-choice=archive]");
				await p.press("[data-inbox-undo]");
				await p.press(row);
				await p.press("[data-inbox-chat-open]");
				await p.has("[data-inbox-chat-said]");
				await p.gone("[data-inbox-chat-cut]");
				await p.press("[data-inbox-chat-small]");
				// Opened to be read, it is a line until it is pressed; and it is for a new session, whoever had the last one.
				await p.press("[data-inbox-back]");
				await p.press("[data-inbox-row='Asado del sábado']");
				await p.has("[data-inbox-chat-write]");
				await p.has("[data-inbox-who=new]");
				await readable(p, CHAT);
				assert.ok((await p.browser.evaluate<number>(`${q(CHAT)}.getBoundingClientRect().height`)) < 190);
				assert.ok(await p.browser.evaluate(`${q(CHAT)}.getBoundingClientRect().bottom <= innerHeight`));
				await p.gone("[data-inbox-note]");
				await shot(p, "chat-6-celular-plegado", CHAT);
				await p.press("[data-inbox-chat-write]");
				await inBox(p);
			});
		} finally {
			ai.close();
		}
	},
);

for (const [look, language, extra] of [
	["glass", "en", ["pi-glass-look"]],
	["ram4", "en", ["pi-ram4-look"]],
	["pi", "es", []],
] as const)
	it(
		`a session that failed is asked about, and one that fails comes back, in ${look} (${language})`,
		{ skip: BROWSER_SKIP },
		async () => {
			const p = await start(
				["pi-inbox", "pi-whatsapp", "pi-mail", ...extra].map((name) => join(PLUGINS, name)),
				language,
			);
			const ai = await answering(p);
			try {
				await during(p, async () => {
					ai.state.status = 402;
					await p.home();
					const made = await p.asServer(async (ctx) => {
						const { makeWorkspace, Things } = await import("@earendil-works/pi-roam/v1/server");
						const { SessionControl } = await import("@earendil-works/pi-roam/v1/sessions");
						const by = { kind: "person", person: p.page.as.person } as const;
						const things = await ctx.get(Things, {});
						const one = { workspace: p.pi, name: "Deploy", input: {}, by } as never;
						const { workspace } = await makeWorkspace(things, SessionWorkspace, one, ctx);
						const author = { kind: "plugin", plugin: "ram4.test", name: "Test" } as never;
						await (await ctx.get(SessionControl, { session: workspace as never })).send(
							{ text: "Go", author, requestId: "1" },
							ctx,
						);
						return workspace;
					});
					assert.ok(made);
					await p.open();
					const row = `[data-inbox-row='${language === "es" ? "Falló" : "It failed"}']`;
					await p.has(`${row}[data-waits]`);
					ai.state.status = 200;
					await p.press(row);
					await p.has("[data-inbox-told] [data-inbox-there]");
					for (const scheme of ["dark", "light"] as const) {
						await p.browser.call("Emulation.setEmulatedMedia", {
							features: [{ name: "prefers-color-scheme", value: scheme }],
						});
						// Made narrow and wide again, it is closed.
						await p.has("[data-inbox-gives]");
						await p.browser.evaluate(`${q("[data-inbox-given]")} ?? ${q("[data-inbox-gives]")}.click()`);
						await p.browser.wait(
							`${q("[data-inbox-given]")}?.innerText.includes("Deploy") && ${q("[data-inbox-given]")}.innerText.includes("/w/")`,
						);
						await readable(p, CHAT);
						await p.browser.size(PHONE);
						await readable(p, CHAT);
						await p.browser.size(WIDE);
						await p.has("[data-inbox-board=desktop]");
					}
					await p.press("[data-inbox-idea=why]");
					await p.browser.wait(`${q("[data-inbox-chat-said]")}?.innerText.includes("Te lo dejé")`);
					for (const scheme of ["dark", "light"] as const) {
						await p.browser.call("Emulation.setEmulatedMedia", {
							features: [{ name: "prefers-color-scheme", value: scheme }],
						});
						await readable(p, "[role=dialog]");
					}
					await shot(p, `chat-5-${look}`, "[role=dialog]");
					// Told more, and this time it fails.
					ai.state.status = 402;
					await p.browser.evaluate(`${q("[data-inbox-chat-said] [contenteditable]")}.focus()`);
					await type(p, "¿Y ahora?");
					await enter(p);
					await p.has("[data-inbox-errand-state=failed]");
				});
			} finally {
				ai.close();
			}
		},
	);
