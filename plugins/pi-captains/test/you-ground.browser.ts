// Behind the owner's chat, the Lobby's field: this collie with its own flock and nobody else's, however many there are;
// and on a computer, what is read in the middle. SHEEP_LOOK names the folders of the looks to wear, by ":".
import assert from "node:assert/strict";
import { join } from "node:path";
import { it } from "node:test";
import { BACKGROUND_CONTEXT as context, type WorkspaceId } from "@earendil-works/pi-roam/v1";
import { CodingApp } from "@earendil-works/pi-roam/v1/coding";
import { makeWorkspace, Things } from "@earendil-works/pi-roam/v1/server";
import { SessionWorkspace } from "@earendil-works/pi-roam/v1/sessions";
import { BROWSER_SKIP, DESKTOP, PHONE, SHOTS } from "@earendil-works/pi-roam/v1/testing";
import { Captain } from "../contract.ts";
import { You } from "../you-contract.ts";
import { MOST_SHEEP } from "../you-herd.ts";
import { BESIDE } from "./flock.ts";
import { captainPage } from "./issue-page.ts";
import { picture } from "./pixels.ts";

it(
	"shows this collie with its flock alone behind it all, and the cards in the middle",
	{ skip: BROWSER_SKIP },
	async () => {
		const page = await captainPage(DESKTOP, ["ok"], { icon: "collie:mate:4da363" }, BESIDE);
		const { browser, server, home, captain, logbook: thing } = page;
		const by = { kind: "person", person: page.as.person } as const;
		/** Sessions with nothing to do, in the collie at `workspace`. */
		const sessions = (workspace: WorkspaceId, count: number, from = 0) =>
			server.host.root(async (ctx) => {
				const things = await ctx.get(Things, {});
				for (let n = from; n < from + count; n++)
					await makeWorkspace(things, SessionWorkspace, { workspace, name: `Sheep ${n}`, input: {}, by }, ctx);
			}, context);
		const drawn = (count: number) =>
			browser.wait(`document.querySelector("[data-you-ground]")?.dataset.youGround === "${count}"`);
		const shot = async (name: string) => {
			await new Promise((done) => setTimeout(done, 900));
			const path = join(SHOTS, `ground-${BESIDE.length === 0 ? "pi" : "looks"}-${name}.png`);
			await browser.screenshot(path);
			return path;
		};
		const middle = async (selector: string) => {
			const { x, width } = await browser.box(selector);
			return x + width / 2;
		};
		try {
			// Another collie, with a flock of its own.
			const other = await server.host.root(async (ctx) => {
				const things = await ctx.get(Things, {});
				const pi = await things.pi({}, ctx);
				return (
					await makeWorkspace(things, Captain, { workspace: pi, name: "Other", input: { mission: "" }, by }, ctx)
				).workspace;
			}, context);
			await sessions(other, 3);
			await page.open(`/at/w/${home}?app=${CodingApp}`);
			await browser.wait(`document.querySelector("[data-you=ready]") !== null`);
			await drawn(0);
			await browser.wait(`document.querySelector("[data-you-ground] canvas").width > 300`);
			// It is a field, and not one color: its collie and its ground are in it.
			const { width, height, at } = await picture(await shot("empty"));
			const colors = new Set<string>();
			for (let x = Math.round(width * 0.4); x < width - 20; x += 7)
				for (let y = Math.round(height * 0.2); y < height * 0.5; y += 7) colors.add(at(x, y).join());
			assert.ok(colors.size > 12, `${colors.size} colors`);

			const show = (piece: Record<string, unknown>) =>
				server.host.root(
					async (ctx) => (await ctx.get(You, { workspace: captain, thing })).show({ piece }, ctx),
					context,
					{
						principal: { kind: "worker", session: captain },
					},
				);
			await sessions(home, 4);
			await drawn(4);
			await show({ id: "pay", kind: "decision", title: "Publish the payment?", actions: ["Publish", "Not yet"] });
			await browser.wait(`document.querySelector("[data-you-notice]") !== null`);
			await browser.settled("[data-you-notice]");
			await browser.click("[data-you-notice]");
			await browser.wait(`document.querySelector("[data-you-pane]").dataset.youPane === "pay"`);
			const center = await middle("[data-you]");
			for (const part of ["[data-you-pane]", "[data-you-write]"])
				assert.ok(Math.abs((await middle(part)) - center) <= 1, `${part} is in the middle`);
			await shot("desktop");
			await browser.colorScheme("dark");
			await shot("dark");
			await browser.colorScheme("light");

			await sessions(home, MOST_SHEEP, 4);
			await drawn(MOST_SHEEP);
			await shot("many");
			await browser.size(PHONE);
			await shot("phone");
			assert.ok(await browser.evaluate(`document.documentElement.scrollWidth <= innerWidth`));

			// It stops as they write; as they say so, and that is kept; and it may be no field at all, as it was.
			const moves = (is: boolean) =>
				browser.wait(`(document.querySelector("[data-you-ground]").dataset.moves === "") === ${is}`);
			await moves(true);
			await browser.click("[data-you-text]");
			await moves(false);
			await browser.escape();
			await moves(true);
			await browser.click("[data-you-home]");
			await browser.wait(`document.querySelector("[data-you-back-is=still]") !== null`);
			await new Promise((done) => setTimeout(done, 900));
			await shot("calm");

			// A press on a sheep that is seen tells of it; one on the grass, of nothing.
			const pressed = await browser.evaluate<string | undefined>(`(async () => {
			const slide = document.querySelector("[data-you-slide='']");
			for (let y = 90; y < innerHeight * 0.55; y += 9)
				for (let x = 12; x < innerWidth - 12; x += 9) {
					slide.dispatchEvent(new MouseEvent("click", { bubbles: true, clientX: x, clientY: y }));
					await new Promise((done) => setTimeout(done, 0));
					const sheet = document.querySelector("[data-you-sheep]");
					if (sheet !== null) return sheet.closest("[role=dialog]").innerText;
				}
		})()`);
			assert.match(pressed ?? "", /Sheep \d+/);
			await browser.escape();
			await browser.wait(`document.querySelector("[data-you-sheep]") === null`);

			await browser.click("[data-you-back-is=still]");
			await moves(false);
			await browser.reload();
			await browser.wait(`document.querySelector("[data-you-ground]") !== null`);
			await drawn(MOST_SHEEP);
			await moves(false);
			await browser.click("[data-you-home]");
			await browser.click("[data-you-back-is=color]");
			await browser.wait(`document.querySelector("[data-you-ground]") === null`);
			await browser.wait(`document.querySelector("[data-you-field]") !== null`);
		} finally {
			await page.close(context);
		}
	},
);
