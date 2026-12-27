// The tools an agent gets for its person's feed (worker.ts). Their words are paid for each time they are read: few.

import { agentTool, arr, bool, int, obj, str } from "@earendil-works/pi-roam/v1";
import { chord } from "@earendil-works/pi-roam/v1/worker";
import { answered, defineTool, getThingWith, type HarnessTool } from "@earendil-works/pi-roam/v1/worker/harness";
import { DeskKind, Plan, PlanChange } from "./contract.ts";
import { runOf } from "./origin.ts";

const named = (verb: string) => agentTool(DeskKind.name, verb);
const [READ, CHANGE, CHECK, LOOK] = ["read", "change", "check", "look"].map(named) as [string, string, string, string];
/** Those that do something, and not only tell. */
export const ACTS: ReadonlySet<string> = new Set([CHANGE, LOOK]);

/** All of them the main agent's alone: Pi refuses them to a subagent, in a script too. */
export const feedTools = (desk: Parameters<typeof getThingWith<typeof DeskKind, "setUp">>[1]): HarnessTool[] => [
	defineTool({
		name: READ,
		scope: "main",
		description: "The feed's settings, and how its last look went.",
		parameters: obj({}),
		structuredOutputSchema: Plan,
		replay: "safe",
		execute: async (_args, _api, context) =>
			answered(
				await chord(async (ctx) => (await getThingWith(DeskKind, desk, "setUp", ctx)).plan({}, ctx), context),
			),
	}),
	defineTool({
		name: CHANGE,
		scope: "main",
		description:
			"Changes what you give; a list replaces the whole one, so read first. A source: `@name.bsky.social`, a GitHub " +
			"repository, Hugging Face author, blog or RSS address, or words to search. `model`: `provider` and `model` from " +
			`${agentTool("pi.providers.model-provider", "models")}. \`times\`: \`HH:MM\` in \`zone\`. Your person sees it and can put it back.`,
		parameters: PlanChange,
		structuredOutputSchema: Plan,
		execute: async (args, api, context) => {
			const run = String((await runOf(api, context)) ?? "");
			return answered(
				await chord(
					async (ctx) => (await getThingWith(DeskKind, desk, "setUp", ctx)).setPlan({ change: args, run }, ctx),
					context,
				),
			);
		},
	}),
	defineTool({
		name: CHECK,
		scope: "main",
		description: "Tries sources, up to 20, without adding them.",
		parameters: obj({ sources: arr(str({ min: 1, max: 300 })) }),
		structuredOutputSchema: arr(obj({ source: str(), works: bool(), posts: int() })),
		replay: "safe",
		execute: async ({ sources }, _api, context) =>
			answered(
				await chord(async (ctx) => {
					const { check } = await getThingWith(DeskKind, desk, "setUp", ctx);
					const all: { source: string; works: boolean; posts: number }[] = [];
					const some = sources.slice(0, 20);
					for (let at = 0; at < some.length; at += 4)
						all.push(
							...(await Promise.all(
								some.slice(at, at + 4).map(async (source) => {
									const { kind, found } = await check({ line: source }, ctx);
									const works = kind !== "refused" && kind !== "unknown" && found >= 0;
									return { source, works, posts: Math.max(0, found) };
								}),
							)),
						);
					return all;
				}, context),
			),
	}),
	defineTool({
		name: LOOK,
		scope: "main",
		description:
			"Looks for posts now, in the background: read in 2 minutes. `false`: it did less than 5 minutes ago.",
		parameters: obj({}),
		structuredOutputSchema: obj({ started: bool() }),
		execute: async (_args, _api, context) =>
			answered({
				started: await chord(
					async (ctx) => (await getThingWith(DeskKind, desk, "setUp", ctx)).lookNow({}, ctx),
					context,
				),
			}),
	}),
];
