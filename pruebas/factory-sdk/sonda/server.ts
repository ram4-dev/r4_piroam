// On the server: the scripted model's provider, and the cancels asked for at a start.

import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { allow, constant, contribute, defineFacet, deny, invalid, type SessionId } from "@earendil-works/pi-roam/v1";
import { DEFAULT_PROMPT_CACHE, type ModelsRefreshedAt, PromptCache } from "@earendil-works/pi-roam/v1/providers";
import { ServerRuntime, thingServer } from "@earendil-works/pi-roam/v1/server";
import { ModelDefinitions, ModelRows, modelRows, setPromptCache } from "@earendil-works/pi-roam/v1/server/providers";
import {
	Attempts,
	type CancelAtStart,
	PROBE_MODEL,
	PROBE_PROVIDER,
	Presence,
	ProbeModel,
	probePlugin,
} from "./contract.ts";

const Cache = probePlugin.thingValue(ProbeModel, "prompt-cache", {
	version: 1,
	schema: PromptCache,
	empty: DEFAULT_PROMPT_CACHE,
});
const Rows = probePlugin.local("model-rows", { version: 1, params: {}, members: { rows: ModelRows } });
const { id, name, reasoning, contextWindow, cost } = PROBE_MODEL;

export default defineFacet((host, self) => {
	host.serve(Presence, () => ({ here: async (_args, _ctx) => null }), {
		admit: (_params, principal) =>
			constant(principal.kind === "worker" ? allow({}) : deny("probe: this takes a session's worker only")),
	});
	contribute(host, probePlugin.id("at-start"), (own) => {
		const runtime = own.registry(ServerRuntime);
		own.onLive(async (ctx) => {
			const { dataDir } = runtime.value;
			const asked = await readFile(join(dataDir, "cancel.json"), "utf8").catch(() => undefined);
			if (asked === undefined) return;
			const { how, of } = JSON.parse(asked) as CancelAtStart;
			const live = Date.now();
			const told = await Promise.all(
				of.map(({ session, attempt }) =>
					runtime.value.host
						.root(
							async (root) =>
								(await root.get(Attempts, { session: session as SessionId })).cancel({ attempt, how }, root),
							ctx,
						)
						.then(
							(answer) => ({ session, attempt, ms: Date.now() - live, ...answer }),
							(error: unknown) => ({ session, attempt, ms: Date.now() - live, error: String(error) }),
						),
				),
			);
			await writeFile(join(dataDir, "cancelled.json"), JSON.stringify({ live, told }));
		});
	});
	host.serve(Rows, (_params, object) => ({
		rows: modelRows(object, constant([{ model: id, name, reasoning, contextWindow, cost }])),
	}));
	thingServer(host, ProbeModel, {
		values: [Cache],
		implement: ({ thing, self: object }) => {
			const cache = Cache.at(object, thing);
			return {
				info: constant({
					providerType: PROBE_PROVIDER,
					providerName: "Probe",
					method: "api_key" as const,
					status: "signedIn" as const,
					catalog: { kind: "listed" as const },
				}),
				models: object.list("models", object.get(Rows, {}).rows).value,
				authorize: async () => ({ auth: { apiKey: "none" }, env: {} }),
				signInAgain: async () => {
					throw invalid("args", "probe: nothing to sign in to");
				},
				modelsRefreshedAt: constant<ModelsRefreshedAt>({ kind: "none" }),
				refreshModels: async () => {
					throw invalid("args", "probe: nothing to refresh");
				},
				promptCache: cache.value,
				setPromptCache: (change, ctx) => setPromptCache(cache, change, ctx),
			};
		},
	});
	self.contribute(ModelDefinitions, [
		{
			kind: ProbeModel.name,
			definition: async (_thing, model) => (model === PROBE_MODEL.id ? PROBE_MODEL : undefined),
		},
	]);
});
