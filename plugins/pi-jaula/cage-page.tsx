// A session's cage, in the session's Settings: where it writes, what was opened to it, and letting it out.

import { Button, Notice, Stack } from "@earendil-works/elanor-react";
import {
	ActionRow,
	ConfirmSheet,
	ErrorLine,
	InputRow,
	LockIcon,
	PickRow,
	RowHeading,
	RowList,
	RowNote,
	RowSheet,
	type ThingSettingsProps,
	useAction,
	useMessages,
	useWatch,
	ValueRow,
} from "@earendil-works/pi-roam/v1/web";
import { useState } from "react";
import { type Cage, LASTS, type Lasts, MODES, type Mode } from "./contract.ts";
import { messages } from "./messages.ts";
import { Opened, Wrapped } from "./opened.tsx";
import { isSecret, lastsOf, troubleOf } from "./words.ts";

const MODE_WORDS = { read: "addRead", write: "addWrite", port: "addPort" } as const;

export function CageSettings({ held, readOnly }: ThingSettingsProps<typeof Cage>) {
	const { t } = useMessages(messages);
	const now = useWatch(held.can.see?.now);
	const open = readOnly ? undefined : held.can.open;
	const [sheet, setSheet] = useState<"add" | "free" | "again">();
	if (now === undefined) return null;
	const trouble = troubleOf(now.trouble, t);
	const accounts = [now.accounts.github ? "GitHub" : "", now.accounts.agents ? "Claude Code, Codex…" : ""];
	return (
		<Stack align="stretch" data-jaula-cage="" gap="small">
			{trouble === "" ? null : (
				<Notice.Root data-jaula-trouble={now.trouble.why} live={false} semantic="warning">
					<Notice.Icon />
					<Notice.Trigger>{t(now.trouble.why === "admin" ? "canGetOut" : "notMade")}</Notice.Trigger>
					<Notice.Detail>
						<Wrapped>{trouble}</Wrapped> {now.trouble.why === "admin" ? "" : t("stopped")}
					</Notice.Detail>
				</Notice.Root>
			)}
			<RowList>
				<ValueRow description={<Wrapped>{`${now.on}: ${now.folder}`}</Wrapped>} label={t("where")} />
				<ValueRow label={t("usedAccounts")} value={accounts.filter(Boolean).join(", ") || t("none")} />
				<ValueRow
					description={now.closes ? now.closed.join(", ") || t("closedNone") : t("cannotClose")}
					label={t("closedPorts")}
				/>
			</RowList>
			<RowHeading>{t("opened")}</RowHeading>
			<Opened
				grants={now.grants}
				machineOf={() => now.on}
				takeBack={open === undefined ? undefined : ({ id }, ctx) => open.takeBack({ grant: id }, ctx)}
			>
				{open === undefined ? null : (
					<>
						<ActionRow data={{ "data-jaula-add": "" }} label={t("add")} onChoose={() => setSheet("add")} />
						<ActionRow label={t("again")} onChoose={() => setSheet("again")} />
						<ActionRow
							danger
							data={{ "data-jaula-free": "" }}
							label={t("letOut")}
							onChoose={() => setSheet("free")}
						/>
					</>
				)}
			</Opened>
			{sheet !== "add" || open === undefined ? null : (
				<AddSheet allow={open.allow} on={now.on} onClose={() => setSheet(undefined)} />
			)}
			{open === undefined || (sheet !== "free" && sheet !== "again") ? null : (
				<ConfirmSheet
					act={t(sheet === "free" ? "letOut" : "again")}
					danger={sheet === "free"}
					data={{ "data-jaula-confirm": "" }}
					onClose={() => setSheet(undefined)}
					onConfirm={(ctx) => (sheet === "free" ? open.free({}, ctx) : open.again({}, ctx))}
					text={t(sheet === "free" ? "letOutNote" : "againNote")}
					title={sheet === "free" ? t("letOutSure") : t("again")}
				/>
			)}
		</Stack>
	);
}

/** Its words and its refusal are its own: they go with it. */
function AddSheet({
	allow,
	on,
	onClose,
}: {
	readonly allow: NonNullable<ThingSettingsProps<typeof Cage>["held"]["can"]["open"]>["allow"];
	readonly on: string;
	readonly onClose: () => void;
}) {
	const { t } = useMessages(messages);
	const action = useAction();
	const [what, setWhat] = useState("");
	const [mode, setMode] = useState<Mode>("read");
	const [lasts, setLasts] = useState<Lasts>("hour");
	const isPort = mode !== "port" && /^\d+$/.test(what.trim());
	return (
		<RowSheet data={{ "data-jaula-add-sheet": "" }} Icon={LockIcon} line={on} onClose={onClose} title={t("add")}>
			{() => (
				<Stack align="stretch" gap="small">
					<RowList>
						<InputRow
							autoFocus
							data={{ "data-jaula-what": "" }}
							label={t("addWhat")}
							onChange={setWhat}
							placeholder={mode === "port" ? "5432" : t("addHint")}
							value={what}
						/>
						<PickRow
							data={{ "data-jaula-mode": "" }}
							label={t("addHow")}
							onPick={(next) => setMode(next)}
							options={MODES.map((each) => ({ value: each, label: t(MODE_WORDS[each]) }))}
							value={mode}
						/>
						<PickRow
							data={{ "data-jaula-for": "" }}
							label={t("addFor")}
							onPick={(next) => setLasts(next)}
							options={LASTS.map((each) => ({ value: each, label: lastsOf(each, on, t) }))}
							value={lasts}
						/>
					</RowList>
					{isPort ? <RowNote>{t("isPort", what.trim())}</RowNote> : null}
					{isSecret(what) ? <RowNote>{t("askSecret")}</RowNote> : null}
					<RowNote>{t("addWarning")}</RowNote>
					<ErrorLine text={action.error} />
					<Button
						data-jaula-open=""
						disabled={what.trim() === "" || isPort}
						onClick={() =>
							void action.run(async (ctx) => {
								await allow({ what: what.trim(), mode, lasts }, ctx);
								onClose();
							})
						}
						pending={action.pending}
					>
						{t("open")}
					</Button>
				</Stack>
			)}
		</RowSheet>
	);
}
