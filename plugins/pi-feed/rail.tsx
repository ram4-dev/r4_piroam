// The bar's one entry: it opens the feed and says how many posts came since the person last looked.

import type { IdOf, ThingId, WorkspaceId } from "@earendil-works/pi-roam/v1";
import { useLinks, useMessages, useThing } from "@earendil-works/pi-roam/v1/web";
import type { CodingRailSection, RailModel, RailRow } from "@earendil-works/pi-roam/v1/web/coding";
import { useEffect, useMemo } from "react";
import { DeskKind } from "./contract.ts";
import { FeedIcon } from "./feed-icon.tsx";
import { messages } from "./messages.ts";
import { feedPlugin } from "./plugin.ts";
import styles from "./rail.module.css";
import { useSeenEntry } from "./seen-entry.ts";

type Props = { readonly root: WorkspaceId; readonly model: RailModel };
const MINE = ["mine"] as const;

function RailSection({ root, model }: Props) {
	const seen = useSeenEntry(root);
	return seen === null ? null : (
		<Entry desk={seen.desk} model={model} onSeen={seen.setSeen} root={root} was={seen.fresh} />
	);
}
type EntryProps = Props & {
	readonly desk: ThingId;
	/** How many there were when it was last seen: shown until the desk says. */
	readonly was: number;
	readonly onSeen: (seen: { readonly desk: ThingId; readonly fresh: number }) => void;
};
function Entry({ root, desk, model, was, onSeen }: EntryProps) {
	const { t } = useMessages(messages);
	const links = useLinks();
	const hold = useThing(DeskKind, root, desk as IdOf<typeof DeskKind>, MINE);
	/** The desk as a row of the bar would be: how the bar knows what the main area shows. */
	const row = useMemo<RailRow>(
		() => ({
			...{ kind: "thing", workspace: root, thing: desk, thingKind: DeskKind.name, name: "", from: null },
			...{ letIn: true, shares: false, places: false, fixed: true, kept: false, hidden: false, path: [root] },
		}),
		[root, desk],
	);
	const current = model.state.useSelected(row);
	const ready = hold.kind === "ready" && hold.held.data.mine.ready;
	const fresh = hold.kind === "ready" && ready ? hold.held.data.mine.fresh : was;
	useEffect(() => {
		if (ready) onSeen({ desk, fresh });
	}, [ready, desk, fresh, onSeen]);
	return (
		<div className={styles.entry} data-current={current ? "" : undefined} data-feed-rail="">
			<a
				aria-current={current ? "page" : undefined}
				className={styles.entryLink}
				data-feed-open=""
				href={links.href({ kind: "thing", workspace: root, thing: desk })}
			>
				<span className={styles.entryIcon}>
					<FeedIcon />
				</span>
				<span className={styles.entryName}>{t("feed")}</span>
				{fresh === 0 ? null : (
					<span aria-label={t("freshCount", fresh)} className={styles.count} data-feed-fresh={fresh} role="img">
						{fresh > 99 ? "99+" : fresh}
					</span>
				)}
			</a>
		</div>
	);
}

/** After Mail (14), before Automations (16). */
export const RAIL_SECTION: CodingRailSection = {
	slot: "body",
	part: feedPlugin.id("feed"),
	order: 15,
	component: RailSection,
};
