// The Inbox's settings: what the person answered, how often it was right, and all that can be done with it. In the
// list's place, with the way back on top.

import { Button, IconButton, SegmentedControl, Switch } from "@earendil-works/elanor-react";
import {
	ArrowBackIcon,
	DeleteIcon,
	DownloadIcon,
	ErrorLine,
	useAction,
	useMessages,
} from "@earendil-works/pi-roam/v1/web";
import { useCallback, useEffect, useId, useState } from "react";
import { ExamplesPanel } from "./examples-panel.tsx";
import { type Answer, type Counts, DAYS, MOST, type Setting } from "./feedback.contract.ts";
import { feedbackMessages } from "./feedback.messages.ts";
import styles from "./feedback.module.css";
import { linesOf } from "./feedback-lines.ts";
import { type Feeds, useFeedbackState } from "./use-feedback.ts";

const PAGE = 30;
const FILE_PAGE = 500;
type Page = { readonly rows: readonly Answer[]; readonly more: boolean };

export function FeedbackScreen({ feedback, onBack }: { readonly feedback: Feeds; readonly onBack: () => void }) {
	const { t } = useMessages(feedbackMessages);
	const { run } = feedback;
	const state = useFeedbackState();
	const beat = state?.beat;
	const action = useAction();
	const [counts, setCounts] = useState<Counts>();
	const [page, setPage] = useState<Page>();
	const [wrong, setWrong] = useState(false);
	const [limit, setLimit] = useState(PAGE);
	/** What is about to delete some, and how many. */
	const [sure, setSure] = useState<{ readonly count: number; readonly to?: Setting }>();
	const { overlap } = action;
	const read = useCallback(
		() =>
			overlap(async () => {
				const [counts, page] = await Promise.all([
					run((plain, ctx) => plain.counts({}, ctx)),
					run((plain, ctx) => plain.page({ wrong, skip: 0, limit }, ctx)),
				]);
				setCounts(counts);
				setPage(page);
			}),
		[overlap, run, wrong, limit],
	);
	// biome-ignore lint/correctness/useExhaustiveDependencies: `beat`: there is something to read again.
	useEffect(() => {
		if (state !== undefined) void read();
	}, [read, beat, state === undefined]);
	const back = (
		<header className={styles.bar}>
			<IconButton
				aria-label={t("back")}
				data-inbox-settings-back=""
				hierarchy="tertiary"
				onClick={onBack}
				title={t("back")}
			>
				<ArrowBackIcon />
			</IconButton>
			<h3 className={styles.name}>{t("settings")}</h3>
		</header>
	);
	if (state === undefined) return <div className={styles.screen}>{back}</div>;
	const { beat: _beat, ...setting } = state;
	const set = (to: Setting) =>
		void action.run(async () => {
			setSure(undefined);
			await run((plain, ctx) => plain.set(to, ctx));
		});
	const change = (part: Partial<Setting>) => {
		const to = { ...setting, ...part };
		void action.run(async () => {
			const count = await run((plain, ctx) => plain.over(to, ctx));
			if (count > 0) return setSure({ count, to });
			setSure(undefined);
			await run((plain, ctx) => plain.set(to, ctx));
		});
	};
	const save = () =>
		void action.run(async () => {
			const all: Answer[] = [];
			for (let more = true; more; ) {
				const skip = all.length;
				const next = await run((plain, ctx) => plain.page({ wrong: false, skip, limit: FILE_PAGE }, ctx));
				all.push(...next.rows);
				more = next.more;
			}
			const url = URL.createObjectURL(new Blob([linesOf(all)], { type: "application/x-ndjson" }));
			const link = document.createElement("a");
			link.href = url;
			link.download = `inbox-${new Date().toISOString().slice(0, 10)}.jsonl`;
			link.click();
			setTimeout(() => URL.revokeObjectURL(url), 60_000);
		});
	const known = counts === undefined ? 0 : counts.right + counts.extra + counts.missed;
	const unknown = (counts?.all ?? 0) - known;
	const some = (counts?.all ?? 0) > 0;
	return (
		<div className={styles.screen} data-inbox-settings={counts?.all ?? ""}>
			{back}
			<section aria-label={t("title")} className={styles.part}>
				<h4 className={styles.title}>{t("title")}</h4>
				<p className={styles.line}>{t("line")}</p>
				{counts === undefined ? null : (
					<dl className={styles.counts}>
						<div data-inbox-count="all">
							<dt>{t("answers")}</dt>
							<dd>{t("many", counts.all)}</dd>
						</div>
						<div data-inbox-count="right">
							<dt>{t("right")}</dt>
							<dd>{known === 0 ? "–" : t("rightOf", counts.right, known)}</dd>
						</div>
						<div data-inbox-count="extra" title={t("extraLine")}>
							<dt>{t("extra")}</dt>
							<dd>{t("many", counts.extra)}</dd>
							<dd className={styles.small}>{t("extraLine")}</dd>
						</div>
						<div data-inbox-count="missed" title={t("missedLine")}>
							<dt>{t("missedCount")}</dt>
							<dd>{t("many", counts.missed)}</dd>
							<dd className={styles.small}>{t("missedLine")}</dd>
						</div>
					</dl>
				)}
				{unknown === 0 ? null : <p className={styles.line}>{t("unknown", unknown)}</p>}
			</section>
			<ErrorLine text={action.error} />
			<section aria-label={t("keeps")} className={styles.part}>
				<div className={styles.choice}>
					<div>
						<span className={styles.strong}>{t("ask")}</span>
						<p className={styles.line}>{t("askLine")}</p>
					</div>
					<Switch.Root
						aria-label={t("ask")}
						checked={setting.ask}
						data-inbox-ask=""
						onCheckedChange={(ask) => set({ ...setting, ask })}
					>
						<Switch.Thumb />
					</Switch.Root>
				</div>
				<h4 className={styles.title}>{t("keeps")}</h4>
				<p className={styles.line}>{t("keepsLine")}</p>
				<div className={styles.limits}>
					<Limit
						all={MOST}
						name={t("most")}
						now={setting.most}
						onChange={(most) => change({ most })}
						says={(count) => t("many", count)}
					/>
					<Limit
						all={DAYS}
						name={t("days")}
						now={setting.days}
						onChange={(days) => change({ days })}
						says={(days) => t("forDays", days)}
					/>
				</div>
				{sure?.to === undefined ? null : (
					<div className={styles.sure} data-inbox-over={sure.count}>
						<span>{t("over", sure.count)}</span>
						<Button data-inbox-over-yes="" density="compact" onClick={() => set(sure.to!)}>
							{t("goOn")}
						</Button>
						<Button density="compact" hierarchy="tertiary" onClick={() => setSure(undefined)}>
							{t("cancel")}
						</Button>
					</div>
				)}
			</section>
			<ExamplesPanel
				beat={beat ?? 0}
				onForget={(id) =>
					void action.overlap(() => run(async (plain, ctx) => void (await plain.forget({ id }, ctx))))
				}
			/>
			<section aria-label={t("answers")} className={styles.part}>
				<div className={styles.head}>
					<h4 className={styles.title}>{t("answers")}</h4>
					<SegmentedControl.Root
						aria-label={t("show")}
						onValueChange={([value]) => {
							if (value === undefined) return;
							setLimit(PAGE);
							setWrong(value === "wrong");
						}}
						value={[wrong ? "wrong" : "all"]}
					>
						{(["all", "wrong"] as const).map((each) => (
							<SegmentedControl.Item data-inbox-answers={each} key={each} value={each}>
								{t(each)}
							</SegmentedControl.Item>
						))}
					</SegmentedControl.Root>
				</div>
				{page === undefined ? null : page.rows.length === 0 ? (
					<p className={styles.line} data-inbox-no-answers="">
						{t(wrong ? "noneWrong" : "none")}
					</p>
				) : (
					<ul className={styles.answers}>
						{page.rows.map((row) => (
							<One
								key={row.id}
								onCorrect={(important) =>
									void action.overlap(() =>
										run(async (plain, ctx) => void (await plain.correct({ id: row.id, important }, ctx))),
									)
								}
								onForget={() =>
									void action.overlap(() =>
										run(async (plain, ctx) => void (await plain.forget({ id: row.id }, ctx))),
									)
								}
								row={row}
							/>
						))}
					</ul>
				)}
				{page?.more !== true || limit >= FILE_PAGE ? null : (
					<Button
						data-inbox-answers-more=""
						hierarchy="tertiary"
						onClick={() => setLimit(Math.min(FILE_PAGE, limit + PAGE))}
					>
						{t("more")}
					</Button>
				)}
			</section>
			{!some ? null : (
				<section aria-label={t("export")} className={styles.part}>
					<p className={styles.line}>{t("exportLine")}</p>
					<div className={styles.sure}>
						{sure !== undefined && sure.to === undefined ? (
							<>
								<span>{t("sureAll", sure.count)}</span>
								<Button
									data-inbox-forget-all-yes=""
									density="compact"
									onClick={() =>
										void action.run(async () => {
											setSure(undefined);
											await run((plain, ctx) => plain.forgetAll({}, ctx));
										})
									}
									semantic="negative"
								>
									{t("yesAll")}
								</Button>
								<Button density="compact" hierarchy="tertiary" onClick={() => setSure(undefined)}>
									{t("cancel")}
								</Button>
							</>
						) : (
							<>
								<Button
									data-inbox-export=""
									disabled={action.pending}
									hierarchy="secondary"
									iconStart={<DownloadIcon />}
									onClick={save}
								>
									{t("export")}
								</Button>
								<Button
									data-inbox-forget-all=""
									hierarchy="tertiary"
									iconStart={<DeleteIcon />}
									onClick={() => setSure({ count: counts!.all })}
								>
									{t("forgetAll")}
								</Button>
							</>
						)}
					</div>
				</section>
			)}
		</div>
	);
}

function Limit({
	name,
	all,
	now,
	says,
	onChange,
}: {
	readonly name: string;
	readonly all: readonly number[];
	readonly now: number;
	readonly says: (value: number) => string;
	readonly onChange: (value: number) => void;
}) {
	return (
		<div className={styles.limit}>
			<span className={styles.strong}>{name}</span>
			<SegmentedControl.Root
				aria-label={name}
				onValueChange={([value]) => value !== undefined && Number(value) !== now && onChange(Number(value))}
				value={[String(now)]}
			>
				{all.map((each) => (
					<SegmentedControl.Item data-inbox-limit={each} key={each} value={String(each)}>
						{says(each)}
					</SegmentedControl.Item>
				))}
			</SegmentedControl.Root>
		</div>
	);
}

function One({
	row,
	onCorrect,
	onForget,
}: {
	readonly row: Answer;
	readonly onCorrect: (important: boolean) => void;
	readonly onForget: () => void;
}) {
	const { t } = useMessages(feedbackMessages);
	const asked = useId();
	const { marked, important, kept, from, subject, text, reason, rule, by, model } = row;
	const words = kept === "text";
	const wrong = marked !== "" && (marked === "yes") !== important;
	const why =
		by === "model"
			? [reason, t("byModel", model)].filter(Boolean).join(" · ")
			: reason !== ""
				? reason
				: rule === "first"
					? t("ruleFirst")
					: rule === "muted"
						? t("ruleMuted")
						: "";
	return (
		<li className={styles.one} data-inbox-kept={kept} data-wrong={wrong ? "" : undefined}>
			<div className={styles.what}>
				<p className={styles.who}>
					<span className={styles.strong}>{words ? from : t(row.source)}</span>
					<span className={styles.small}>
						{words ? `${t(row.source)} · ` : ""}
						{t("date", row.came)}
					</span>
				</p>
				{words ? (
					<p className={styles.words}>
						{subject === "" ? null : <b>{subject}</b>} {text}
					</p>
				) : null}
				{kept === "text" ? null : <p className={styles.small}>{t(`noWords_${kept}`)}</p>}
				<p className={styles.marked} data-inbox-marked={marked}>
					{t(marked === "yes" ? "markedYes" : marked === "no" ? "markedNo" : "markedUnknown")}
					{why === "" ? "" : ` · ${why}`}
				</p>
			</div>
			<div className={styles.said}>
				<span className={styles.small} id={asked}>
					{t("was")}
				</span>
				<SegmentedControl.Root
					aria-labelledby={asked}
					onValueChange={([value]) => value !== undefined && onCorrect(value === "yes")}
					value={[important ? "yes" : "no"]}
				>
					{(["yes", "no"] as const).map((each) => (
						<SegmentedControl.Item data-inbox-correct={each} key={each} value={each}>
							{t(each)}
						</SegmentedControl.Item>
					))}
				</SegmentedControl.Root>
				<IconButton
					aria-label={t("forget")}
					data-inbox-forget=""
					hierarchy="tertiary"
					onClick={onForget}
					title={t("forget")}
				>
					<DeleteIcon />
				</IconButton>
			</div>
		</li>
	);
}
