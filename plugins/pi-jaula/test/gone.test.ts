// The plugin removed in Plugins, as a person does, with a machine on: its sessions go on as if it had never been there.
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { join } from "node:path";
import { after, before, it } from "node:test";
import { BACKGROUND_CONTEXT as context } from "@earendil-works/pi-roam/v1";
import { ControlPlugins } from "@earendil-works/pi-roam/v1/control";
import { testServer } from "@earendil-works/pi-roam/v1/testing";
import { bash, eventually, HOME, pause, read, SCRATCH, SKIP, type World, world } from "./world.ts";

let w: World;
let own = "";
before(async () => {
	if (SKIP !== false) return;
	w = await world([], async ([mine, ...others]) => {
		own = mine!;
		return testServer({ plugins: others, idleMs: 300_000 }, context);
	});
});
after(() => w?.close());

type Installed = { readonly source: unknown };
const install = (): Promise<Installed> =>
	w.as(w.owner, async (ctx) => {
		// biome-ignore lint/suspicious/noExplicitAny: the page's own calls, whose types aren't given to plugins.
		const plugins = (await ctx.get(ControlPlugins, {})) as any;
		const found = await plugins.lookUp({ source: own }, ctx);
		await plugins.install({ ticket: found.ticket ?? found.preview?.ticket, turnOn: found.offered ?? [] }, ctx);
		await plugins.switch({ plugins: ["ram4.jaula"], on: true }, ctx).catch(() => undefined);
		return { source: found.source };
	});
const remove = ({ source }: Installed) =>
	w.as(w.owner, async (ctx) =>
		// biome-ignore lint/suspicious/noExplicitAny: as above.
		((await ctx.get(ControlPlugins, {})) as any).removeSource({ source }, ctx),
	);

it(
	"removed with a machine on, nobody is stuck: at once, after a restart, and once it is back",
	{ skip: SKIP },
	async () => {
		const installed = await install();
		await eventually("it is on", () => w.view().then(Boolean, () => false));
		const box = await w.box("taller");
		const s = await w.session(
			"queda",
			box,
			[1, 2, 3, 4, 5].flatMap((i) => [bash(`echo ${i} >> n; touch ~/suelta-${i}`), "ok"]),
		);
		const works = async (turn: number, loose: boolean) => {
			await w.turn(s);
			assert.equal(read(join(SCRATCH, "queda/n")).trim().split("\n").length, turn);
			assert.equal(existsSync(join(HOME, `suelta-${turn}`)), loose);
		};
		await w.turnOn(box);
		await works(1, false);
		await remove(installed);
		await eventually(
			"it is out",
			async () => (await w.location(s))?.machine === box && (await w.may(s, box)),
			20_000,
		);
		await works(2, true);
		assert.equal(await w.may(s, w.device), true);
		await w.restart();
		await works(3, true);
		await install();
		await eventually("it is in", async () => (await w.location(s))?.machine === (await w.cageOf(s)), 40_000);
		await works(4, false);
		await w.turnOn(box, false);
		await eventually("it is out again", async () => (await w.location(s))?.machine === box, 20_000);
		await pause(500);
		await works(5, true);
	},
);
