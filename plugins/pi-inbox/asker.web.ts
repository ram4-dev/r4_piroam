// The Inbox's one way to talk with an agent about something, for whatever page has something to talk about: a box at its
// foot, that grows into a panel over it. A plugin that
// wants it keeps a copy of this file: bound by name and version, and `undefined` where there is no Inbox.

import { type MessageData, plugin } from "@earendil-works/pi-roam/v1";
import type { ComponentType } from "react";
import type { Given, Idea } from "./source.web.ts";

export type AskerProps = {
	/** What it is about: the service and the id its row has in the Inbox, where it says who has it and how it goes. */
	readonly about: { readonly source: string; readonly id: string; readonly who: string; readonly subject: string };
	/** What people ask of it, the likeliest first. */
	readonly ideas: readonly Idea[];
	/** What the agent gets, shown before it goes; `whole`: all there is, if the person wants it. */
	readonly give: (whole: boolean) => Promise<Given>;
	/** There is a whole conversation to give. */
	readonly whole?: boolean;
	/** The agent may read it again: its service has a reader for it (`readers.ts`). */
	readonly reads?: boolean;
	/** Puts an answer the agent wrote where the person writes, for them to send. */
	readonly onDraft?: ((text: string) => Promise<void>) | undefined;
	/** Goes up each time the person asks for the box. */
	readonly call?: number;
	/** It is about something new of the same: it begins again, whoever had it. */
	readonly fresh?: boolean;
};
export type Asker = { readonly title: MessageData; readonly Chat: ComponentType<AskerProps> };
export const AskerRegistry = plugin("ram4.inbox").registry<Asker, Asker | undefined>("asker", { version: 1 });
