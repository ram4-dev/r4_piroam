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
import { readOnlyRepo } from "./notice.ts";
import { Opened, Wrapped } from "./opened.tsx";
import { WarnNotice } from "./opening.tsx";
import { isRepo, isSecret, lastsOf, troubleOf } from "./words.ts";

const MODE_WORDS = { read: "addRead", write: "addWrite", port: "addPort" } as const;

export function CageSettings({ held, readOnly }: ThingSettingsProps<typeof Cage>) {
	const { t } = useMessages(messages);
	const now = useWatch(held.can.see?.now);
	const open = readOnly ? undefined : held.can.open;
	const [sheet, setSheet] = useState<"add" | "free" | "again">();
	const [again, setAgain] = useState(false);
	if (now === undefined) return null;
	const trouble = troubleOf(now.trouble, t);
	const repo = readOnlyRepo(now);
	const accounts = [now.accounts.github ? "GitHub" : "", now.accounts.agents ? "Claude Code, Codex…" : ""];
	return (
		<Stack align="stretch" data-jaula-cage="" gap="small">
			{trouble === "" ? null : (
				<Notice.Root data-jaula-trouble={now.trouble.why} live={false} open semantic="warning">
					<Notice.Icon />
					<Notice.Title>{t(now.trouble.why === "admin" ? "canGetOut" : "notMade")}</Notice.Title>
					<Notice.Detail>
						<Wrapped>{trouble}</Wrapped> {now.trouble.why === "admin" ? "" : t("stopped")}
					</Notice.Detail>
				</Notice.Root>
			)}
			{repo === undefined ? null : (
				<Notice.Root data-jaula-no-commit="" live={false} open semantic="warning">
					<Notice.Icon />
					<Notice.Title>{t("noCommit")}</Notice.Title>
					<Notice.Detail>
						<Wrapped>{t("noCommitNote", repo)}</Wrapped>
					</Notice.Detail>
				</Notice.Root>
			)}
			<RowList>
				<ValueRow description={<Wrapped>{`${now.on}: ${now.folder}`}</Wrapped>} label={t("where")} />
				<ValueRow label={t("usedAccounts")} value={accounts.filter(Boolean).join(", ") || t("none")} />
				<ValueRow
					description={
						!now.closes
							? t("cannotClose")
							: now.seen
								? now.closed.join(", ") || t("closedNone")
								: t("closedUnknown")
					}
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
						<ActionRow data={{ "data-jaula-remake": "" }} label={t("again")} onChoose={() => setSheet("again")} />
						<ActionRow
							danger
							data={{ "data-jaula-free": "" }}
							label={t("letOut")}
							onChoose={() => setSheet("free")}
						/>
					</>
				)}
			</Opened>
			{/* Beside what was pressed: on a phone, the top is out of sight. */}
			{again && trouble === "" ? (
				<Notice.Root data-jaula-again="" semantic="information">
					<Notice.Icon />
					<Notice.Title>{t("againDone")}</Notice.Title>
				</Notice.Root>
			) : null}
			{sheet !== "add" || open === undefined ? null : (
				<AddSheet allow={open.allow} on={now.on} onClose={() => setSheet(undefined)} />
			)}
			{open === undefined || (sheet !== "free" && sheet !== "again") ? null : (
				<ConfirmSheet
					act={t(sheet === "free" ? "letOut" : "again")}
					danger={sheet === "free"}
					data={{ "data-jaula-confirm": "" }}
					onClose={() => setSheet(undefined)}
					onConfirm={async (ctx) => {
						setAgain(false);
						if (sheet === "free") return void (await open.free({}, ctx));
						await open.again({}, ctx);
						setAgain(true);
					}}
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
	/** What was refused: once it is changed, the refusal is about something else. */
	const [refused, setRefused] = useState("");
	const [mode, setMode] = useState<Mode>("read");
	const [lasts, setLasts] = useState<Lasts>("hour");
	const isPort = mode !== "port" && /^\d+$/.test(what.trim());
	const go = () => {
		if (what.trim() === "" || isPort || action.pending) return;
		setRefused(`${mode} ${what}`);
		void action.run(async (ctx) => {
			await allow({ what: what.trim(), mode, lasts }, ctx);
			onClose();
		});
	};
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
							onSubmit={go}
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
							options={LASTS.map((each) => ({ value: each, label: lastsOf(each, t) }))}
							value={lasts}
						/>
					</RowList>
					{what.length > 18 ? (
						<RowNote>
							<Wrapped>{what}</Wrapped>
						</RowNote>
					) : null}
					{isPort ? <RowNote>{t("isPort", what.trim())}</RowNote> : null}
					{mode !== "port" && isSecret(what) ? <WarnNotice says="askSecret" /> : null}
					{mode === "write" && isRepo(what) ? <WarnNotice says="askRepo" /> : null}
					<RowNote>{t(lasts === "machine" ? "addWarningAll" : "addWarning")}</RowNote>
					<ErrorLine text={refused === `${mode} ${what}` ? action.error : undefined} />
					<Button data-jaula-open="" disabled={what.trim() === "" || isPort} onClick={go} pending={action.pending}>
						{t("open")}
					</Button>
				</Stack>
			)}
		</RowSheet>
	);
}
