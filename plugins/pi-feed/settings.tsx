// The person's own settings: what they work on, where to look, when, and how much it may take.
import type { WorkspaceId } from "@earendil-works/pi-roam/v1";
import { useAction, useMessages } from "@earendil-works/pi-roam/v1/web";
import { ModelPicker, useSessionModels } from "@earendil-works/pi-roam/v1/web/providers";
import { useEffect, useRef, useState } from "react";
import { type Helpers, LANGUAGES, MOST, type Settings, THEMES } from "./contract.ts";
import styles from "./feed.module.css";
import { CloseIcon, PlusIcon } from "./icons.tsx";
import { messages } from "./messages.ts";
import { Turning } from "./pages.tsx";
import { useFeed } from "./use-feed.ts";

type Checked = { readonly line: string; readonly text: string; readonly good: boolean };
const linesIn = (text: string): string[] =>
	[...new Set(text.split("\n").map((each) => each.trim()))].filter((each) => each !== "");
type Row = { readonly key: number; readonly name: string; readonly about: string };
let keys = 0;

export function SettingsPage({
	workspace,
	onSaved,
}: {
	readonly workspace: WorkspaceId;
	readonly onSaved: () => void;
}) {
	const { t } = useMessages(messages);
	const { call, say, beat } = useFeed();
	const [kept, setKept] = useState<{ readonly used: number; readonly disk: number }>();
	const [form, setForm] = useState<Settings>();
	const [projects, setProjects] = useState<readonly Row[]>([]);
	const [sources, setSources] = useState("");
	const [times, setTimes] = useState("");
	const [checked, setChecked] = useState<readonly Checked[]>();
	const [offered, setOffered] = useState<readonly string[]>([]);
	const [trouble, setTrouble] = useState("");
	const models = useSessionModels(workspace, "new");
	const saving = useAction();
	const checking = useAction();
	const thinking = useAction();
	const helping = useAction();
	const [helpers, setHelpers] = useState<Helpers>();
	const [round, setRound] = useState(0);
	const asked = useRef(-1);
	// biome-ignore lint/correctness/useExhaustiveDependencies: asked again when something changed.
	useEffect(() => {
		call((read, ctx) => read.helpers({}, ctx)).then(setHelpers, () => undefined);
	}, [call, beat]);
	useEffect(() => {
		if (asked.current === round) return;
		asked.current = round;
		call((read, ctx) => read.settings({}, ctx)).then(
			({ settings, used, disk }) => {
				setKept({ used, disk });
				// Nobody has said anything yet: their page knows their clock and their language.
				const first = settings.sources.length === 0 && settings.projects.length === 0;
				const { timeZone } = Intl.DateTimeFormat().resolvedOptions();
				const tongue = LANGUAGES.find((each) => each === t("tongue")) ?? "en";
				setForm(first ? { ...settings, zone: timeZone, language: tongue } : settings);
				setProjects(
					(first ? [{ name: "", about: "" }] : settings.projects).map((each) => ({ ...each, key: ++keys })),
				);
				setSources(settings.sources.join("\n"));
				setTimes(settings.times.join(", "));
			},
			(error: unknown) => setTrouble(error instanceof Error ? error.message : String(error)),
		);
	}, [call, t, round]);
	if (form === undefined || kept === undefined)
		return trouble === "" ? <Turning /> : <p className={styles.wrong}>{trouble}</p>;

	const set = (part: Partial<Settings>) => setForm({ ...form, ...part });
	const hours = times
		.split(/[\s,;]+/)
		.filter((each) => each !== "")
		.map((each) => (/^\d:/.test(each) ? `0${each}` : each));
	const wrongHours = hours.filter((each) => !/^([01]\d|2[0-3]):[0-5]\d$/.test(each));
	const lines = linesIn(sources);
	const whole = (): Settings => ({
		...form,
		projects: projects
			.filter(({ name }) => name.trim() !== "")
			.map(({ name, about }) => ({ name: name.trim(), about: about.trim() })),
		...{ sources: lines, times: hours },
	});
	const save = () => call((read, ctx) => read.change(whole(), ctx));
	const change = (key: number, part: Partial<Row>) =>
		setProjects(projects.map((each) => (each.key === key ? { ...each, ...part } : each)));
	const numbers = (name: "each" | "tokens" | "disk", min: number, max: number) => ({
		...{ type: "number", min, max, value: form[name], "data-feed-set": name },
		onChange: (event: { target: { value: string } }) => set({ [name]: Number(event.target.value) }),
		onBlur: () => set({ [name]: Math.min(Math.max(Math.round(form[name]) || min, min), max) }),
	});
	return (
		<form
			className={styles.settings}
			data-feed-settings=""
			onSubmit={(event) => {
				event.preventDefault();
				void saving.run(async () => {
					await save();
					say(t("settingsSaved"));
					onSaved();
				});
			}}
		>
			{helpers === undefined ? null : (
				<fieldset data-feed-helpers="">
					<legend>{t("helpers")}</legend>
					<label className={styles.check}>
						<input
							checked={helpers.on}
							data-feed-let=""
							disabled={helping.pending}
							onChange={(event) => {
								const on = event.target.checked;
								void helping.run(async () => {
									await call((read, ctx) => read.letHelpers({ on }, ctx));
									setHelpers({ ...helpers, on });
								});
							}}
							type="checkbox"
						/>
						<span>{t("helpersOn")}</span>
					</label>
					<p>{t("helpersWhy")}</p>
					{helpers.last === null ? null : (
						<div className={styles.changed} data-feed-changed="">
							<span>
								<b>{t("changedBy", helpers.last.name, helpers.last.at)}</b>
								<small>{helpers.last.what.map((each) => t(`plan_${each}`)).join(", ")}</small>
							</span>
							<button
								className={`${styles.button} ${styles.line}`}
								data-feed-undo=""
								disabled={helping.pending}
								onClick={() => {
									const { id } = helpers.last!;
									void helping.run(async () => {
										const done = await call((read, ctx) => read.undoHelper({ id }, ctx));
										setHelpers(await call((read, ctx) => read.helpers({}, ctx)));
										if (!done) return;
										setRound((before) => before + 1);
										say(t("undone"));
									});
								}}
								type="button"
							>
								{t("undoChange")}
							</button>
						</div>
					)}
				</fieldset>
			)}

			<fieldset>
				<legend>{t("projects")}</legend>
				<p>{t("projectsWhy")}</p>
				{projects.map(({ key, name, about }, at) => (
					<div className={styles.project} data-feed-project={at} key={key}>
						<div>
							<input
								aria-label={t("projectName")}
								maxLength={40}
								onChange={(event) => change(key, { name: event.target.value })}
								placeholder={t("projectName")}
								value={name}
							/>
							<button
								aria-label={t("takeOut", name)}
								className={styles.round}
								onClick={() => setProjects(projects.filter((each) => each.key !== key))}
								type="button"
							>
								<CloseIcon />
							</button>
						</div>
						<textarea
							aria-label={t("projectAbout")}
							maxLength={600}
							onChange={(event) => change(key, { about: event.target.value })}
							placeholder={t("projectAbout")}
							rows={2}
							value={about}
						/>
					</div>
				))}
				{projects.length >= MOST.projects ? null : (
					<button
						className={`${styles.button} ${styles.line}`}
						data-feed-add=""
						onClick={() => setProjects([...projects, { key: ++keys, name: "", about: "" }])}
						type="button"
					>
						<PlusIcon /> {t("addProject")}
					</button>
				)}
			</fieldset>

			<fieldset>
				<legend>{t("sourcesTitle")}</legend>
				<p>{t("sourcesWhy")}</p>
				<textarea
					aria-label={t("sourcesTitle")}
					className={styles.lines}
					data-feed-sources=""
					onChange={(event) => setSources(event.target.value)}
					placeholder={t("sourcesLike")}
					rows={8}
					spellCheck={false}
					value={sources}
				/>
				<div className={styles.row}>
					<button
						className={`${styles.button} ${styles.line}`}
						data-feed-suggest=""
						disabled={thinking.pending || form.model === null || projects.every(({ name }) => name.trim() === "")}
						onClick={() =>
							void thinking.run(async () => {
								// It thinks from what is kept.
								await save();
								const { words, trouble: why } = await call((read, ctx) => read.suggest({}, ctx));
								setOffered(words.filter((each) => !lines.includes(each)));
								if (why !== null) say(t(why));
							})
						}
						type="button"
					>
						{t(thinking.pending ? "thinking" : "suggest")}
					</button>
					<button
						className={`${styles.button} ${styles.line}`}
						data-feed-check=""
						disabled={checking.pending || lines.length === 0}
						onClick={() =>
							void checking.run(async () => {
								const all: Checked[] = [];
								for (const one of lines) {
									const { kind, found } = await call((read, ctx) => read.check({ line: one }, ctx));
									const good = kind !== "refused" && kind !== "unknown" && found >= 0;
									all.push({
										line: one,
										good,
										text: good
											? t("found", found)
											: t(kind === "refused" ? "refused" : kind === "unknown" ? "unknownLine" : "noAnswer"),
									});
									setChecked([...all]);
								}
							})
						}
						type="button"
					>
						{t(checking.pending ? "checking" : "check")}
					</button>
				</div>
				{offered.length === 0 ? null : (
					<div className={styles.offered}>
						{offered.map((word) => (
							<button
								data-feed-word={word}
								key={word}
								onClick={() => {
									setSources([...lines, word].join("\n"));
									setOffered(offered.filter((each) => each !== word));
								}}
								type="button"
							>
								<PlusIcon /> {word}
							</button>
						))}
					</div>
				)}
				{checked === undefined ? null : (
					<ul className={styles.checked}>
						{checked.map(({ line, text, good }) => (
							<li data-good={good ? "" : undefined} key={line}>
								<span>{line}</span>
								<b>{text}</b>
							</li>
						))}
					</ul>
				)}
			</fieldset>

			<fieldset>
				<legend>{t("modelTitle")}</legend>
				<p>{t("modelWhy")}</p>
				<ModelPicker
					models={models.kind === "ready" ? models.rows : []}
					onChange={(model) => set({ model })}
					value={form.model}
					variant="ghost"
				/>
				<label>
					<span>{t("tokensMost")}</span>
					<input {...numbers("tokens", 20_000, 5_000_000)} step={10_000} />
				</label>
				<p>{t("used", kept.used)}</p>
				<label>
					<span>{t("language")}</span>
					<select
						onChange={(event) => set({ language: event.target.value as Settings["language"] })}
						value={form.language}
					>
						{LANGUAGES.map((each) => (
							<option key={each} value={each}>
								{t(each)}
							</option>
						))}
					</select>
				</label>
			</fieldset>

			<fieldset>
				<legend>{t("when")}</legend>
				<label className={styles.check}>
					<input checked={form.on} onChange={(event) => set({ on: event.target.checked })} type="checkbox" />
					<span>{t("byItself")}</span>
				</label>
				<label>
					<span>{t("hours")}</span>
					<input
						aria-invalid={wrongHours.length > 0}
						data-feed-set="times"
						onChange={(event) => setTimes(event.target.value)}
						placeholder="08:00, 13:00, 19:00"
						value={times}
					/>
				</label>
				<p>{t("hoursWhy", form.zone.replaceAll("_", " "))}</p>
				<label>
					<span>{t("each")}</span>
					<input {...numbers("each", 5, 40)} />
				</label>
				<label>
					<span>{t("diskMost")}</span>
					<input {...numbers("disk", 20, 2_000)} />
				</label>
				<p>{t("diskUsed", kept.disk)}</p>
			</fieldset>

			<fieldset>
				<legend>{t("theme")}</legend>
				<div className={styles.themes}>
					{THEMES.map((each) => (
						<button
							aria-pressed={form.theme === each}
							data-feed-theme={each}
							data-theme={each}
							key={each}
							onClick={() => set({ theme: each })}
							type="button"
						>
							{t(`theme_${each}`)}
						</button>
					))}
				</div>
			</fieldset>
			{[saving.error, checking.error, thinking.error, helping.error].map((error) =>
				error === undefined ? null : (
					<p className={styles.wrong} key={error} role="alert">
						{error}
					</p>
				),
			)}
			<div className={styles.keep}>
				<button
					className={styles.button}
					data-feed-keep=""
					disabled={saving.pending || wrongHours.length > 0}
					type="submit"
				>
					{t(saving.pending ? "saving" : "keep")}
				</button>
				{wrongHours.length > 0 ? (
					<span className={styles.wrong}>{t("wrongHours", wrongHours.join(", "))}</span>
				) : null}
			</div>
		</form>
	);
}
