// What Mail tells the Inbox besides its rows (needs.web.ts).

import { BACKGROUND_CONTEXT, type ThingId, type WorkspaceId } from "@earendil-works/pi-roam/v1";
import { useHost, useLinks, useMessages } from "@earendil-works/pi-roam/v1/web";
import type { Account, LetterLine } from "./contract.ts";
import { messages } from "./messages.ts";
import type { AnswerWithNeeds, SourceNeed } from "./needs.web.ts";
import { useSendTrouble, useTrouble } from "./parts.tsx";
import { type MailRoute, mailRoute, threadId } from "./route.ts";
import { asksPerson, type Held, needsPerson } from "./use-mail.ts";

type Told = Pick<AnswerWithNeeds, "needs" | "places">;

/** What of the mail needs its person, each with what puts it right; and the ways into its section. */
export function useNeeds(workspace: WorkspaceId, desk: ThingId | undefined, held: Held | undefined): Told {
	const { t } = useMessages(messages);
	const links = useLinks();
	const host = useHost();
	const say = useTrouble();
	const sayWhy = useSendTrouble();
	if (held === undefined || desk === undefined) return {};
	const { letters, mine } = held.data;
	const { read, write } = held.can;
	const { accounts, ready } = mine;
	const to = (route: MailRoute) =>
		links.href({ kind: "thing", workspace, thing: desk }, { kind: "piece", piece: mailRoute.format(route) });
	const asPerson = <T>(fn: Parameters<typeof host.root<T>>[0]) => host.root(fn, BACKGROUND_CONTEXT);
	const nameOf = (account: string) => accounts.find(({ id }) => id === account)?.name ?? "";
	const ofAccount = ({ id, name: who, kind, state, trouble, refused }: Account): SourceNeed[] => [
		...(state === "stopped"
			? [
					{
						...{ id: `account ${id}`, who, says: trouble === undefined ? t("needsYou") : say(trouble, kind) },
						fix: { label: t("again"), href: to({ kind: "accounts", again: id }) },
					},
				]
			: []),
		...(state === "waiting" && trouble !== undefined
			? [
					{
						...{ id: `account ${id}`, who, says: `${say(trouble, kind)} ${t("retrying")}`, quiet: true as const },
						fix: { label: t("retryNow"), run: () => asPerson((ctx) => read!.refresh({}, ctx)) },
					},
				]
			: []),
		...(refused > 0
			? [
					{
						...{ id: `refused ${id}`, who, says: t("refused", who) },
						fix: { label: t("seen"), run: () => asPerson((ctx) => read!.noted({ account: id }, ctx)) },
					},
				]
			: []),
	];
	const ofLetter = (line: LetterLine): SourceNeed => {
		const { id, subject, state, trouble, people, went, from, thread, home } = line;
		const about = `«${subject === "" ? t("noSubject") : subject}»`;
		const of = { id: `letter ${id}`, who: nameOf(line.account) };
		if (!needsPerson(line))
			return {
				...{ ...of, says: `${about}: ${t("wentSwapped", went, from)}` },
				fix: { label: t("seen"), run: () => asPerson((ctx) => write!.noticed({ id }, ctx)) },
			};
		const why = state === "unknown" ? t("maybeGone") : t("didntGo");
		// Where it was being written, as from Mail's own list.
		const there = thread !== "" && accounts.some((each) => each.id === home);
		return {
			...{
				...of,
				says: [`${about}: ${why}`, trouble === undefined ? "" : sayWhy(trouble, people)].join(" ").trim(),
			},
			fix: {
				label: t("seeIt"),
				href: to(there ? { kind: "thread", id: threadId(home, thread) } : { kind: "letter", id }),
			},
		};
	};
	return {
		needs: [...accounts.flatMap(ofAccount), ...letters.filter(asksPerson).map(ofLetter)],
		places: [
			...(accounts.length === 0 ? [] : [{ id: "folders", name: t("placeFolders"), href: to({ kind: "list" }) }]),
			{
				id: "accounts",
				name: t(ready && accounts.length === 0 ? "placeFirst" : "placeAccounts"),
				href: to({ kind: "accounts" }),
			},
		],
	};
}
