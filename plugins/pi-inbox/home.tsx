import type { ThingId, WorkspaceId } from "@earendil-works/pi-roam/v1";
import { useLinks, useMessages } from "@earendil-works/pi-roam/v1/web";
import styles from "./inbox.module.css";
import { messages } from "./messages.ts";

/** A service's own section: its settings, and all that isn't in this list. */
export function Home({ workspace, desk, title }: { workspace: WorkspaceId; desk: ThingId; title: string }) {
	const { t } = useMessages(messages);
	const links = useLinks();
	return (
		<a className={styles.link} data-inbox-home={title} href={links.href({ kind: "thing", workspace, thing: desk })}>
			{t("open", title)}
		</a>
	);
}
