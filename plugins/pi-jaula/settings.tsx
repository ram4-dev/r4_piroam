// The one page of the plugin, in Pi's Settings: which machines shut their sessions in, what people opened, and what a
// cage doesn't stop, said there and not only in the README.

import { Button, Notice, Stack } from "@earendil-works/elanor-react";
import type { ThingId, WorkspaceId } from "@earendil-works/pi-roam/v1";
import {
	ConfirmSheet,
	ErrorLine,
	LockIcon,
	RowHeading,
	RowList,
	RowNote,
	RowSheet,
	SwitchRow,
	type ThingSettingsProps,
	useAction,
	useLinks,
	useMessages,
	useWatch,
	ValueRow,
} from "@earendil-works/pi-roam/v1/web";
import { useEffect, useState } from "react";
import type { Jaula, MachineNow } from "./contract.ts";
import { messages } from "./messages.ts";
import { Opened, Whole, Wrapped } from "./opened.tsx";
import { logLine, troubleOf } from "./words.ts";

const HOLES = ["Ports", "Git", "Own", "Keys", "Others", "Repo", "Admin", "Room", "Kernel"] as const;

export function JaulaSettings({ held, readOnly }: ThingSettingsProps<typeof Jaula>) {
	const { t } = useMessages(messages);
	const view = useWatch(held.can.read?.view);
	const edit = readOnly ? undefined : held.can.edit;
	const action = useAction(held);
	const [asking, setAsking] = useState<MachineNow>();
	const [changing, setChanging] = useState<MachineNow>();
	const [chosen, setChosen] = useState<string>();
	const links = useLinks();
	if (view === undefined) return null;
	const { machines, grants, loose, troubled, unknown, log, logged } = view;
	const nameOf = (id: string) => machines.find(({ machine }) => machine === id)?.name ?? id;
	const open = machines.filter(({ on, closesPorts }) => on && !closesPorts).map(({ name }) => name);
	const accountsOf = ({ github, agents }: MachineNow["accounts"]) =>
		[github ? "GitHub" : "", agents ? "Claude Code, Codex…" : ""].filter(Boolean).join(", ") || t("none");
	const accounts = machines.find(({ machine }) => machine === chosen);
	return (
		<Stack align="stretch" data-jaula-settings="" gap="small">
			<RowNote>{t("note")}</RowNote>
			<RowHeading>{t("machines")}</RowHeading>
			{machines.length === 0 ? <RowNote>{t("noMachines")}</RowNote> : null}
			<RowList>
				{machines.map((row) => (
					<SwitchRow
						checked={row.on}
						data={{ "data-jaula-machine": row.machine }}
						description={
							troubleOf(row.trouble, t) ||
							(row.on
								? t("onNote", String(row.sessions))
								: row.sessions > 0
									? t("stillIn", String(row.sessions))
									: t("offNote"))
						}
						disabled={action.pending}
						key={row.machine}
						label={row.name}
						onChange={edit === undefined ? undefined : () => setAsking(row)}
					/>
				))}
				{machines
					.filter(({ on }) => on)
					.map((row) => (
						<ValueRow
							data={{ "data-jaula-accounts": row.machine }}
							key={row.machine}
							description={accountsOf(row.accounts)}
							label={<Whole>{t("accounts", row.name)}</Whole>}
							onChoose={() => setChosen(row.machine)}
						/>
					))}
			</RowList>
			{troubled.length === 0 ? null : (
				<>
					<RowHeading>{t("troubled")}</RowHeading>
					<RowList>
						{troubled.map(({ session, name, cage, trouble }) => (
							<ValueRow
								data={{ "data-jaula-troubled": session }}
								description={
									<Wrapped>
										{t(trouble.why === "admin" ? "canGetOut" : "notMade")}. {troubleOf(trouble, t)}
									</Wrapped>
								}
								href={links.href(
									{ kind: "thing", workspace: session as string as WorkspaceId, thing: cage as ThingId },
									{ kind: "settings" },
								)}
								key={session}
								label={<Whole>{name}</Whole>}
							/>
						))}
					</RowList>
				</>
			)}
			{loose.length === 0 ? null : (
				<>
					<RowHeading>{t("loose")}</RowHeading>
					<RowList>
						{loose.map(({ session, name, who, at }) => (
							<ValueRow
								control={
									edit === undefined ? undefined : (
										<Button
											aria-label={t("shutThis", name)}
											disabled={action.pending}
											hierarchy="secondary"
											onClick={() => action.run((ctx) => edit.shut({ session }, ctx))}
										>
											{t("shut")}
										</Button>
									)
								}
								description={`${t("looseNote", who || t("someone"))} · ${t("moment", at)}`}
								key={session}
								label={<Whole>{name}</Whole>}
							/>
						))}
					</RowList>
					<ErrorLine text={action.error} />
				</>
			)}
			<RowHeading>{t("opened")}</RowHeading>
			<Opened
				grants={grants}
				machineOf={({ machine }) => nameOf(machine)}
				takeBack={edit === undefined ? undefined : ({ id }, ctx) => edit.takeBack({ grant: id }, ctx)}
			/>
			<RowHeading>{t("holes")}</RowHeading>
			<RowNote>{t("holesNote")}</RowNote>
			{unknown.length === 0 ? null : (
				<Notice.Root data-jaula-unknown="" live={false} open semantic="warning">
					<Notice.Icon />
					<Notice.Title>{t("unknown")}</Notice.Title>
					<Notice.Detail>{t("unknownNote", unknown.join(", "))}</Notice.Detail>
				</Notice.Root>
			)}
			<RowList>
				{HOLES.map((hole) => (
					<ValueRow
						data={{ "data-jaula-hole": hole }}
						description={[
							t(`hole${hole}Note`),
							hole === "Ports" && open.length > 0 ? t("holePortsOpen", open.join(", ")) : "",
						]
							.filter(Boolean)
							.join(" ")}
						key={hole}
						label={t(`hole${hole}`)}
					/>
				))}
				<ValueRow description={t("removingNote")} label={t("removing")} />
			</RowList>
			<RowHeading>{t("log")}</RowHeading>
			{log.length === 0 ? <RowNote>{t("logNone")}</RowNote> : null}
			{logged > log.length ? <RowNote>{t("logMore", String(log.length), String(logged))}</RowNote> : null}
			<RowList>
				{log.map((row) => (
					<ValueRow description={<Wrapped>{logLine(row, t)}</Wrapped>} key={row.id} label={t("moment", row.at)} />
				))}
			</RowList>
			{asking === undefined || edit === undefined ? null : (
				<ConfirmSheet
					act={t(asking.on ? "turnOff" : "turnOn")}
					danger={asking.on}
					data={{ "data-jaula-confirm": "" }}
					onClose={() => setAsking(undefined)}
					onConfirm={(ctx) => edit.turn({ machine: asking.machine, on: !asking.on }, ctx)}
					text={t(asking.on ? "confirmOffNote" : "confirmOnNote")}
					title={t(asking.on ? "confirmOff" : "confirmOn", asking.name)}
				>
					{asking.on ? null : <Outside count={edit.outside} machine={asking.machine} />}
				</ConfirmSheet>
			)}
			{changing === undefined || edit === undefined ? null : (
				<ConfirmSheet
					act={t("accountsAct")}
					danger={false}
					data={{ "data-jaula-confirm-accounts": "" }}
					onClose={() => setChanging(undefined)}
					onConfirm={(ctx) => edit.setAccounts({ machine: changing.machine, accounts: changing.accounts }, ctx)}
					text={`${t("accountsAskNote")} ${t("accountsAre", accountsOf(changing.accounts))}`}
					title={t("accountsAsk", changing.name)}
				/>
			)}
			{accounts === undefined ? null : (
				<RowSheet
					data={{ "data-jaula-accounts-sheet": "" }}
					Icon={LockIcon}
					line={accounts.name}
					onClose={() => setChosen(undefined)}
					title={t("usedAccounts")}
				>
					{() => (
						<RowList>
							{(["github", "agents"] as const).map((which) => (
								<SwitchRow
									checked={accounts.accounts[which]}
									data={{ "data-jaula-account": which }}
									description={t(`${which}Note`)}
									disabled={action.pending}
									key={which}
									label={<Whole>{t(which)}</Whole>}
									onChange={
										edit === undefined
											? undefined
											: (on) => {
													setChanging({ ...accounts, accounts: { ...accounts.accounts, [which]: on } });
													setChosen(undefined);
												}
									}
								/>
							))}
						</RowList>
					)}
				</RowSheet>
			)}
		</Stack>
	);
}

/** Said before a machine is turned on: how many of its sessions won't be able to commit where they are. */
function Outside({
	machine,
	count,
}: {
	readonly machine: MachineNow["machine"];
	readonly count: NonNullable<ThingSettingsProps<typeof Jaula>["held"]["can"]["edit"]>["outside"];
}) {
	const { t } = useMessages(messages);
	const { run, error } = useAction();
	const [many, setMany] = useState<number>();
	// biome-ignore lint/correctness/useExhaustiveDependencies: asked once, when the sheet opens.
	useEffect(() => {
		run(async (ctx) => setMany(await count({ machine }, ctx)));
	}, [machine]);
	const found = many ?? (error === undefined ? "looking" : "failed");
	if (found === 0) return null;
	return (
		<div data-jaula-outside={found}>
			<RowNote>
				{found === "looking"
					? t("outsideLooking")
					: found === "failed"
						? t("outsideFailed")
						: found === 1
							? t("outsideOne")
							: t("outsideMany", String(found))}
			</RowNote>
		</div>
	);
}
