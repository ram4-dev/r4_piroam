// The one page of the plugin, in Pi's Settings: which machines shut their sessions in, what people opened, and what a
// cage doesn't stop, said there and not only in the README.

import { Button, Notice, Stack } from "@earendil-works/elanor-react";
import type { WorkspaceId } from "@earendil-works/pi-roam/v1";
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
import { useState } from "react";
import type { EmptiedRepo, Jaula, MachineNow } from "./contract.ts";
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
	const [chosen, setChosen] = useState<string>();
	const [repo, setRepo] = useState<EmptiedRepo & { how: "restore" | "discard" }>();
	const links = useLinks();
	if (view === undefined) return null;
	const { machines, grants, loose, troubled, emptied, unknown, log } = view;
	const nameOf = (id: string) => machines.find(({ machine }) => machine === id)?.name ?? id;
	const open = machines.filter(({ on, closesPorts }) => on && !closesPorts).map(({ name }) => name);
	const accounts = machines.find(({ machine }) => machine === chosen);
	return (
		<Stack align="stretch" data-jaula-settings="" gap="small">
			<RowNote>{t("note")}</RowNote>
			<ErrorLine text={action.error} />
			{emptied.map((repo) => (
				<Notice.Root
					data-jaula-emptied={repo.repo}
					key={`${repo.machine} ${repo.copy}`}
					live={false}
					open
					semantic="warning"
				>
					<Notice.Icon />
					<Notice.Title>{t("emptiedTitle")}</Notice.Title>
					{edit === undefined ? null : (
						<Notice.Actions>
							<Notice.Action data-jaula-restore="" onClick={() => setRepo({ ...repo, how: "restore" })}>
								{t("restore")}
							</Notice.Action>
							<Notice.Action data-jaula-discard="" onClick={() => setRepo({ ...repo, how: "discard" })}>
								{t("discard")}
							</Notice.Action>
						</Notice.Actions>
					)}
					<Notice.Detail>
						<Wrapped>
							{t("emptiedNote", `${nameOf(repo.machine)}: ${repo.repo}`, repo.name, t("moment", repo.at))}
						</Wrapped>
					</Notice.Detail>
				</Notice.Root>
			))}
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
							label={t("accounts", row.name)}
							onChoose={() => setChosen(row.machine)}
							value={
								[row.accounts.github ? "GitHub" : "", row.accounts.agents ? "Claude Code, Codex…" : ""]
									.filter(Boolean)
									.join(", ") || t("none")
							}
						/>
					))}
			</RowList>
			{troubled.length === 0 ? null : (
				<>
					<RowHeading>{t("troubled")}</RowHeading>
					<RowList>
						{troubled.map(({ session, name, trouble }) => (
							<ValueRow
								data={{ "data-jaula-troubled": session }}
								description={
									<Wrapped>
										{t(trouble.why === "admin" ? "canGetOut" : "notMade")}. {troubleOf(trouble, t)}
									</Wrapped>
								}
								href={links.href({ kind: "workspace", workspace: session as string as WorkspaceId })}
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
				/>
			)}
			{repo === undefined || edit === undefined ? null : (
				<ConfirmSheet
					act={t(repo.how)}
					danger={repo.how === "discard"}
					data={{ "data-jaula-confirm-repo": "" }}
					onClose={() => setRepo(undefined)}
					onConfirm={(ctx) => edit[repo.how]({ machine: repo.machine, copy: repo.copy }, ctx)}
					text={t(`${repo.how}Note`, repo.repo)}
					title={t(`${repo.how}Sure`)}
				/>
			)}
			{accounts === undefined ? null : (
				<RowSheet
					data={{ "data-jaula-accounts-sheet": "" }}
					Icon={LockIcon}
					line={t("accountsWhen")}
					onClose={() => setChosen(undefined)}
					title={t("accounts", accounts.name)}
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
									label={t(which)}
									onChange={
										edit === undefined
											? undefined
											: (on) =>
													action.run((ctx) =>
														edit.setAccounts(
															{
																machine: accounts.machine,
																accounts: { ...accounts.accounts, [which]: on },
															},
															ctx,
														),
													)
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
