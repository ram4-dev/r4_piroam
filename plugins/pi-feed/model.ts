// One request to the model the person chose, as a new session of theirs could make it. Its login is asked of its
// provider for that one request and stays in the server. It carries no tools, and only a provider of Pi's own kinds is
// used: another program's harness would bring tools of its own.

import {
	type Ctx,
	type PiRoamPrincipal,
	type ThingId,
	until,
	type WorkspaceId,
	withAbortSignal,
} from "@earendil-works/pi-roam/v1";
import type { ModelChoice } from "@earendil-works/pi-roam/v1/harness";
import { CompatibleKind, type ModelProvider, SessionModels } from "@earendil-works/pi-roam/v1/providers";
import {
	type Api,
	createModels,
	loadProvider,
	type Model,
	type Provider,
	Things,
	type thingAs,
} from "@earendil-works/pi-roam/v1/server";
import type { Asked } from "./ask.ts";
import { FeedError } from "./trouble.ts";
import { world } from "./world.ts";

export type AsProvider = ReturnType<typeof thingAs<typeof ModelProvider>>;
const WAIT_MS = 150_000;
export type Said = { readonly text: string; readonly tokens: number };

/** The model as a new session at `workspace` could use it; fails when it couldn't. */
export async function offeredAt(
	choice: ModelChoice,
	workspace: WorkspaceId,
	signal: AbortSignal,
	ctx: Ctx<PiRoamPrincipal>,
) {
	const kind = await (await ctx.get(Things, {})).kindOf({ thing: choice.provider as ThingId }, ctx);
	// Of a compatible endpoint Pi gives its key only to a session's own worker, and this asks from the server.
	if (kind?.startsWith("pi.") !== true || kind === CompatibleKind.name) throw new FeedError("provider");
	const offered = await ctx.get(SessionModels, { workspace, agents: "new" });
	const within = withAbortSignal(AbortSignal.any([AbortSignal.timeout(15_000), signal]), ctx);
	await until(offered.complete!, (complete) => complete, within).catch(() => {
		signal.throwIfAborted();
		throw new FeedError("noModel");
	});
	const { list, definition } = offered;
	if (list === undefined || definition === undefined) throw new FeedError("provider");
	const row = (await list({}, ctx)).find(({ provider }) => provider === choice.provider);
	if (row === undefined || !row.models.some(({ model }) => model === choice.model)) throw new FeedError("noModel");
	return { row, definition };
}

export async function askModel(
	choice: ModelChoice,
	workspace: WorkspaceId,
	asProvider: AsProvider,
	{ system, text }: Asked,
	signal: AbortSignal,
	ctx: Ctx<PiRoamPrincipal>,
): Promise<Said> {
	const { row, definition } = await offeredAt(choice, workspace, signal, ctx);
	const within = withAbortSignal(AbortSignal.any([AbortSignal.timeout(15_000), signal]), ctx);
	const model = (await definition({ provider: choice.provider, model: choice.model }, ctx)) as Model<Api>;
	let code: Provider | undefined;
	let auth: Awaited<ReturnType<NonNullable<Awaited<ReturnType<AsProvider>>["authorize"]>>>;
	const held = await asProvider({ workspace, thing: choice.provider }, ctx).catch(() => {
		throw new FeedError("noModel");
	});
	try {
		code = world().provider ?? (await loadProvider(held.info!.value.providerType));
		if (code === undefined || held.authorize === undefined) throw new FeedError("provider");
		auth = await held.authorize({}, within);
	} catch (error) {
		world().heard?.(error);
		signal.throwIfAborted();
		throw new FeedError("provider");
	} finally {
		held.release();
	}
	const requests = code;
	const models = createModels();
	models.setProvider({
		id: choice.provider,
		name: row.name,
		auth: { apiKey: { name: row.name, resolve: async () => auth } },
		getModels: () => [model],
		stream: (one, context, options) => requests.stream({ ...one, provider: requests.id }, context, options),
		streamSimple: (one, context, options) =>
			requests.streamSimple({ ...one, provider: requests.id }, context, options),
	});
	const said = await models.completeSimple(
		{ ...model, provider: choice.provider },
		{ systemPrompt: system, messages: [{ role: "user", content: text, timestamp: Date.now() }] },
		{
			signal: AbortSignal.any([signal, AbortSignal.timeout(WAIT_MS)]),
			...(choice.thinking === "off" || !model.reasoning ? {} : { reasoning: choice.thinking }),
		},
	);
	signal.throwIfAborted();
	const words = said.content.map((part) => (part.type === "text" ? part.text : "")).join("");
	if (said.stopReason === "error" || said.stopReason === "aborted" || words.trim() === "") {
		world().heard?.(said.errorMessage);
		throw new FeedError("model");
	}
	const { input, output, cacheRead, cacheWrite } = said.usage;
	// What a provider doesn't count is counted by its letters.
	const counted = input + output + cacheRead + cacheWrite;
	return { text: words, tokens: counted > 0 ? counted : guess(system + text + words) };
}
/** About how many tokens some text is, on the high side. */
export const guess = (text: string): number => Math.ceil(text.length / 3);
