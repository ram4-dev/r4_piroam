// The sites the person pinned, each a row of the bar with its own icon.

import type { WorkspaceId } from "@earendil-works/pi-roam/v1";
import { locatedThing, useHeld, useLinks, useLocate, useThing } from "@earendil-works/pi-roam/v1/web";
import type { CodingRailSection, RailModel, RailRow } from "@earendil-works/pi-roam/v1/web/coding";
import { useMemo } from "react";
import { Pins, type SiteId, SiteKind } from "./contract.ts";
import { SiteIcon } from "./icon.tsx";
import { webPlugin } from "./plugin.ts";
import styles from "./web.module.css";

const NO_PARAMS = {};
const PINS = ["pins"] as const;
const SITE = ["site"] as const;

function RailSection({ model }: { readonly root: WorkspaceId; readonly model: RailModel }) {
	const hold = useHeld(Pins, NO_PARAMS, PINS);
	if (hold.kind !== "ready") return null;
	return hold.held.data.pins.map(({ workspace, site }) => (
		<Entry key={site} model={model} site={site} workspace={workspace} />
	));
}

type Props = { readonly workspace: WorkspaceId; readonly site: SiteId; readonly model: RailModel };
function Entry({ workspace, site, model }: Props) {
	const links = useLinks();
	const target = useMemo(() => ({ kind: "thing", workspace, thing: site }) as const, [workspace, site]);
	const located = useLocate(target);
	const hold = useThing(SiteKind, workspace, site, SITE);
	const row = useMemo<RailRow>(
		() => ({
			...{ kind: "thing", workspace, thing: site, thingKind: SiteKind.name, name: "", from: null },
			...{ letIn: true, shares: false, places: false, fixed: true, kept: false, hidden: false, path: [workspace] },
		}),
		[workspace, site],
	);
	const current = model.state.useSelected(row);
	// Gone, or no longer theirs: no row.
	if (located.kind !== "ready" || hold.kind !== "ready") return null;
	return (
		<div className={styles.entry} data-current={current ? "" : undefined} data-web-rail={site}>
			<a aria-current={current ? "page" : undefined} className={styles.entryLink} href={links.href(target)}>
				<SiteIcon icon={hold.held.data.site.icon} />
				<span className={styles.entryName}>{locatedThing(located)?.name}</span>
			</a>
		</div>
	);
}

/** After Feed (15) and Automations (16), before Places (50). */
export const RAIL_SECTION: CodingRailSection = {
	slot: "body",
	part: webPlugin.id("pinned"),
	order: 18,
	component: RailSection,
};
