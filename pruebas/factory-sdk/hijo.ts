// What a server to be killed does in each experiment: `hijo.ts <folder> <part> [...]`. It says `KILL <ms>` once it is
// ready to die, and leaves in the folder what the next one needs; what it finds of the last one it says as `ROW <json>`.

import { appendFileSync, renameSync, writeFileSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { BACKGROUND_CONTEXT as context, type SessionId } from "@earendil-works/pi-roam/v1";
import { eventually, openWorld, pause, running, settled } from "./mundo.ts";
import { type CancelAtStart, type Known, type Step, told } from "./sonda/contract.ts";

const bootedAt = Date.now();
const [folder, part, ...args] = process.argv.slice(2) as [string, string, ...string[]];
const file = (name: string) => join(folder, name);
const kept = async <T>(name: string, none: T) =>
	readFile(file(name), "utf8").then(
		(text) => JSON.parse(text) as T,
		() => none,
	);
/** Whole or not at all: a death in the middle of a write leaves the one before. */
const keep = (name: string, value: unknown) => {
	writeFileSync(file(`${name}.new`), JSON.stringify(value));
	renameSync(file(`${name}.new`), file(name));
};
const row = (value: unknown) => console.log(`ROW ${JSON.stringify(value)}`);
const upTo = (ms: number) => Math.floor(Math.random() * ms);

const w = await openWorld(folder);
const readyAt = Date.now();
const boot = await w.boot();
const ALIVE = "alive.json";

/** What each of the sessions of `arranque` is at when its server dies. */
const ROLES: Record<string, (round: number) => Step> = {
	// Sent right before: the fall takes its first request, or the send itself.
	justo1: () => ({ say: "hola" }),
	justo2: () => ({ say: "hola" }),
	// In its command, and in its answer.
	corre: () => ({ sleep: 2 }),
	piensa: () => ({ think: 2_000 }),
	// Failures of its own, that the fall has nothing to do with: just before it, and after it.
	"falla antes": (round) => ({ think: 1, fails: `the link closed (propia ${round})` }),
	"falla después": (round) => ({ think: 1_500, fails: `the link closed (propia ${round})` }),
};
type Sent = { role: string; session: SessionId; attempt: string; boot: string; sentAt: number };

async function arranque() {
	const round = Number(args[0]);
	const aliveAt = await kept(ALIVE, 0);
	const old = await kept<Sent[]>("sent.json", []);
	await Promise.all(
		old.map(async (sent) => {
			const known = await settled(w, sent.session, sent.attempt);
			row({ round: round - 1, ...sent, session: undefined, restarted: true, aliveAt, bootedAt, readyAt, known });
		}),
	);
	if (args[1] === "last") return;
	const beat = () => keep(ALIVE, Date.now());
	beat();
	setInterval(beat, 250);
	const sessions = await kept<Record<string, SessionId>>("sessions.json", {});
	for (const role of Object.keys(ROLES)) sessions[role] ??= await w.make(role);
	keep("sessions.json", sessions);
	const sent: Sent[] = [];
	const send = async (role: string) => {
		const one = { role, session: sessions[role]!, attempt: `${role} ${round}`, boot, sentAt: Date.now() };
		sent.push(one);
		// Before it is sent, as an adapter would.
		keep("sent.json", sent);
		await w.on(one.session, (attempts, root) =>
			attempts.send({ attempt: one.attempt, text: told(ROLES[role]!(round)) }, root),
		);
		return one;
	};
	// Its workers up, so that the last sends take only what a send takes.
	await Promise.all(Object.values(sessions).map((session) => w.on(session, (one, root) => one.contents({}, root))));
	const failed = await send("falla antes");
	const known = await settled(w, failed.session, failed.attempt);
	// The same server asks: nothing changed.
	row({ round, ...failed, session: undefined, restarted: false, aliveAt: Date.now(), bootedAt, readyAt, known });
	await pause(upTo(3_000));
	await Promise.all(
		["corre", "piensa", "falla después"].map(async (role) => {
			const { session, attempt } = await send(role);
			await running(w, session, attempt);
		}),
	);
	await pause(300 + upTo(400));
	const last = Promise.all(["justo1", "justo2"].map(send));
	// In half the rounds while they are being sent, in the other half right after.
	if (round % 2 === 0) await last;
	console.log(`KILL ${upTo(round % 2 === 0 ? 12 : 40)}`);
	await pause(60_000);
}

/** Failures of their own as close to the death as they get: four at a time, each somewhere in its last 300 ms. */
async function filo() {
	const round = Number(args[0]);
	const aliveAt = await kept(ALIVE, 0);
	await Promise.all(
		(await kept<Sent[]>("sent.json", [])).map(async ({ session, ...sent }) => {
			const known = await settled(w, session, sent.attempt);
			row({ round: round - 1, ...sent, restarted: true, aliveAt, bootedAt, readyAt, known });
		}),
	);
	if (args[1] === "last") return;
	const beat = () => keep(ALIVE, Date.now());
	beat();
	setInterval(beat, 250);
	const sessions = await kept<Record<string, SessionId>>("sessions.json", {});
	const roles = ["filo1", "filo2", "filo3", "filo4"];
	for (const role of roles) sessions[role] ??= await w.make(role);
	keep("sessions.json", sessions);
	await Promise.all(roles.map((role) => w.on(sessions[role]!, (one, root) => one.contents({}, root))));
	const sent = roles.map((role): Sent => {
		return { role, session: sessions[role]!, attempt: `${role} ${round}`, boot, sentAt: Date.now() };
	});
	keep("sent.json", sent);
	await pause(upTo(250));
	const text = told({ think: 1, fails: `the link closed (propia ${round})` });
	for (const { session, attempt } of sent)
		void pause(upTo(200)).then(() => w.on(session, (one, root) => one.send({ attempt, text }, root)));
	console.log(`KILL ${280 + upTo(60)}`);
	await pause(60_000);
}

async function crear() {
	const round = Number(args[0]);
	const intent = await kept<{ name: string; how: string } | undefined>("intent.json", undefined);
	const known = new Set(await kept<string[]>("known.json", []));
	if (intent !== undefined) {
		// One in ten was renamed by somebody before the factory looks.
		const renamed = round % 10 === 5;
		if (renamed) {
			const lost = (await w.sessions()).find(({ name }) => name === intent.name);
			if (lost !== undefined) await w.rename(lost.session, "Otro nombre");
		}
		const all = await w.sessions();
		const found = all.filter(({ name }) => name === intent.name);
		const strangers = all.filter(({ session }) => !known.has(session));
		const one = found[0]?.session;
		for (const { session } of strangers) known.add(session);
		const said = { round: round - 1, how: intent.how, renamed, found: found.length, strangers: strangers.length };
		if (one === undefined) row({ ...said, contents: null, wrote: false, marked: false, after: "none" });
		else {
			// One in ten is written to by somebody before the factory looks: that one is no litter.
			const wrote = round % 10 === 1;
			const text = told({ say: "hola" });
			if (wrote) await w.on(one, (it, root) => it.foreign({ id: "x", text, whenBusy: "followUp" }, root));
			const asked = Date.now();
			const contents = await w.on(one, (it, root) => it.contents({}, root));
			const lookMs = Date.now() - asked;
			const marked = contents.entries + contents.inputs + contents.tasks === 0 && !contents.working;
			if (marked) await w.archive(one);
			row({ ...said, lookMs, contents, wrote, marked, after: await w.archived(one) });
		}
		keep("known.json", [...known]);
	}
	if (args[1] === "last") return;
	const how = round % 2 === 0 ? "al volver" : "durante";
	const name = `rstack ${round}`;
	keep("intent.json", { name, how });
	const made = w.make(name);
	if (how === "al volver") await made;
	console.log(`KILL ${how === "al volver" ? 0 : upTo(120)}`);
	await pause(60_000);
}

/** The attempts of `cancelar`, at work when their server dies; the next one cancels them as soon as it lives. */
async function cancelar() {
	const [stage, round, how] = args as [string, string, CancelAtStart["how"]];
	const roles = ["corre", "piensa", "en cola", "con ajeno"] as const;
	if (stage === "begin") {
		const sessions = await kept<Record<string, SessionId>>("sessions.json", {});
		for (const role of roles) sessions[role] ??= await w.make(role);
		keep("sessions.json", sessions);
		const of = await Promise.all(
			roles.map(async (role) => {
				const session = sessions[role]!;
				const attempt = `${role} ${round}`;
				const send = (step: Step) => w.on(session, (it, root) => it.send({ attempt, text: told(step) }, root));
				const foreign = (id: string, step: Step, whenBusy: "steer" | "followUp") =>
					w.on(session, (it, root) => it.foreign({ id: `${id} ${round}`, text: told(step), whenBusy }, root));
				if (role === "en cola") {
					await foreign("suyo", { think: 6_000 }, "followUp");
					await eventually(
						"their run",
						async () => (await w.on(session, (it, root) => it.contents({}, root))).working,
					);
					await send({ say: "hola" });
				} else if (role === "con ajeno") {
					await send({ sleep: 1 });
					await running(w, session, attempt);
					await foreign("suyo", { think: 6_000 }, "steer");
					await eventually(
						"their message in our run",
						async () => (await w.on(session, (it, root) => it.look({ attempt }, root))).foreignInRun > 0,
					);
				} else {
					await send(role === "corre" ? { sleep: 6 } : { think: 6_000 });
					await running(w, session, attempt);
				}
				return { role, session, attempt };
			}),
		);
		await pause(300);
		keep("data/cancel.json", { how, of });
		keep("of.json", of);
		console.log("KILL 0");
		await pause(60_000);
	}
	const asked = (await kept<{ live: number; told: Told[] } | undefined>("data/cancelled.json", undefined)) ?? {
		live: 0,
		told: [],
	};
	// The cancels were asked for while this server started (`onLive`); in some rounds it dies in the middle of them.
	if (stage === "cut") {
		console.log(`KILL ${upTo(1_200)}`);
		await pause(60_000);
	}
	const answers =
		asked.told.length > 0
			? asked
			: await eventually("the cancels", () =>
					kept<{ live: number; told: Told[] } | undefined>("data/cancelled.json", undefined),
				);
	const of = await kept<{ role: string; session: SessionId; attempt: string }[]>("of.json", []);
	for (const { role, session, attempt } of of) {
		const known = await settled(w, session, attempt);
		const theirs = () => w.on(session, (it, root) => it.foreignState({ id: `suyo ${round}` }, root));
		// Those of others have what they take to end by themselves.
		if (role === "en cola" || role === "con ajeno")
			await eventually(
				"the end of theirs",
				async () => !["queued", "placed"].includes((await theirs()).status),
				15_000,
			).catch(() => undefined);
		const { ms, shared, error } = answers.told.find((one) => one.attempt === attempt)!;
		row({
			round: Number(round),
			how,
			role,
			ms,
			shared,
			error,
			readyMs: readyAt - answers.live,
			known,
			theirs: await theirs(),
		});
	}
}
type Told = { session: string; attempt: string; ms: number; shared?: boolean; known?: Known; error?: string };

const PARTS: Record<string, () => Promise<void>> = { arranque, filo, crear, cancelar };
await PARTS[part]!();
if (w.t.errors.length > 0) appendFileSync(file("errors.log"), `${JSON.stringify(w.t.errors)}\n`);
await w.t.stop(context);
process.exit(0);
