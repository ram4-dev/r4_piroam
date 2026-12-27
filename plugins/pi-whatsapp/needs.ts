// What WhatsApp tells the Inbox besides its rows (needs.web.ts).

import { BACKGROUND_CONTEXT, type Context, type ThingId, type WorkspaceId } from "@earendil-works/pi-roam/v1";
import { useHost, useLinks, useMessages } from "@earendil-works/pi-roam/v1/web";
import type { Line } from "./contract.ts";
import { messages } from "./messages.ts";
import type { AnswerWithNeeds, SourceNeed } from "./needs.web.ts";
import { type ChatRoute, chatRoute } from "./route.ts";
import { RETRIED, useTrouble } from "./use-desk.ts";

type Told = Pick<AnswerWithNeeds, "needs" | "places">;

/** What the phone needs of its person, with what puts it right; and the ways into the section. */
export function useNeeds(
	workspace: WorkspaceId,
	desk: ThingId | undefined,
	line: Line | undefined,
	again: ((ctx: Context) => Promise<unknown>) | undefined,
): Told {
	const { t } = useMessages(messages);
	const links = useLinks();
	const host = useHost();
	const say = useTrouble();
	if (line === undefined || desk === undefined) return {};
	const { state, trouble, phone: who } = line;
	const to = (route: ChatRoute) =>
		links.href({ kind: "thing", workspace, thing: desk }, { kind: "piece", piece: chatRoute.format(route) });
	const phone = { id: "phone", name: t(state === "off" ? "linkTitle" : "settings"), href: to({ kind: "phone" }) };
	const retry = { label: t("retry"), run: async () => again && host.root(again, BACKGROUND_CONTEXT) };
	const needs: SourceNeed[] =
		state === "stopped"
			? [
					{
						...{ id: "phone", who, says: trouble === undefined ? t("needsYou") : say(trouble) },
						fix:
							trouble !== undefined && RETRIED.has(trouble)
								? retry
								: { label: t("linkAgain"), href: phone.href },
					},
				]
			: state === "waiting"
				? [{ id: "phone", who, says: t("tNetwork"), quiet: true, fix: retry }]
				: [];
	const linked = ["on", "waiting", "connecting"].includes(state);
	return {
		needs,
		places: [...(linked ? [{ id: "chats", name: t("placeChats"), href: to({ kind: "list" }) }] : []), phone],
	};
}
