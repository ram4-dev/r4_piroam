// The skills every collie has from the start (`skills/`), and which of them its owner switched off. An object of its
// own, as the crew's roles are, so the logbook's contract, which sessions at work hold, stays as it is.

import {
	arr,
	bool,
	method,
	obj,
	oneOf,
	Server,
	type Static,
	str,
	WorkspaceId,
	whileFollowed,
} from "@earendil-works/pi-roam/v1";
import { captainsPlugin } from "./plugin.ts";

/** By name, in the order they are listed. */
export const SKILLS = ["captain", "plan-issues", "issue-dispatch", "deploy", "recall", "sharpen"] as const;
export const SkillName = oneOf(...SKILLS);
export type SkillName = Static<typeof SkillName>;

/** The skills of the collie of logbook `thing`, for whoever may read that logbook at `workspace`. */
export const CollieSkills = captainsPlugin.remote("collie-skills", {
	version: 1,
	params: { workspace: WorkspaceId, thing: str({ min: 1, max: 200 }) },
	hostAddress: () => Server(),
	admission: obj({}),
	state: {
		/** Those switched off, by name: one a later version brings is on. */
		off: whileFollowed(arr(str())),
		/** Whether whoever holds this may switch them. */
		mayTurn: whileFollowed(bool()),
	},
	methods: {
		/** Switches those named, as a person who may edit the logbook; the others stay. */
		turn: method(obj({ skills: arr(SkillName, { min: 1, max: 50 }), on: bool() })),
	},
});
