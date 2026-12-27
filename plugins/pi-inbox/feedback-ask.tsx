// Whether it was right, asked in the notice that says that it is done with; and the other mistake, said where one reads.

import { Button } from "@earendil-works/elanor-react";
import { useMessages } from "@earendil-works/pi-roam/v1/web";
import { feedbackMessages } from "./feedback.messages.ts";
import styles from "./feedback.module.css";
import { PriorityHighIcon } from "./icons.tsx";

export function WasIt({ onAnswer }: { readonly onAnswer: (important: boolean) => void }) {
	const { t } = useMessages(feedbackMessages);
	return (
		<fieldset aria-label={t("asked")} className={styles.asked} data-inbox-asked="">
			<span>{t("asked")}</span>
			{([true, false] as const).map((important) => (
				<Button
					data-inbox-answer={important ? "yes" : "no"}
					density="compact"
					hierarchy="secondary"
					key={String(important)}
					onClick={() => onAnswer(important)}
				>
					{t(important ? "yes" : "no")}
				</Button>
			))}
		</fieldset>
	);
}
/** Under a conversation that nobody marked. */
export function Missed({ onPress }: { readonly onPress: () => void }) {
	const { t } = useMessages(feedbackMessages);
	return (
		<div className={styles.missed}>
			<Button data-inbox-missed="" density="compact" hierarchy="tertiary" onClick={onPress}>
				<PriorityHighIcon />
				{t("missed")}
			</Button>
		</div>
	);
}
