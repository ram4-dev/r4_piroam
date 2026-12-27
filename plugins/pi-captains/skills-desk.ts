// Which skills each collie has switched off, on the server. Nothing is kept until one is: a collie made before has all.

import {
	type Admission,
	type Admit,
	allow,
	arr,
	deny,
	type FacetHost,
	forbidden,
	type IdOf,
	obj,
	type PiRoamPrincipal,
	str,
} from "@earendil-works/pi-roam/v1";
import { callerOfPrincipal, givesTo } from "@earendil-works/pi-roam/v1/server";
import { LogbookKind } from "./contract.ts";
import { captainsPlugin } from "./plugin.ts";
import { CollieSkills } from "./skills-contract.ts";

/** One of the logbook's values (`logbook.ts`), so it goes with it. */
export const SkillsOff = captainsPlugin.thingValue(LogbookKind, "skills-off", {
	version: 1,
	schema: obj({ off: arr(str()) }),
	empty: { off: [] },
});

type Gives = ReturnType<typeof givesTo>["value"];
/** What `answers` lets its caller do with logbook `thing`. */
const ticksOn = (answers: Gives, thing: string): readonly string[] => {
	// `thing` is the caller's text: an inherited property of the answers is no answer.
	const answer = Object.hasOwn(answers, thing) ? answers[thing] : undefined;
	return answer?.kind === LogbookKind.name ? answer.ticks : [];
};

const READS = allow({});
const NOT_THERE: Admission<never> = deny("collies: no logbook to read there");
const admitReader: Admit<typeof CollieSkills, PiRoamPrincipal> = ({ workspace, thing }, principal, self) =>
	self.derive([givesTo(self, workspace, callerOfPrincipal(principal))], ([answers]) =>
		ticksOn(answers, thing).includes("read") ? READS : NOT_THERE,
	);

export function serveSkills(host: FacetHost<PiRoamPrincipal>): void {
	host.serve(
		CollieSkills,
		({ workspace, thing }, principal, _admitted, self) => {
			const value = SkillsOff.at(self, thing as IdOf<typeof LogbookKind>);
			const answers = givesTo(self, workspace, callerOfPrincipal(principal));
			return {
				off: self.derive([value.value], ([{ off }]) => off),
				mayTurn: self.derive([answers], ([now]) => ticksOn(now, thing).includes("edit")),
				turn: ({ skills, on }, ctx) => {
					if (!ticksOn(answers.value, thing).includes("edit"))
						throw forbidden("collies: only a person who may edit this collie switches its skills");
					return value.update(({ off }) => {
						const others = off.filter((each) => !(skills as readonly string[]).includes(each));
						return { off: on ? others : [...others, ...new Set(skills)] };
					}, ctx);
				},
			};
		},
		{ admit: admitReader },
	);
}
