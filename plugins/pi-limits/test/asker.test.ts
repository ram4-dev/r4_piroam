// What a failure, and signing out and in again, do to an account: the clock is the test's, and no one is asked for real.
import assert from "node:assert/strict";
import { afterEach, beforeEach, it, mock } from "node:test";
import type { WorkspaceId } from "@earendil-works/pi-roam/v1";
import type { MachineId } from "@earendil-works/pi-roam/v1/environments";
import type { ProviderId } from "@earendil-works/pi-roam/v1/providers";
import type { Account } from "../account.ts";
import { Asker } from "../asker.ts";
import { KINDS, type Provider, type Why } from "../contract.ts";
import { entriesOf, type Source, sourcesOf } from "../entries.ts";
import { NoLimits } from "../read.ts";
import { chipsOf } from "../view.ts";

const MINUTE = 60_000;
const ANA: Account = { key: "family:ana", letters: "an…" };
const provider = (kind: string): Provider => ({
	...{ provider: kind as ProviderId, kind: kind as Provider["kind"], type: kind, name: kind },
});
const of = (kind: string, ...machines: string[]): Source[] =>
	sourcesOf(
		"w" as WorkspaceId,
		[provider(kind)],
		machines.map((name) => ({ machine: name as MachineId, name, ready: true })),
	);

let asker: Asker;
/** How each question fails now, by source; `undefined`: it answers. */
let who: Why | undefined;
let limits: Why | undefined;
let percent: number;
let asked: { who: number; limits: number };
beforeEach(() => {
	mock.timers.enable({ apis: ["setTimeout", "Date"], now: 1_000_000_000_000 });
	[who, limits, percent, asked] = [undefined, undefined, 40, { who: 0, limits: 0 }];
	asker = new Asker(
		{
			who: async () => {
				asked.who++;
				if (who !== undefined) throw new NoLimits(who);
				return ANA;
			},
			limits: async () => {
				asked.limits++;
				if (limits !== undefined) throw new NoLimits(limits);
				return { account: ANA, windows: [{ minutes: 300, scope: "", percent, resetsAt: 0 }], documented: true };
			},
		},
		() => undefined,
	);
});
afterEach(() => {
	asker.close();
	mock.timers.reset();
});
async function pass(ms: number) {
	for (let gone = 0; gone < ms; gone += 1000) {
		mock.timers.tick(1000);
		for (let i = 0; i < 12; i++) await Promise.resolve();
	}
}
const shown = (sources: Source[]) => {
	const { accounts, apart } = entriesOf(sources, asker.knows);
	const chip = chipsOf(accounts, [], Date.now())[0];
	return { chip: chip && `${chip.windows[0]?.percent}${chip.stale ? "?" : ""}`, apart: apart.map(({ why }) => why) };
};

it("Codex answers a 503: its figure stays, marked, and is asked again in 20 minutes", async () => {
	const codex = of(KINDS.codex, "uno");
	asker.look({}, codex);
	await pass(5_000);
	assert.deepEqual(shown(codex), { chip: "40", apart: [] });
	limits = "network";
	await pass(20 * MINUTE);
	assert.deepEqual(shown(codex), { chip: "40?", apart: [] });
	[limits, percent] = [undefined, 55];
	await pass(20 * MINUTE + 5_000);
	assert.deepEqual(shown(codex), { chip: "55", apart: [] });
});

it("Pi can't renew its token once: the account stays, and comes back within 20 minutes", async () => {
	const own = of(KINDS.anthropic);
	asker.look({}, own);
	await pass(5_000);
	[who, limits] = ["signIn", "signIn"];
	await pass(11 * MINUTE);
	assert.ok(asked.who >= 2, "whose it is was asked at once, not in 3 hours");
	assert.deepEqual(shown(own), { chip: "40?", apart: [] });
	[who, limits, percent] = [undefined, undefined, 60];
	await pass(21 * MINUTE);
	assert.deepEqual(shown(own), { chip: "60", apart: [] });
});

it("Claude Code, signed out and in again: gone when it says so, and back within 20 minutes", async () => {
	const claude = of(KINDS.claudeCode, "uno");
	asker.look({}, claude);
	await pass(5_000);
	[who, limits] = ["signIn", "signIn"];
	await pass(21 * MINUTE);
	assert.deepEqual(shown(claude), { chip: undefined, apart: ["signIn"] });
	// However long it was out, it is looked for just as often.
	await pass(5 * 60 * MINUTE);
	[who, limits, percent] = [undefined, undefined, 3];
	await pass(21 * MINUTE);
	assert.deepEqual(shown(claude), { chip: "3", apart: [] });
});

it("a CLI that says signed out only to the limits' question is asked whose it is, and loses nobody", async () => {
	const claude = of(KINDS.claudeCode, "uno");
	asker.look({}, claude);
	await pass(5_000);
	limits = "signIn";
	await pass(21 * MINUTE);
	assert.equal(asked.who, 2);
	assert.deepEqual(shown(claude), { chip: "40?", apart: [] });
});

it("by hand, one signed in again is back with its limits in a moment", async () => {
	const claude = of(KINDS.claudeCode, "uno");
	asker.look({}, claude);
	await pass(5_000);
	[who, limits] = ["signIn", "signIn"];
	await pass(25 * MINUTE);
	[who, limits, percent] = [undefined, undefined, 70];
	const { accounts } = entriesOf(claude, asker.knows);
	asker.refresh(
		claude,
		accounts.map(({ id }) => id),
	);
	await pass(5_000);
	assert.deepEqual(shown(claude), { chip: "70", apart: [] });
});

it("whose it is can't be told for a while: nobody is taken away", async () => {
	const claude = of(KINDS.claudeCode, "uno");
	asker.look({}, claude);
	await pass(5_000);
	who = "network";
	await pass(4 * 60 * MINUTE);
	assert.deepEqual(shown(claude), { chip: "40", apart: [] });
});
