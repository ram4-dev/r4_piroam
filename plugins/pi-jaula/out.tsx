// Under a session's composer, once a person let it out of its cage: nothing else in its chat would tell.

import type { SessionId } from "@earendil-works/pi-roam/v1";
import { RowNote, useHeld, useMessages } from "@earendil-works/pi-roam/v1/web";
import type { ComposerButtonProps } from "@earendil-works/pi-roam/v1/web/transcript";
import { Out } from "./contract.ts";
import { messages } from "./messages.ts";

const READ = ["out"] as const;

export function OutPart({ where: { session } }: ComposerButtonProps) {
	return session === undefined ? null : <OutLine session={session} />;
}

function OutLine({ session }: { readonly session: SessionId }) {
	const { t } = useMessages(messages);
	const hold = useHeld(Out, { session }, READ);
	if (hold.kind !== "ready" || !hold.held.data.out) return null;
	return (
		<div data-jaula-out="" aria-live="polite">
			<RowNote>{t("isOut")}</RowNote>
		</div>
	);
}
