// What a person reads when an agent asks for something: what, where, why, and for how long to open it.

import { Button, Notice, Stack } from "@earendil-works/elanor-react";
import { idOf, Request } from "@earendil-works/pi-roam/v1";
import {
	ConfirmSheet,
	ErrorLine,
	type RequestFormProps,
	RowNote,
	useAction,
	useHeld,
	useMessages,
	useThing,
	useThings,
} from "@earendil-works/pi-roam/v1/web";
import { useEffect, useState } from "react";
import { Cage, LASTS, type Lasts, type Mode, Opening } from "./contract.ts";
import { messages } from "./messages.ts";
import { isRepo, isSecret, lastsOf } from "./words.ts";

type Input = { readonly what: string; readonly mode: Mode; readonly on: string };
const ASKS = { read: "askRead", write: "askWrite", port: "askPort" } as const;
const NOW = ["now"] as const;
const NOTHING = [] as const;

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

/** What came of a yes, for whoever looks: for how long, or that nothing was opened, as it may have gone before. */
function Outcome({ request, workspace }: Pick<RequestFormProps<Input, unknown>, "request" | "workspace">) {
	const { t } = useMessages(messages);
	const { run } = useAction();
	const [lasts, setLasts] = useState<Lasts>();
	const asked = useHeld(Request, { request }, NOTHING);
	const view = asked.kind === "ready" ? asked.held.can.view : undefined;
	useEffect(() => {
		if (view === undefined) return;
		run(async (ctx) => {
			const { outcome } = (await view.read({}, ctx)) ?? {};
			if (outcome?.kind === "resolved") setLasts((Opening.answerAt(outcome.result) as { lasts: Lasts }).lasts);
		});
	}, [run, view]);
	const cages = useThings(workspace, { kind: Cage });
	const row = cages.kind === "ready" ? cages.rows[0] : undefined;
	const cage = useThing(Cage, workspace, row === undefined ? undefined : idOf(Cage, row), NOW);
	const failed = cage.kind === "ready" && cage.held.data.now.failed.includes(request);
	return failed ? (
		<Notice.Root data-jaula-failed="" live={false} semantic="warning">
			<Notice.Icon />
			<Notice.Title>{t("notOpened")}</Notice.Title>
		</Notice.Root>
	) : lasts === undefined ? null : (
		<RowNote>{t("answered", lastsOf(lasts, t))}</RowNote>
	);
}

export function OpeningForm({
	request,
	workspace,
	input,
	failed,
	status,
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
			{status === "resolved" ? <Outcome request={request} workspace={workspace} /> : null}
			{canAnswer ? (
				<Stack align="stretch" gap="small">
					{LASTS.map((lasts) => (
						<Button
							aria-label={`${t("open")}: ${lastsOf(lasts, t)}`}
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
