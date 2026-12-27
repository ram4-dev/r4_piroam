// The skills the collie has from the start, in its setup: all at once or one by one.

import type { Context, WorkspaceId } from "@earendil-works/pi-roam/v1";
import {
	ErrorLine,
	RowHeading,
	RowList,
	SwitchRow,
	useAction,
	useHeld,
	useMessages,
} from "@earendil-works/pi-roam/v1/web";
import { useMemo } from "react";
import type { CaptainPanelPart } from "./contract.web.ts";
import { messages } from "./messages.ts";
import { captainsPlugin } from "./plugin.ts";
import { CollieSkills, SKILLS, type SkillName } from "./skills-contract.ts";
import { useLogbookId } from "./use-logbook.ts";

const READ = ["off", "mayTurn"] as const;

function CollieSkillRows({ captain }: { readonly captain: WorkspaceId }) {
	const { t } = useMessages(messages);
	const thing = useLogbookId(captain);
	const params = useMemo(() => (thing === undefined ? undefined : { workspace: captain, thing }), [captain, thing]);
	const hold = useHeld(CollieSkills, params, READ);
	const held = hold.kind === "ready" ? hold.held : undefined;
	const action = useAction(held);
	if (hold.kind === "failed") return <ErrorLine text={hold.error} />;
	if (held === undefined) return null;
	const { off, mayTurn } = held.data;
	const on = (skill: SkillName) => !off.includes(skill);
	const turning = (skills: readonly SkillName[]) =>
		mayTurn
			? {
					onChange: (next: boolean) =>
						action.run((ctx: Context) => held.plain.turn({ skills: [...skills], on: next }, ctx)),
				}
			: {};
	return (
		<div data-captain-skills="">
			<RowHeading>{t("skills")}</RowHeading>
			<RowList>
				<SwitchRow
					checked={SKILLS.some(on)}
					data={{ "data-captain-skill": "all", "data-on": String(SKILLS.some(on)) }}
					description={t("skillsAllHint")}
					label={t("skillsAll")}
					{...turning(SKILLS)}
				/>
				{SKILLS.map((skill) => (
					<SwitchRow
						checked={on(skill)}
						data={{ "data-captain-skill": skill, "data-on": String(on(skill)) }}
						description={t(`skill_${skill}`)}
						key={skill}
						label={skill}
						{...turning([skill])}
					/>
				))}
			</RowList>
			<ErrorLine text={action.error} />
		</div>
	);
}

export const SKILLS_PART: CaptainPanelPart = {
	part: captainsPlugin.id("skills"),
	order: 5,
	component: CollieSkillRows,
};
