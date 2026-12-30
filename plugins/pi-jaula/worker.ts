// The plugin in a session: its agents' tools, programs and requests go into its cage through the server's relay; the
// agents read what the cage is, are told when it stopped them, and may ask a person to open something.

import {
	type Context,
	contribute,
	defineFacet,
	described,
	obj,
	str,
	type WorkspaceId,
	withTicks,
} from "@earendil-works/pi-roam/v1";
import {
	Connection,
	type ConnectionFetch,
	chord,
	connectionFetch,
	GenerationTask,
	hook,
	openProcess,
	RemoteExecutionEnv,
	raiseAsAgents,
	remoteUploadsDir,
	ToolTask,
	WorkerRuntime,
	withRequestInvocation,
} from "@earendil-works/pi-roam/v1/worker";
import { MachineEnvs } from "@earendil-works/pi-roam/v1/worker/environments";
import { answered, defineTool, thingHarness } from "@earendil-works/pi-roam/v1/worker/harness";
import { Cage, type CageId, type CageNow, Mode, Opening, type Ticket, What } from "./contract.ts";
import { ASK, noticeFor, textForCli, textOf } from "./notice.ts";
import { jaulaPlugin } from "./plugin.ts";
import { relayed } from "./relayed.ts";

type Way = { readonly name: string; readonly connection: Connection; readonly http: ConnectionFetch };

export default defineFacet((host, self) => {
	thingHarness(self, Cage, (cages) => {
		const cage = cages.at(-1);
		if (cage === undefined) return {};
		const now = (): CageNow | undefined => withTicks(cage.ref, "reach")?.now.value;
		return {
			prompt: [{ key: "cage", render: () => (now() === undefined ? undefined : textOf(now()!)) }],
			tools: [
				defineTool({
					name: ASK,
					direct: true,
					description:
						"Asks a person to open something of the machine to this session's cage: a file or folder to read or to write " +
						"in, or a port of a service on the machine. Ask for the narrowest thing that does. Answers at once that it " +
						"was asked; a message tells what the person decided.",
					parameters: obj({
						what: described(What, "A full path on the machine, or a port number."),
						mode: described(Mode, "`read`, `write` (reading too), or `port`."),
						why: described(
							str({ min: 1, max: 1_000 }),
							"What it is for, in the person's language: it is all they read.",
						),
					}),
					structuredOutputSchema: obj({ request: str(), status: str() }),
					execute: async ({ what, mode, why }, api, context) => {
						const bound = withRequestInvocation(api, context);
						// What can't be opened is said now, to whoever can ask for something else.
						await chord(async (ctx) => {
							await withTicks(cage.ref, "reach")?.check({ what, mode }, ctx);
						}, context);
						const input = { what, mode, on: now()?.on ?? "" };
						const { request, status } = await raiseAsAgents(Opening, { input, why }, bound);
						await chord(async (ctx) => {
							const reach = withTicks(cage.ref, "reach");
							if (reach === undefined) throw new Error("this session isn't in a cage any more");
							await reach.asked({ request }, ctx);
						}, context);
						return answered({ request, status });
					},
				}),
			],
			hooks: [
				hook(GenerationTask, {
					// The harnesses' programs are handed the talk alone.
					beforeRequest: async ({ messages }, api, context) => {
						const seen = now();
						if (seen === undefined) return undefined;
						const { model } = await api.agent(context);
						if (model === undefined || !api.models.getModel(model.provider, model.modelId)?.api.endsWith("-cli"))
							return undefined;
						const [system, rest] = [
							messages.filter(({ role }) => role === "system"),
							messages.filter(({ role }) => role !== "system"),
						];
						const note = { role: "user" as const, content: `[cage] ${textForCli(seen)}`, timestamp: 0 };
						return { messages: [...system, note, ...rest] };
					},
				}),
				hook(ToolTask, {
					afterTool: (call, result) => {
						const seen = now();
						return seen === undefined || call.name === ASK ? undefined : noticeFor(result, seen);
					},
				}),
			],
		};
	});

	contribute(host, jaulaPlugin.id("envs"), (part) => {
		const runtime = part.registry(WorkerRuntime);
		const ways = part.open(
			async () => new Map<string, Way>(),
			(all) => {
				for (const { connection, http } of all.values()) {
					http.close();
					void connection.close();
				}
			},
		);
		const tickets = new Map<string, Ticket>();
		/** The way into `cage`: the server says each time whether this session may, and with which ticket. */
		const into = async (cage: string, workspace: WorkspaceId, context: Context): Promise<Way> => {
			const ticket = await runtime.value.host.root(async (ctx) => {
				const reach = withTicks(await ctx.get(Cage.contract, { workspace, thing: cage as CageId }), "reach");
				if (reach === undefined) throw new Error("this session may not go into that cage");
				return reach.ready({}, ctx);
			}, context);
			tickets.set(cage, ticket);
			const known = ways.value.get(cage);
			if (known?.name === ticket.name) return known;
			// Its cage is another now: what goes on in the one before has ended, or is about to.
			known?.http.close();
			void known?.connection.close();
			const connection = new Connection({
				transport: (token, events, signal) => relayed(tickets.get(cage) ?? ticket, token, events, signal),
			});
			const made = { name: ticket.name, connection, http: connectionFetch(connection) };
			ways.value.set(cage, made);
			return made;
		};
		part.contribute(MachineEnvs, [
			{
				kind: Cage.name,
				env: async (cage, workspace, { folder }, context) => {
					// Pi's tools say only that there is no machine when this fails; this way they say why.
					const { connection } = await into(cage, workspace, context).catch((error: unknown) => ({
						connection: new Connection({ command: () => Promise.reject(error as Error) }),
					}));
					return new RemoteExecutionEnv({ connection, id: `ram4.jaula:${cage}`, cwd: folder });
				},
				process: async (cage, workspace, { folder }, options, context) =>
					openProcess((await into(cage, workspace, context)).connection, { ...options, cwd: folder }),
				fetch: async (cage, workspace, input, init, context) =>
					(await into(cage, workspace, context)).http.fetch(input, init),
				uploads: async (cage, workspace, context) =>
					remoteUploadsDir(await (await into(cage, workspace, context)).connection.info(context.abortSignal)),
			},
		]);
	});
});
