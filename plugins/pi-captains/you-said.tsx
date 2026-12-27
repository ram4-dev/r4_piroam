// What the owner said in their own chat, as the chat with the flock shows it: as a message of theirs, with what it is
// about, and not the marks its model reads.

import { useMessages } from "@earendil-works/pi-roam/v1/web";
import type { SaidData } from "./you-contract.ts";
import { youMessages } from "./you-messages.ts";

export function OwnerSaidView({ entry }: { readonly entry: { readonly data: SaidData } }) {
	const { t } = useMessages(youMessages);
	const { title, text } = entry.data;
	return (
		<div data-you-owner-said="">
			{title === "" ? null : <small>{t("about", `«${title}»`)}</small>}
			<p style={{ margin: 0, whiteSpace: "pre-wrap", overflowWrap: "anywhere" }}>
				{text === "" ? t("told", "") : text}
			</p>
		</div>
	);
}
