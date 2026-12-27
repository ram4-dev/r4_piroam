// What of a service's own needs the person (needs.web.ts): how many, how each is told, and the ways into its section.

import { Notice } from "@earendil-works/elanor-react";
import type { WorkspaceId } from "@earendil-works/pi-roam/v1";
import { ErrorLine, useAction, useMessages } from "@earendil-works/pi-roam/v1/web";
import type { Answers, Service } from "./feeds.tsx";
import { Home } from "./home.tsx";
import styles from "./inbox.module.css";
import { messages } from "./messages.ts";
import type { AnswerWithNeeds, SourceNeed } from "./needs.web.ts";
import type { SourceAnswer } from "./source.web.ts";

/** What of a service's own needs the person. One of before only says that something does: `undefined`, what it says of it. */
export function needsOf(answer: SourceAnswer | undefined): readonly (SourceNeed | undefined)[] {
	const { needs, state } = (answer ?? {}) as Partial<AnswerWithNeeds>;
	return needs ?? (state === "stopped" ? [undefined] : []);
}
/** How many of those: not what a service tries again by itself. */
export const needing = (answers: Answers): number =>
	Object.values(answers).reduce((sum, each) => sum + needsOf(each).filter((need) => need?.quiet !== true).length, 0);

/** What of a service needs the person: which account, what happened, and what puts it right. */
export function Need({
	service,
	need,
	workspace,
}: {
	service: Service;
	need: SourceNeed | undefined;
	workspace: WorkspaceId;
}) {
	const { t } = useMessages(messages);
	const action = useAction();
	const { id, title, desk } = service;
	const { who = "", says = t("stopped", title), fix } = need ?? {};
	return (
		<Notice.Root
			className={styles.need}
			data-inbox-need={need?.id ?? ""}
			data-inbox-trouble={id}
			data-quiet={need?.quiet ? "" : undefined}
			live={false}
			semantic="warning"
		>
			<Notice.Icon />
			<Notice.Title>
				<b>{[title, who].filter(Boolean).join(" · ")}</b>
				{`: ${says}`}
				<ErrorLine text={action.error} />
			</Notice.Title>
			<Notice.Actions>
				{fix === undefined ? (
					desk === undefined ? null : (
						<Home desk={desk} title={title} workspace={workspace} />
					)
				) : fix.href === undefined ? (
					<Notice.Action data-inbox-fix="" disabled={action.pending} onClick={() => action.run(() => fix.run!())}>
						{fix.label}
					</Notice.Action>
				) : (
					<Notice.Action
						data-inbox-fix=""
						nativeButton={false}
						render={
							// biome-ignore lint/a11y/useAnchorContent: its words are the action's.
							<a href={fix.href} />
						}
					>
						{fix.label}
					</Notice.Action>
				)}
			</Notice.Actions>
		</Notice.Root>
	);
}

/** Where what isn't in the list is: the other folders, the accounts, the phone. */
export function Places({
	services,
	answers,
	workspace,
}: {
	services: readonly Service[];
	answers: Answers;
	workspace: WorkspaceId;
}) {
	const { t } = useMessages(messages);
	return (
		<nav aria-label={t("places")} className={styles.places} data-inbox-ways="">
			{services.map(({ id, title, desk, source: { Icon } }) => {
				const { places } = (answers[id] ?? {}) as Partial<AnswerWithNeeds>;
				return desk === undefined ? null : (
					<div key={id}>
						<span className={styles.placesOf}>
							<Icon />
							{title}
						</span>
						{places === undefined ? (
							<Home desk={desk} title={title} workspace={workspace} />
						) : (
							places.map(({ id: place, name, href }) => (
								<a className={styles.link} data-inbox-way={`${id} ${place}`} href={href} key={place}>
									{name}
								</a>
							))
						)}
					</div>
				);
			})}
		</nav>
	);
}
