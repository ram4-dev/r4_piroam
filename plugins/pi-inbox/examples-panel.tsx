// The answers as examples for the model: which would go and to whom, seen before anybody says yes; off with one press;
// and whether they help, in three numbers, or that it can't be known yet.

import { Button, IconButton } from "@earendil-works/elanor-react";
import { DeleteIcon, ErrorLine, useAction, useHeld, useMessages } from "@earendil-works/pi-roam/v1/web";
import { useEffect, useState } from "react";
import { Examples, type Result } from "./examples.contract.ts";
import type { Answer } from "./feedback.contract.ts";
import { feedbackMessages } from "./feedback.messages.ts";
import styles from "./feedback.module.css";

const STATE = ["examples"] as const;
const PAGE = 100;

export function ExamplesPanel({
	beat,
	onForget,
}: {
	/** Up as the answers change. */
	readonly beat: number;
	readonly onForget: (id: string) => void;
}) {
	const { t } = useMessages(feedbackMessages);
	const hold = useHeld(Examples, {}, STATE);
	const held = hold.kind === "ready" ? hold.held : undefined;
	const action = useAction();
	const [open, setOpen] = useState(false);
	/** What they are looking at, and to whom it would go: that, and no other, is what they agree to. */
	const [pool, setPool] = useState<{ readonly rows: readonly Answer[]; readonly count: number }>();
	const plain = held?.plain;
	const { overlap } = action;
	// biome-ignore lint/correctness/useExhaustiveDependencies: `beat`: there is something to read again.
	useEffect(() => {
		if (!open || plain === undefined) return setPool(undefined);
		void overlap(async (ctx) => setPool(await plain.pool({ limit: PAGE }, ctx)));
	}, [open, plain, overlap, beat]);
	if (held === undefined) return null;
	const { on, host, provider, done, total, short, result } = held.data.examples;
	const turn = (yes: boolean) =>
		void action.run(async (ctx) => void (await held.plain.turn(yes ? { to: { provider, host } } : {}, ctx)));
	return (
		<section aria-label={t("teach")} className={styles.part} data-inbox-examples={on ? "on" : "off"}>
			<h4 className={styles.title}>{t("teach")}</h4>
			<p className={styles.line}>{t("teachWhat")}</p>
			{host === "" ? (
				<p className={styles.line} data-inbox-examples-no-ai="">
					{t("teachNoAi")}
				</p>
			) : (
				<p className={styles.line} data-inbox-examples-to={host}>
					<b className={styles.strong}>{on ? t("teachOn", host) : t("teachTo", host)}</b> {t("teachCost")}
				</p>
			)}
			<div className={styles.sure}>
				<Button
					aria-expanded={open}
					data-inbox-examples-see=""
					density="compact"
					hierarchy="secondary"
					onClick={() => setOpen(!open)}
				>
					{t(open ? "teachHide" : "teachSee")}
				</Button>
				{on ? (
					<Button
						data-inbox-examples-off=""
						density="compact"
						disabled={action.pending}
						hierarchy="secondary"
						onClick={() => turn(false)}
					>
						{t("teachOff")}
					</Button>
				) : null}
			</div>
			{pool === undefined ? null : (
				<div className={styles.pool} data-inbox-pool={pool.count}>
					<p className={styles.line}>{t("teachPool", pool.count)}</p>
					<ul className={styles.answers}>
						{pool.rows.map(({ id, from, subject, text, important }) => (
							<li className={styles.sample} key={id}>
								<div className={styles.what}>
									<p className={styles.words}>
										<span className={styles.strong}>{from}</span> {subject === "" ? null : <b>{subject}</b>}{" "}
										{text}
									</p>
									<p className={styles.small}>{t(important ? "saidYes" : "saidNo")}</p>
								</div>
								<IconButton
									aria-label={t("forget")}
									hierarchy="tertiary"
									onClick={() => onForget(id)}
									title={t("forget")}
								>
									<DeleteIcon />
								</IconButton>
							</li>
						))}
					</ul>
					{pool.count > pool.rows.length ? (
						<p className={styles.line}>{t("teachMore", pool.count - pool.rows.length)}</p>
					) : null}
					{on || host === "" || pool.count === 0 ? null : (
						<div className={styles.sure}>
							<span>{t("teachTo", host)}</span>
							<Button data-inbox-examples-yes="" disabled={action.pending} onClick={() => turn(true)}>
								{t("teachYes")}
							</Button>
						</div>
					)}
				</div>
			)}
			{!on ? null : (
				<div className={styles.pool}>
					<p className={styles.line}>{t("measureWhat")}</p>
					<div className={styles.sure}>
						<Button
							data-inbox-measure=""
							density="compact"
							disabled={action.pending || total > 0}
							hierarchy="secondary"
							onClick={() => void action.run(async (ctx) => void (await held.plain.measure({}, ctx)))}
						>
							{t("measure")}
						</Button>
						{total > 0 ? <output>{t("measuring", done, total)}</output> : null}
					</div>
					{short === "" || total > 0 ? null : (
						<output className={styles.strong} data-inbox-measure-short={short}>
							{t(`short_${short}`)}
						</output>
					)}
				</div>
			)}
			{result === undefined || (short === "few" && total === 0) ? null : <Outcome result={result} />}
			<ErrorLine text={action.error} />
		</section>
	);
}

function Outcome({ result: { at, model, count, without, with: having, verdict } }: { readonly result: Result }) {
	const { t } = useMessages(feedbackMessages);
	const rows = [
		["hits", "right"],
		["lost", "lost"],
		["extras", "extra"],
		...(without.none + having.none > 0 ? ([["unanswered", "none"]] as const) : []),
	] as const;
	return (
		<div className={styles.pool} data-inbox-measured={verdict}>
			<p className={styles.strong}>{t(`verdict_${verdict}`)}</p>
			<table className={styles.arms}>
				<thead>
					<tr>
						<td />
						<th scope="col">{t("without")}</th>
						<th scope="col">{t("withThem")}</th>
					</tr>
				</thead>
				<tbody>
					{rows.map(([name, key]) => (
						<tr key={name}>
							<th scope="row">{t(name)}</th>
							<td>{without[key]}</td>
							<td>{having[key]}</td>
						</tr>
					))}
				</tbody>
			</table>
			<p className={styles.small}>{t("measured", count, model, t("date", at))}</p>
		</div>
	);
}
