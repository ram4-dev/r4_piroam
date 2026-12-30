// The page: what would be done with each folder of a finished session, and why.

import { Button } from "@earendil-works/elanor-react";
import {
	ErrorLine,
	RowHeading,
	type ThingViewProps,
	useAction,
	useHeld,
	useLinks,
	useMessages,
} from "@earendil-works/pi-roam/v1/web";
import { type ReactNode, useState } from "react";
import styles from "./cleanup.module.css";
import { type DeskKind, type FolderRow, Folders } from "./contract.ts";
import { messages, type T } from "./messages.ts";

const READ = ["view"] as const;
/** How many of each show at first. */
const FIRST = 20;

export function Board(_props: ThingViewProps<typeof DeskKind, readonly []>) {
	const { t } = useMessages(messages);
	const hold = useHeld(Folders, {}, READ);
	const action = useAction();
	if (hold.kind === "loading") return <Page t={t}>{t("loading")}</Page>;
	if (hold.kind === "unavailable") return <Page t={t}>{t("notYours")}</Page>;
	if (hold.kind === "failed")
		return (
			<Page t={t}>
				<ErrorLine text={hold.error} />
			</Page>
		);
	const { plain, data } = hold.held;
	const { ready, rows, live, looking, failing, unchecked, stuck } = data.view;
	const those = (...states: FolderRow["state"][]) => rows.filter(({ state }) => states.includes(state));
	const [go, keep, wait] = [those("go"), those("keep"), those("wait", "soon")];
	const sizeKb = go.reduce((sum, row) => sum + Math.max(0, row.sizeKb), 0);
	return (
		<Page t={t}>
			<p className={styles.mode} data-cleanup-mode="">
				{t("mode")}
			</p>
			<p className={styles.words}>{t("intro")}</p>
			<ErrorLine text={action.error} />
			<ErrorLine text={failing.length > 0 ? t("failing", failing) : undefined} />
			<ErrorLine text={failing.length === 0 && unchecked.length > 0 ? t("unchecked", unchecked) : undefined} />
			<ErrorLine text={failing.length === 0 && stuck ? t("stuck") : undefined} />
			<div>
				<div className={styles.top}>
					{ready && rows.length > 0 ? (
						<output className={styles.sum} data-cleanup-sum="">
							{t("sum", go.length, sizeKb)}
						</output>
					) : (
						<span className={styles.faint} data-cleanup-empty={ready ? "" : undefined}>
							{ready ? t("empty", live) : t("loading")}
						</span>
					)}
					<Button
						data-cleanup-again=""
						hierarchy="secondary"
						onClick={() => void action.run((ctx) => plain.again({}, ctx))}
						pending={action.pending || looking !== ""}
					>
						{t("again")}
					</Button>
				</div>
				{/* Its line is there all the time: what is below doesn't move as it comes and goes. */}
				<p className={styles.looking} data-cleanup-line="" title={looking}>
					{looking === "" ? null : t("looking", looking)}
				</p>
			</div>
			<Group kind="go" rows={go} t={t} />
			<Group kind="keep" rows={keep} t={t} />
			<Group kind="wait" rows={wait} t={t} />
			{rows.length === 0 ? null : <p className={styles.words}>{t("limits")}</p>}
		</Page>
	);
}

const Page = ({ t, children }: { readonly t: T; readonly children: ReactNode }) => (
	<div className={styles.page} data-cleanup="">
		<h1 className={styles.title}>{t("title")}</h1>
		{children}
	</div>
);

type GroupProps = { readonly kind: "go" | "keep" | "wait"; readonly rows: readonly FolderRow[]; readonly t: T };

function Group({ kind, rows, t }: GroupProps) {
	const [all, setAll] = useState(false);
	if (rows.length === 0) return null;
	const shown = all ? rows : rows.slice(0, FIRST);
	return (
		<section data-cleanup-group={kind}>
			<RowHeading>{t(kind, rows.length)}</RowHeading>
			<ul className={styles.rows}>
				{shown.map((row) => (
					<Folder key={`${row.session} ${row.machine} ${row.folder}`} row={row} t={t} />
				))}
			</ul>
			{shown.length === rows.length ? null : (
				<div className={styles.foot}>
					<Button hierarchy="secondary" onClick={() => setAll(true)}>
						{t("showAll", rows.length)}
					</Button>
				</div>
			)}
		</section>
	);
}

function Folder({ row, t }: { readonly row: FolderRow; readonly t: T }) {
	const links = useLinks();
	const { session, name, machine, folder, state, why, since, due, pulls, reasons, sizeKb, lookedAt } = row;
	const open = why === "merged" || why === "closed";
	const facts = [
		t(why, since),
		...(open ? [t("notArchived")] : []),
		...(machine === "" ? [] : [machine]),
		...(lookedAt === 0 || state === "go" ? [] : [t("lookedAt", lookedAt)]),
	];
	return (
		<li className={styles.row} data-cleanup-folder={session} data-cleanup-state={state}>
			<div className={styles.head}>
				{open ? (
					<a className={styles.name} href={links.href({ kind: "workspace", workspace: session })}>
						{name}
					</a>
				) : (
					<span className={styles.name}>{name}</span>
				)}
				{sizeKb < 0 ? null : <span className={styles.size}>{t("size", sizeKb)}</span>}
			</div>
			<span className={styles.faint}>{facts.join(" · ")}</span>
			<span className={styles.path}>{folder}</span>
			{pulls.length === 0 ? null : (
				<div className={styles.links}>
					{pulls.map((url) => (
						<a className={styles.link} href={url} key={url} rel="noreferrer" target="_blank">
							{url.replace("https://github.com/", "").replace("/pull/", "#")}
						</a>
					))}
				</div>
			)}
			{state === "go" ? <span>{t("goText", lookedAt)}</span> : null}
			{state === "soon" ? <span>{t("soon")}</span> : null}
			{state === "wait" ? <span>{t("due", due)}</span> : null}
			{reasons.length === 0 ? null : (
				<ul className={styles.reasons}>
					{reasons.map(({ key, names }) => (
						<li data-cleanup-reason={key} key={key}>
							{t("reason", key, names)}
						</li>
					))}
				</ul>
			)}
		</li>
	);
}
