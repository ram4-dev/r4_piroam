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
import { grantNote, isSecret, lastsOf, openedOf, troubleOf } from "./words.ts";

const MODE_WORDS = { read: "addRead", write: "addWrite", port: "addPort" } as const;

export function CageSettings({ held, readOnly }: ThingSettingsProps<typeof Cage>) {
	const { t } = useMessages(messages);
	const now = useWatch(held.can.see?.now);
	const open = readOnly ? undefined : held.can.open;
	const action = useAction(held);
	const [sheet, setSheet] = useState<"add" | "free" | "again">();
	const [what, setWhat] = useState("");
	const [mode, setMode] = useState<Mode>("read");
	const [lasts, setLasts] = useState<Lasts>("hour");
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
						{trouble} {now.trouble.why === "admin" ? "" : t("stopped")}
					</Notice.Detail>
				</Notice.Root>
			)}
			<ErrorLine text={action.error} />
			<RowList>
				<ValueRow description={`${now.on}: ${now.folder}`} label={t("where")} />
				<ValueRow label={t("usedAccounts")} value={accounts.filter(Boolean).join(", ") || t("none")} />
				<ValueRow
					description={now.closes ? now.closed.join(", ") || t("closedNone") : t("cannotClose")}
					label={t("closedPorts")}
				/>
			</RowList>
			<RowHeading>{t("opened")}</RowHeading>
			{now.grants.length === 0 ? <RowNote>{t("openedNone")}</RowNote> : null}
			<RowList>
				{now.grants.map((grant) => (
					<ValueRow
						control={
							open === undefined ? undefined : (
								<Button
									disabled={action.pending}
									hierarchy="secondary"
									onClick={() => action.run((ctx) => open.takeBack({ grant: grant.id }, ctx))}
								>
									{t("takeBack")}
								</Button>
							)
						}
						description={grantNote(grant, now.on, t)}
						key={grant.id}
						label={openedOf(grant.mode, grant.what, t)}
					/>
				))}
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
			</RowList>
			{sheet !== "add" || open === undefined ? null : (
				<RowSheet
					data={{ "data-jaula-add-sheet": "" }}
					Icon={LockIcon}
					line={now.on}
					onClose={() => setSheet(undefined)}
					title={t("add")}
				>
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
									options={LASTS.map((each) => ({ value: each, label: lastsOf(each, now.on, t) }))}
									value={lasts}
								/>
							</RowList>
							{isSecret(what) ? <RowNote>{t("askSecret")}</RowNote> : null}
							<RowNote>{t("addWarning")}</RowNote>
							<ErrorLine text={action.error} />
							<Button
								data-jaula-open=""
								disabled={what.trim() === ""}
								onClick={() =>
									void action.run(async (ctx) => {
										await open.allow({ what: what.trim(), mode, lasts }, ctx);
										setSheet(undefined);
										setWhat("");
									})
								}
								pending={action.pending}
							>
								{t("open")}
							</Button>
						</Stack>
					)}
				</RowSheet>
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
