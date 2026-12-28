// The sites the person pinned, together at the top of the bar. Each is Pi's own row, with its menu, and the only one of
// that site: the list of the place it lives in leaves it out while it is pinned.
import type { WorkspaceId } from "@earendil-works/pi-roam/v1";
import { SessionWorkspace } from "@earendil-works/pi-roam/v1/sessions";
import { locatedThing, PublicIcon, useHeld, useLocate, useThing } from "@earendil-works/pi-roam/v1/web";
import {
	type CodingRailRow,
	type CodingRailSection,
	type RailModel,
	type RailRow,
	RailRowView,
} from "@earendil-works/pi-roam/v1/web/coding";
import { useLayoutEffect, useMemo } from "react";
import { Pins, type SiteId, SiteKind } from "./contract.ts";
import { webPlugin } from "./plugin.ts";
import styles from "./web.module.css";

const NO_PARAMS = {};
const PINS = ["pins"] as const;
const SITE = ["site"] as const;

/** The site's own icon in any row of the bar: what its owner wrote, or the globe. */
function RowIcon({ row }: { readonly row: RailRow }) {
	return row.kind === "thing" ? <Icon site={row.thing as SiteId} workspace={row.workspace} /> : null;
}
function Icon({ workspace, site }: { readonly workspace: WorkspaceId; readonly site: SiteId }) {
	const hold = useThing(SiteKind, workspace, site, SITE);
	const icon = hold.kind === "ready" ? hold.held.data.site.icon : "";
	return icon === "" ? (
		<PublicIcon />
	) : (
		<span
			aria-hidden="true"
			className={styles.icon}
			data-letters={/^[\p{L}\p{N}]/u.test(icon) ? "" : undefined}
			data-web-icon=""
		>
			{icon}
		</span>
	);
}
export const SITE_ROW: CodingRailRow = { kind: SiteKind.name, icon: RowIcon };

function RailSection({ model }: { readonly root: WorkspaceId; readonly model: RailModel }) {
	const hold = useHeld(Pins, NO_PARAMS, PINS);
	if (hold.kind !== "ready" || hold.held.data.pins.length === 0) return null;
	return (
		<ul className={styles.pinned} data-web-pinned="">
			{hold.held.data.pins.map(({ workspace, site }) => (
				<Entry key={site} model={model} site={site} workspace={workspace} />
			))}
		</ul>
	);
}

type Props = { readonly workspace: WorkspaceId; readonly site: SiteId; readonly model: RailModel };
function Entry({ workspace, site, model }: Props) {
	const located = useLocate(useMemo(() => ({ kind: "thing", workspace, thing: site }) as const, [workspace, site]));
	const row = useMemo<RailRow | undefined>(() => {
		const thing = locatedThing(located);
		// Gone, or no longer theirs.
		if (located.kind !== "ready" || thing === undefined) return undefined;
		const { name, from, letIn, shares, places, fixed, hidden } = thing;
		const path = located.path.map((each) => each.workspace);
		return {
			...{ kind: "thing", workspace, thing: site, thingKind: SiteKind.name, name, from },
			...{ letIn, shares, places, fixed, kept: thing.kept !== null, hidden, path },
			...(located.path.at(-1)?.kind === SessionWorkspace.name ? { inSession: true as const } : {}),
		};
	}, [located, workspace, site]);
	if (row === undefined) return null;
	return (
		<li data-web-rail={site}>
			<LeftOut site={site} />
			<RailRowView model={model} row={row} />
		</li>
	);
}

/** Leaves the site out of the list of its place. Pi has no way to say it, so its row there is only not drawn. */
function LeftOut({ site }: { readonly site: SiteId }) {
	useLayoutEffect(() => {
		const sheet = new CSSStyleSheet();
		sheet.replaceSync(`[data-coding-places] [data-coding-item="${CSS.escape(site)}"] { display: none; }`);
		document.adoptedStyleSheets.push(sheet);
		return () => {
			document.adoptedStyleSheets = document.adoptedStyleSheets.filter((each) => each !== sheet);
		};
	}, [site]);
	return null;
}

/** After Feed (15) and Automations (16), before Places (50). */
export const RAIL_SECTION: CodingRailSection = {
	slot: "body",
	part: webPlugin.id("pinned"),
	order: 18,
	component: RailSection,
};
