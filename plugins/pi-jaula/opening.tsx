// What a person reads when an agent asks for something: what, where, why, and for how long to open it.

import { Button, Notice, Stack } from "@earendil-works/elanor-react";
import { idOf } from "@earendil-works/pi-roam/v1";
import {
	ConfirmSheet,
	ErrorLine,
	type RequestFormProps,
	RowNote,
	useMessages,
	useThing,
	useThings,
} from "@earendil-works/pi-roam/v1/web";
import { useState } from "react";
import { Cage, LASTS, type Lasts, type Mode } from "./contract.ts";
import { messages } from "./messages.ts";
import { isRepo, isSecret, lastsOf } from "./words.ts";

type Input = { readonly what: string; readonly mode: Mode; readonly on: string };
const ASKS = { read: "askRead", write: "askWrite", port: "askPort" } as const;
const NOW = ["now"] as const;

export function OpeningLine({ input }: { readonly input: Input }) {
	const { t } = useMessages(messages);
	return `${t(ASKS[input.mode])} ${input.what}`;
}

export function WarnNotice({ says }: { readonly says: "askSecret" | "askRepo" }) {
	const { t } = useMessages(messages);
	return (
		<Notice.Root data-jaula-warning={says} live={false} semantic="warning">
			<Notice.Icon />
			<Notice.Title>{t(says)}</Notice.Title>
		</Notice.Root>
	);
}

/** What came of a yes: what was allowed may have gone before it was opened. */
function Outcome({
	request,
	workspace,
	line,
}: Pick<RequestFormProps<Input, unknown>, "request" | "workspace"> & { readonly line: string }) {
	const { t } = useMessages(messages);
	const cages = useThings(workspace, { kind: Cage });
	const row = cages.kind === "ready" ? cages.rows[0] : undefined;
	const cage = useThing(Cage, workspace, row === undefined ? undefined : idOf(Cage, row), NOW);
	const failed = cage.kind === "ready" && cage.held.data.now.failed.includes(request);
	return failed ? (
		<Notice.Root data-jaula-failed="" live={false} semantic="warning">
			<Notice.Icon />
			<Notice.Title>{t("notOpened")}</Notice.Title>
		</Notice.Root>
	) : (
		<RowNote>{line}</RowNote>
	);
}

export function OpeningForm({
	request,
	workspace,
	input,
	failed,
	mine,
	canAnswer,
	pending,
	answer,
	decline,
}: RequestFormProps<Input, { lasts: Lasts }>) {
	const { t } = useMessages(messages);
	const { what, mode, on } = input;
	const [wide, setWide] = useState(false);
	return (
		<Stack align="stretch" data-jaula-ask="" gap="small">
			<RowNote>{t("askOn", on)}</RowNote>
			{mode !== "port" && isSecret(what) ? <WarnNotice says="askSecret" /> : null}
			{mode === "write" && isRepo(what) ? <WarnNotice says="askRepo" /> : null}
			{canAnswer ? <RowNote>{t("askWarning")}</RowNote> : null}
			{failed ? <ErrorLine text={t("notSaved")} /> : null}
			{!canAnswer && mine ? (
				<Outcome line={t("answered", lastsOf(mine.lasts, t))} request={request} workspace={workspace} />
			) : null}
			{canAnswer ? (
				<Stack align="stretch" gap="small">
					{LASTS.map((lasts) => (
						<Button
							data-jaula-lasts={lasts}
							disabled={pending}
							hierarchy={lasts === "machine" ? "tertiary" : "secondary"}
							key={lasts}
							onClick={() => (lasts === "machine" ? setWide(true) : void answer({ lasts }))}
						>
							{lastsOf(lasts, t)}
						</Button>
					))}
					<Button data-jaula-no="" disabled={pending} hierarchy="secondary" onClick={() => void decline("")}>
						{t("no")}
					</Button>
					{wide ? (
						<ConfirmSheet
							act={t("open")}
							data={{ "data-jaula-confirm-wide": "" }}
							onClose={() => setWide(false)}
							onConfirm={(ctx) => answer({ lasts: "machine" }, ctx)}
							text={t("addWarningAll")}
							title={t("machineSure", on)}
						/>
					) : null}
				</Stack>
			) : null}
		</Stack>
	);
}
