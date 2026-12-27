// The skills a collie has from the start, on its session's worker. Pi lists the skills it finds on the machine a
// conversation works on, and takes none from a plugin; so its list is wrapped: the collie's own follow it there, each
// with what it is for, and `read_skill` gives a text when it is used. They come with the plugin, so they are there
// whatever the machine has, and also while it is off. Only a collie's main conversation has them, none of its flock.

import {
	agentTool,
	type Context,
	contribute,
	type FacetHost,
	obj,
	type PiRoamPrincipal,
	reportError,
	sessionOf,
	str,
	until,
	type WorkspaceId,
} from "@earendil-works/pi-roam/v1";
import { conversationKey } from "@earendil-works/pi-roam/v1/harness";
import { chord, defineExtension, type PromptInput, wrapSection } from "@earendil-works/pi-roam/v1/worker";
import {
	defineTool,
	HarnessPlugins,
	type HarnessTool,
	type HeldThing,
	HeldThings,
} from "@earendil-works/pi-roam/v1/worker/harness";
import { type LogbookId, LogbookKind } from "./contract.ts";
import { captainsPlugin } from "./plugin.ts";
import { TEXTS } from "./skills/texts.ts";
import { CollieSkills, SKILLS } from "./skills-contract.ts";

/** The key of Pi's list of skills (its plugin `pi.prompt`). */
const PI_LIST = "skills";
const READ_SKILL = "read-skill";

const offOf = (workspace: WorkspaceId, thing: LogbookId, context: Context) =>
	chord(async (ctx) => until((await ctx.get(CollieSkills, { workspace, thing })).off, () => true, ctx), context);

/** `listed`, Pi's list as the agent gets it, with the collie's own after it: those not `off`, nor in `listed` by name. */
export function withOwn(listed: string | undefined, off: readonly string[], tool: string): string | undefined {
	const there = new Set([...(listed ?? "").matchAll(/<name>([^<]*)<\/name>/g)].map(([, name]) => name));
	const own = SKILLS.filter((name) => !off.includes(name) && !there.has(name));
	if (own.length === 0) return listed;
	return [
		...(listed === undefined ? [] : [listed, ""]),
		`Your skills as a collie, in no file. When a task matches one, first read it in a script: \`tools.${tool}({ name })\`.`,
		...own.map((name) => `- ${name}: ${TEXTS[name].description}`),
	].join("\n");
}

/** Gives this session its list, if it is a collie's. */
export function serveSkillList(host: FacetHost<PiRoamPrincipal>): void {
	const tool = agentTool(LogbookKind.name, READ_SKILL);
	contribute(host, captainsPlugin.id("skill-list"), (self) => {
		const holding = self.registry(HeldThings);
		const list = async (listed: string | undefined, input: PromptInput, context: Context) => {
			const now = holding.value;
			const held = now?.things.get(LogbookKind.name)?.at(-1) as HeldThing<typeof LogbookKind> | undefined;
			if (held === undefined || held.ref.book?.value.captain !== sessionOf(held.workspace)) return listed;
			// No subagent of its own either: it doesn't lead.
			if (now?.agent.main.value !== conversationKey(input.conversationId)) return listed;
			try {
				return withOwn(listed, await offOf(held.workspace, held.thing, context), tool);
			} catch (error) {
				context.abortSignal?.throwIfAborted();
				reportError("collies: a collie's skills could not be read", error, context);
				// As it had them: a list that comes and goes has the whole prompt sent again.
				return input.shown[PI_LIST] ?? listed;
			}
		};
		self.contribute(HarnessPlugins, [
			defineExtension({
				name: captainsPlugin.id("skills"),
				sections: [
					{
						key: "collie_skills",
						// Alone where `pi.prompt` is off: there is no list to follow.
						render: (input, context) =>
							input.agent.sections.some(({ key }) => key === PI_LIST)
								? undefined
								: list(undefined, input, context),
					},
				],
				wraps: [
					wrapSection(PI_LIST, (section) => ({
						...section,
						render: async (input, context) => list(await section.render(input, context), input, context),
					})),
				],
			}),
		]);
	});
}

/** What reads them, in the collie's own namespace. */
export function skillTools(
	{ workspace, thing }: Pick<HeldThing<typeof LogbookKind>, "workspace" | "thing">,
	named: (verb: string) => string,
): readonly HarnessTool[] {
	return [
		defineTool({
			name: named(READ_SKILL),
			scope: "main",
			description:
				"Gives the text of one of your skills as a collie, whole, by its `name` in the list of them. No list: you have none.",
			// Its names are the list's to tell: here they would show those switched off too.
			parameters: obj({ name: str({ min: 1, max: 100 }) }),
			structuredOutputSchema: str(),
			replay: "safe",
			execute: async ({ name }, _api, context) => {
				const skill = SKILLS.find((each) => each === name);
				if (skill === undefined) throw new Error(`collies: you have no skill "${name}" of your own`);
				if ((await offOf(workspace, thing, context)).includes(skill))
					throw new Error(`collies: your owner switched the skill "${skill}" off`);
				const { text } = TEXTS[skill];
				return { output: [{ type: "text", text }], structuredOutput: text };
			},
		}),
	];
}
