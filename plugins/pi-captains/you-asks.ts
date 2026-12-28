// What waits for its owner's answer in a collie's chat is a request of Pi's too, by the collie's own session: so it is
// in Pi's Inbox and on their phone, and may be answered there. Pi's request says who answered first, wherever they did;
// its answer goes to the collie as one given in the chat, and the request itself says nothing in the conversation.

import {
	type Ctx,
	contribute,
	type FacetHost,
	isChordError,
	type PersonId,
	type PiRoamPrincipal,
	Question,
	Request,
	type RequestId,
	RequestInbox,
	type RequestOutcome,
	reportError,
	type SessionId,
	SessionRequestWrites,
	type Static,
	sleep,
	until,
	withTicks,
} from "@earendil-works/pi-roam/v1";
import { People, RequestOutcomeOf, raiseAsServer, ServerRuntime, Things } from "@earendil-works/pi-roam/v1/server";
import { captainsPlugin } from "./plugin.ts";
import { type Ask, type Asked, type AskSettled, YouStore } from "./you-contract.ts";

type Root = Ctx<PiRoamPrincipal>;
/** Runs `work` as this server's own code, or as `principal`. */
type Run = <T>(work: (root: Root) => Promise<T>, principal?: PiRoamPrincipal) => Promise<T>;

/** More than wait at once in all the chats of a Pi: a live read needs a bound, and the rest come as these end. */
const MOST = 1_000;
const FIRST_MS = 1_000;
const LONGEST_MS = 60_000;

/** What became of a request, for the chat. Closed with no answer, the piece waits on there. */
async function settledOf(outcome: RequestOutcome | { readonly kind: "gone" }, root: Root): Promise<AskSettled> {
	const nameOf = async (person: PersonId, name: string | undefined) =>
		name ?? (await (await root.get(People, {})).named({ person }, root))?.name ?? "";
	if (outcome.kind === "declined") {
		const { by, name, why } = outcome;
		return { kind: "declined", person: by, name: await nameOf(by, name), ...(why === undefined ? {} : { why }) };
	}
	const first = outcome.kind === "resolved" ? outcome.answers.find(({ answer }) => answer !== null) : undefined;
	if (first === undefined) return { kind: "over" };
	const { text } = first.answer as { text: string };
	return { kind: "answered", person: first.person, name: await nameOf(first.person, first.name), text };
}

export const runner =
	(runtime: { readonly value: ServerRuntime }, ctx: Root): Run =>
	(work, principal) =>
		runtime.value.host.root(work, ctx, principal === undefined ? {} : { principal });

const outcomeOf = async (request: RequestId, root: Root) => (await root.get(RequestOutcomeOf, { request })).outcome;

/**
 * Gives `choice` to the request as `person`, and writes in the chat what it says then: their answer, or the one that
 * came first. One that isn't asked of them stays as it is.
 */
export async function answerAsk(
	{ logbook, key, request }: Pick<Ask, "logbook" | "key" | "request">,
	{ choice, person }: { readonly choice: string; readonly person: PiRoamPrincipal },
	run: Run,
): Promise<void> {
	const id = request as RequestId;
	const refused = await run(async (as) => {
		const held = withTicks(await as.get(Request, { request: id }), "respond");
		await held?.answer({ answer: { text: choice } }, as);
	}, person).then(
		() => undefined,
		(error: unknown) => error,
	);
	await run(async (root) => {
		const now = await until(await outcomeOf(id, root), () => true, root);
		// Pi couldn't take it: the chat does, and the request is closed.
		if (now.kind !== "open") await settle({ logbook, key }, now, root);
		else if (refused !== undefined) reportError("collies: an answer was not taken by Pi's Inbox", refused, root);
	});
}

const settle = async (
	at: Pick<Ask, "logbook" | "key">,
	outcome: RequestOutcome | { readonly kind: "gone" },
	root: Root,
): Promise<void> => {
	await (await root.get(YouStore, {})).settleAsk({ ...at, settled: await settledOf(outcome, root) }, root);
};

/** What the collie of session `captain` asked by itself and is open, as its owner's Inbox has it: `root` is theirs. */
export async function ownAsked(captain: SessionId, root: Root): Promise<Static<typeof Asked>[]> {
	const { rows } = await (await root.get(RequestInbox, {})).page({ closed: false, limit: 100 }, root);
	// Asked with `show`, it comes from no conversation, and closes with its piece.
	return rows
		.filter(({ conversation, outcome }) => conversation?.session === captain && outcome === null)
		.map(({ request, description, raisedAt }) => ({ request, question: description, at: raisedAt }));
}

export function serveYouAsks(host: FacetHost<PiRoamPrincipal>): void {
	contribute(host, captainsPlugin.id("you-asks"), (self) => {
		const runtime = self.registry(ServerRuntime);
		const open = self.liveQuery(self.get(YouStore, {}).asks.open, {}, { first: MOST });
		self.onLive(async (ctx) => {
			const run = runner(runtime, ctx);
			/** What is being done now, each once: a request is followed for as long as it is open. */
			const under = new Map<string, Promise<void>>();
			try {
				for (;;) {
					const last = await until(open, () => true, ctx);
					for (const ask of last.rows) {
						const [what, work] = nextOf(ask);
						const name = `${what}:${ask.key}`;
						if (under.has(name)) continue;
						const done = persist(() => work(ask, run), ctx).finally(() => under.delete(name));
						under.set(name, done);
					}
					await until(open, (now) => now !== last, ctx);
				}
			} finally {
				await Promise.all(under.values());
			}
		});
	});
}

const nextOf = ({ state, request }: Ask) =>
	request === ""
		? (["raise", raise] as const)
		: state === "closing"
			? (["close", close] as const)
			: (["follow", follow] as const);

/** Until it is done or the server stops. */
async function persist(work: () => Promise<void>, ctx: Root): Promise<void> {
	for (let failed = 0; ; failed++) {
		try {
			return await work();
		} catch (error) {
			if (ctx.abortSignal?.aborted) return;
			if (failed === 0)
				reportError("collies: what waits in an owner's chat could not be asked in Pi's Inbox", error, ctx);
			try {
				await sleep(Math.min(FIRST_MS * 2 ** failed, LONGEST_MS), ctx);
			} catch {
				return;
			}
		}
	}
}

/** Cut off after Pi took it and before it was written down, it is asked by the same key: the same request. */
async function raise({ logbook, key, captain, question, why, choices }: Ask, run: Run): Promise<void> {
	await run(async (root) => {
		const store = await root.get(YouStore, {});
		if (!(await store.askBegins({ logbook, key }, root))) return;
		const ask = {
			...{ workspace: captain, input: { question, choices: [...choices] }, why },
			...{ by: { kind: "agent" as const, session: captain }, key: `${captainsPlugin.name}:you:${key}` },
		};
		try {
			const { request } = await raiseAsServer(await root.get(Things, {}), Question, ask, root);
			await store.askRaised({ logbook, key, request }, root);
		} catch (error) {
			// Nobody may answer it there, or the collie was put away: it waits in the chat alone.
			if (!isChordError(error, "invalid") && !isChordError(error, "forbidden")) throw error;
			await store.settleAsk({ logbook, key, settled: { kind: "over" } }, root);
		}
	});
}

async function follow({ logbook, key, request }: Ask, run: Run): Promise<void> {
	await run(async (root) => {
		const outcome = await outcomeOf(request as RequestId, root);
		const last = await until(outcome, (now) => now.kind !== "open", root);
		if (last.kind !== "open") await settle({ logbook, key }, last, root);
	});
}

/** The chat has its answer, or asks something else by now: nobody is asked in the Inbox any more. */
async function close({ logbook, key, captain, request }: Ask, run: Run): Promise<void> {
	const id = request as RequestId;
	const refused = await run(
		async (as) => (await as.get(SessionRequestWrites, { session: captain })).withdraw({ request: id }, as),
		{ kind: "worker", session: captain },
	).then(
		() => undefined,
		(error: unknown) => error,
	);
	await run(async (root) => {
		const now = await until(await outcomeOf(id, root), () => true, root);
		if (now.kind === "open") throw refused;
		await settle({ logbook, key }, now, root);
	});
}
