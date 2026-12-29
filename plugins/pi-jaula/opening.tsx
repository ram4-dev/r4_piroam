// What a person reads when an agent asks for something: what, where, why, and for how long to open it.

import { Button, Notice, Stack } from "@earendil-works/elanor-react";
import { type RequestFormProps, RowNote, useMessages } from "@earendil-works/pi-roam/v1/web";
import { LASTS, type Lasts, type Mode } from "./contract.ts";
import { messages } from "./messages.ts";
import { isSecret, lastsOf } from "./words.ts";

type Input = { readonly what: string; readonly mode: Mode; readonly on: string };
const ASKS = { read: "askRead", write: "askWrite", port: "askPort" } as const;

export function OpeningLine({ input }: { readonly input: Input }) {
	const { t } = useMessages(messages);
	return `${t(ASKS[input.mode])} ${input.what}`;
}

export function OpeningForm({
	input,
	compact,
	canAnswer,
	pending,
	answer,
	decline,
}: RequestFormProps<Input, { lasts: Lasts }>) {
	const { t } = useMessages(messages);
	const { what, mode, on } = input;
	return (
		<Stack align="stretch" data-jaula-ask="" gap="small">
			<span>
				{t(ASKS[mode])} <code style={{ overflowWrap: "anywhere" }}>{what}</code>
			</span>
			<RowNote>{t("askOn", on)}</RowNote>
			{mode !== "port" && isSecret(what) ? (
				<Notice.Root live={false} semantic="warning">
					<Notice.Icon />
					<Notice.Trigger>{t("askSecret")}</Notice.Trigger>
				</Notice.Root>
			) : null}
			{compact ? null : <RowNote>{t("addWarning")}</RowNote>}
			{canAnswer ? (
				<Stack align="stretch" gap="xSmall">
					{LASTS.map((lasts) => (
						<Button
							data-jaula-lasts={lasts}
							disabled={pending}
							hierarchy="secondary"
							key={lasts}
							onClick={() => void answer({ lasts })}
						>
							{lastsOf(lasts, on, t)}
						</Button>
					))}
					<Button data-jaula-no="" disabled={pending} hierarchy="tertiary" onClick={() => void decline("")}>
						{t("no")}
					</Button>
				</Stack>
			) : null}
		</Stack>
	);
}
