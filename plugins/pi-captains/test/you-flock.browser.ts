// What the owner's chat says of a session is what the Flock tab says of it, whatever it is doing: the same sheep, the
// same words. SHEEP_LOOK names the folders of the looks to wear, by ":". Run: npm run test:browser (needs a Chromium).
import assert from "node:assert/strict";
import { it } from "node:test";
import { BACKGROUND_CONTEXT as context, Request, RequestInbox, withTicks } from "@earendil-works/pi-roam/v1";
import { BROWSER_SKIP, DESKTOP } from "@earendil-works/pi-roam/v1/testing";
import { You } from "../you-contract.ts";
import { APP, BESIDE, FLOCK, flockGithub, startFlock } from "./flock.ts";
import { captainPage } from "./issue-page.ts";

type Said = { name: string; sheep: string; says: string };
const ROWS = '[...document.querySelectorAll("[data-captain-logbook] [data-captain-sheep]")]';
const WORKS = '[...document.querySelectorAll("[data-you-work]")]';
/** So many works show at once. */
const AT_ONCE = 4;

it("says of each session what the flock's tab says", { skip: BROWSER_SKIP }, async () => {
	const github = flockGithub();
	const page = await captainPage(DESKTOP, ["ok"], { repos: [APP] }, BESIDE);
	const { browser, server, captain, logbook: thing } = page;
	try {
		await startFlock(page);
		await page.show();
		await browser.click("[data-captain-tab=crew]");
		const right = JSON.stringify(FLOCK.map(({ name, sheep }) => [name, sheep]));
		await browser.wait(
			`${right}.every(([name, sheep]) => ${ROWS}.some((row) => row.querySelector("a").innerText === name && row.dataset.captainSheep === sheep))`,
		);
		const flock = await browser.evaluate<Said[]>(`${ROWS}.map((row) => {
			const link = row.querySelector("a");
			const says = document.getElementById(link.getAttribute("aria-describedby")).innerText;
			return { name: link.innerText, sheep: row.dataset.captainSheep, says };
		})`);
		const show = (piece: Record<string, unknown>) =>
			server.host.root(
				async (ctx) => (await ctx.get(You, { workspace: captain, thing })).show({ piece }, ctx),
				context,
				{
					principal: { kind: "worker", session: captain },
				},
			);

		await browser.click("[data-captain-you]");
		// Nothing was shown of it, and still it is told that one waits for them.
		const waits = flock.find(({ sheep }) => sheep === "campana")!;
		const told = `${WORKS}.map((work) => work.innerText).join().includes(${JSON.stringify(waits.name)})`;
		await browser.wait(`document.querySelector("[data-you-calm]")?.dataset.youCalm === "1" && ${told}`);

		const others = flock.filter(({ name }) => name !== waits.name);
		const each = AT_ONCE - 1;
		for (let from = 0; from < others.length; from += each) {
			const some = others.slice(from, from + each);
			// The same cards, now of other sessions.
			for (const [nth, { name }] of some.entries())
				await show({ id: `job-${nth}`, kind: "job", title: name.slice(0, 40), stage: "doing", session: name });
			for (const { name, sheep, says } of [waits, ...some]) {
				const one = `${WORKS}.find((work) => work.querySelector("b").innerText === ${JSON.stringify(name)})`;
				await browser.wait(`${one} !== undefined`);
				const seen = await browser.evaluate<{ sheep: string; says: string }>(
					`(({ dataset, children }) => ({ sheep: dataset.sheepOf, says: children[2].innerText }))(${one})`,
				);
				assert.equal(seen.sheep, sheep, name);
				// The tab may say more beside it: since when, or on which machine.
				assert.ok(seen.says !== "" && says.startsWith(seen.says), `${name}: "${seen.says}", not "${says}"`);
			}
		}
		// It asks something there, and says so; answered, and with another that only its collie left for them, it asks nothing:
		// what is up to them is said, in its collie's words.
		const calm = `document.querySelector("[data-you-calm]").innerText`;
		await browser.wait(`${calm} === "A session of the flock waits for you"`);
		const sessions = await page.lead((book, ctx) => book.listCrew({}, ctx));
		const left = sessions.find(({ name }) => /portada/.test(name))!.session;
		const report = { session: left, state: "owner" as const, note: "The titles, to choose one" };
		await page.lead((book, ctx) => book.attend({ reports: [report] }, ctx));
		await server.host.root(
			async (ctx) => {
				const { rows } = await (await ctx.get(RequestInbox, {})).actionablePage({ limit: 100 }, ctx);
				for (const { request } of rows)
					await withTicks(await ctx.get(Request, { request }), "respond")!.answer(
						{ answer: { text: "Pesos" } },
						ctx,
					);
			},
			context,
			{ principal: page.as },
		);
		await browser.wait(`${calm} === "Something in the flock is up to you"`);
		await browser.wait(
			`${WORKS}.some((work) => work.innerText.includes("Waits for you: The titles, to choose one"))`,
		);
		assert.deepEqual(
			browser.errors.filter((each) => !each.includes('reads "tracker"')),
			[],
		);
	} finally {
		await page.close(context);
		github.close();
	}
});
