// The section: the list at one side and what is open at the other, in Pi's own tabs. On a phone, one or the other.

import { Button, IconButton } from "@earendil-works/elanor-react";
import { BACKGROUND_CONTEXT, type WorkspaceId } from "@earendil-works/pi-roam/v1";
import {
	ArrowBackIcon,
	plugin,
	type ThingViewProps,
	useHost,
	useMessages,
	useNarrowViewport,
	usePageSlot,
} from "@earendil-works/pi-roam/v1/web";
import {
	applyPaneEdit,
	closePanes,
	groupOf,
	groupsOf,
	openPending,
	type Pane,
	type PaneId,
	PaneLayout,
	type PaneNode,
	panesOf,
	paneTree,
} from "@earendil-works/pi-roam/v1/web/layout";
import {
	type ComponentProps,
	type KeyboardEvent,
	type ReactNode,
	useEffect,
	useLayoutEffect,
	useMemo,
	useRef,
	useState,
} from "react";
import { PiInboxLink } from "./agents.tsx";
import { requestsBroke, sectionBroke } from "./broken.ts";
import { AgentChat, Handed, ideasOf, rowGiven } from "./chat.tsx";
import type { DeskKind } from "./contract.ts";
import { feedbackMessages } from "./feedback.messages.ts";
import { Missed, WasIt } from "./feedback-ask.tsx";
import { FeedbackScreen } from "./feedback-screen.tsx";
import { type Service, useAnswers, useDo, useServices } from "./feeds.tsx";
import { Guard } from "./guard.tsx";
import styles from "./inbox.module.css";
import { type Act, type Filter, List, NO_FILTER, PAGE } from "./list.tsx";
import type { Row } from "./merge.ts";
import { messages } from "./messages.ts";
import { inboxPlugin } from "./plugin.ts";
import { type InboxRoute, ofPane, paneName } from "./route.ts";
import { useRowRoom } from "./row-room.ts";
import { AGENTS, MAIL } from "./services.ts";
import type { SourceAccount, SourceAnswer, SourceAsk } from "./source.web.ts";
import { useErrands } from "./use-errands.ts";
import { useFeedback } from "./use-feedback.ts";
import { useRaised } from "./use-raised.ts";
import { useSorting } from "./use-sorting.ts";

type Stored = { readonly [key: string]: never } & { readonly tree: PaneNode };
const Tabs = plugin(inboxPlugin.name).pageSlot<Stored>("tabs", { initial: { tree: paneTree([]) } as Stored });
const DID = {
	done: "didDone",
	archive: "didArchive",
	trash: "didTrash",
	mute: "didMute",
	unmute: "didUnmute",
	quiet: "didQuiet",
	always: "didAlways",
	read: "didRead",
	unread: "didUnread",
	important: "didImportant",
	unimportant: "didUnimportant",
} as const satisfies Record<Exclude<Act, "ask">, string>;

const ATTENTION: SourceAsk = { view: "waits", words: "", limit: 500, people: [] };

/** What scrolls it: Pi's own page. */
function scrollerOf(element: Element | null): Element | null {
	for (let at = element; at !== null; at = at.parentElement)
		if (at.scrollHeight > at.clientHeight && /auto|scroll/.test(getComputedStyle(at).overflowY)) return at;
	return document.scrollingElement;
}

/** The keys of Mail, by what they press: in the row one is at, or in the conversation that is open. */
const KEYS: Readonly<Record<string, readonly [inRow: string, inOpen: string]>> = {
	a: ["[data-inbox-act=ask]", "[data-inbox-chat-open]:not([hidden]), [data-inbox-chat=new] [contenteditable]"],
	e: ["[data-inbox-act=archive]", "[data-mail-act=archive]"],
	"#": ["[data-inbox-act=trash]", "[data-mail-act=trash]"],
	u: ["[data-inbox-act=read], [data-inbox-act=unread]", "[data-mail-act=unread]"],
	s: ["", "[data-mail-act=star]"],
};
/** `/` searches; `j` and `k` go through the list, without opening anything. */
function pressed(event: KeyboardEvent<HTMLElement>): void {
	const { key, currentTarget, target } = event;
	if (event.ctrlKey || event.metaKey || event.altKey || !(target instanceof Element)) return;
	if (
		target.closest(
			"input, textarea, [contenteditable], [role=combobox], [role=listbox], [role=dialog], [role=alertdialog]",
		) !== null
	)
		return;
	if (key === "/") {
		event.preventDefault();
		currentTarget.querySelector<HTMLElement>("[data-inbox-search]")?.focus();
		return;
	}
	const rows = [...currentTarget.querySelectorAll<HTMLElement>("[data-inbox-row]")];
	if (key === "j" || key === "k") {
		const at = rows.indexOf(document.activeElement as HTMLElement);
		rows[Math.min(Math.max(at + (key === "j" ? 1 : -1), 0), rows.length - 1)]?.focus();
		return;
	}
	const [inRow, inOpen] = KEYS[key] ?? [];
	if (inOpen === undefined) return;
	// At the row of the one that is open, it is the conversation that is meant.
	const row = target.closest("li:has(> [data-inbox-row]:not([aria-current]))");
	const element =
		row !== null && inRow !== ""
			? row.querySelector<HTMLElement>(inRow!)
			: [...currentTarget.querySelectorAll<HTMLElement>(`[data-inbox-conversation] :is(${inOpen})`)].find((each) =>
					each.checkVisibility(),
				);
	if (element == null) return;
	event.preventDefault();
	element.click();
	element.focus();
}

/** The section; if it fails, what it shows has its own entries again (`sectionBroke`), and it says so. */
export function Board(props: ComponentProps<typeof Section>) {
	const { t } = useMessages(messages);
	return (
		<Guard
			instead={
				<p className={styles.pick} data-inbox-lost="" role="alert">
					{t("lost")}
				</p>
			}
			onFail={() => sectionBroke(true)}
		>
			<Section {...props} />
			<Drawn />
		</Guard>
	);
}
/** Only there if the section is. */
function Drawn() {
	useEffect(() => sectionBroke(false), []);
	return null;
}

function Section({ workspace, route }: ThingViewProps<typeof DeskKind, readonly [], InboxRoute>) {
	const { t } = useMessages(messages);
	const { t: tf } = useMessages(feedbackMessages);
	const narrow = useNarrowViewport();
	const [bar, room] = useRowRoom();
	const { services, apart } = useServices(workspace);
	/** Gone with the page: next time, everything is there again. */
	const [filter, setFilter] = useState<Filter>({ ...NO_FILTER, limit: PAGE });
	const narrowTo = (part: Partial<Filter>) => setFilter((before) => ({ ...before, limit: PAGE, ...part }));
	const { view, words, limit } = filter;
	const ask = useMemo<SourceAsk>(() => ({ view, words, limit, people: [] }), [view, words, limit]);
	const sorting = useSorting();
	const errands = useErrands();
	const { verdicts, raised } = useRaised(sorting.verdicts);
	const { answers, feeds } = useAnswers(workspace, services, () => ({ ask }), verdicts);
	/** Asked for apart: however old, all of it is on top. */
	const [settings, setSettings] = useState(false);
	const { answers: attention, feeds: more } = useAnswers(workspace, services, () => ({ ask: ATTENTION }), verdicts);
	const feedback = useFeedback(answers, attention, raised);
	/** Each row that was seen: what a tab is called and where its answer goes out, also once it left the list. */
	const [known, setKnown] = useState<Readonly<Record<string, Row>>>({});
	useEffect(() => {
		const rows = [answers, attention].flatMap((all) =>
			Object.entries(all).flatMap(([source, each]) => each.rows.map((row) => ({ ...row, source }))),
		);
		setKnown((before) => ({
			...before,
			...Object.fromEntries(rows.map((row) => [paneName(row.source, row.id), row])),
		}));
	}, [answers, attention]);
	const [did, setDid] = useState<{
		readonly says: string;
		readonly act: Act | "closed" | "answered";
		readonly undo?: () => Promise<void>;
		/** Put aside: what the person wants of all that its sender writes. */
		readonly more?: readonly { readonly act: "always" | "quiet"; readonly run: () => void }[];
		/** Done with, and marked as important: whether that was right. */
		readonly asks?: Row;
	}>();
	useEffect(() => {
		if (did === undefined) return;
		const timer = setTimeout(() => setDid(undefined), 7_000);
		return () => clearTimeout(timer);
	}, [did]);

	const whole = useRef<HTMLDivElement>(null);
	/** On a phone a conversation takes the list's place: back from it, the list is where it was. */
	const place = useRef(0);
	const at = route.value;
	const shown = at.kind === "open" ? (paneName(at.source, at.id) as PaneId) : undefined;
	const [{ tree: kept }, keep] = usePageSlot(Tabs, workspace);
	const [leaving, setLeaving] = useState<PaneId>();
	// Looked at in one passing tab, until the person keeps it (Pi's own way: a double click on it).
	const tree =
		shown === undefined || shown === leaving || groupOf(kept, shown)?.active === shown
			? kept
			: openPending(kept, shown, groupsOf(kept)[0]!.paneGroup).tree;
	useEffect(() => {
		if (leaving !== undefined && leaving !== shown) setLeaving(undefined);
		if (!narrow && tree !== kept) keep({ tree } as Stored);
	}, [leaving, shown, narrow, tree, kept, keep]);
	/** Closed by the person, the next tab shows; done with (`done`), the list, as in Mail. */
	const close = (panes: readonly PaneId[], done = false) => {
		if (narrow || shown === undefined) return route.replace({ kind: "list" });
		const left = closePanes(tree, panes, shown);
		keep({ tree: left.tree } as Stored);
		const next = done && panes.includes(shown) ? undefined : left.focus;
		if (next === shown) return;
		setLeaving(shown);
		route.replace(next === undefined ? { kind: "list" } : { kind: "open", ...ofPane(next) });
	};
	useLayoutEffect(() => {
		if (!narrow || shown !== undefined || place.current === 0) return;
		scrollerOf(whole.current)?.scrollTo({ top: place.current, behavior: "instant" });
		place.current = 0;
	}, [narrow, shown]);
	// The keys work from the moment it shows.
	useEffect(() => {
		if (shown !== undefined && !whole.current?.contains(document.activeElement)) whole.current?.focus();
	}, [shown]);
	const doOther = useDo(services, answers);
	/** Whether the last one said to be important was raised: a muted chat isn't. */
	const lifted = useRef(false);
	const doIt = async (row: Row, what: Exclude<Act, "ask">): Promise<() => Promise<void>> => {
		if (what !== "important" && what !== "unimportant") {
			if (what === "done") feedback.leaves(row);
			const errand = errands.of(row.source, row.id);
			// Whoever was talked with about it reads it no more; and it is done with, if its service still has it.
			const talked = ["done", "archive", "trash"].includes(what) && errand !== undefined && !errand.over;
			if (talked) await errands.close(errand.id);
			const other = await (talked && what === "done"
				? doOther(row, what).catch(() => async () => undefined)
				: doOther(row, what)
			).finally(sorting.again);
			const undo = talked
				? async () => {
						await other();
						await errands.see(errand.id, false);
					}
				: other;
			// Done with, or put away: it needs them no more, though they had said so.
			const lift = ["done", "archive", "trash"].includes(what) ? await feedback.lower(row) : undefined;
			return lift === undefined ? undo : async () => void (await Promise.all([undo(), lift()]));
		}
		const important = what === "important";
		// While it sorts, it learns it of that sender too.
		const say = async (is: boolean) => {
			if (sorting.verdicts !== undefined)
				await sorting.correct({ source: row.source, conversation: row.id, important: is });
		};
		const { undo: forget, raised: up } = await feedback.answer(row, important);
		lifted.current = up;
		await say(important);
		return async () => void (await Promise.all([forget(), say(!important)]));
	};
	const failed = (act: Act | "closed" | "answered") => (error: unknown) =>
		setDid({ act, says: error instanceof Error ? error.message : String(error) });
	/** Goes up as one is asked about from its row: it opens with the box ready to write in. */
	const [call, setCall] = useState({ of: "", times: 0 });
	const askFor = (row: Row) => {
		place.current = scrollerOf(whole.current)?.scrollTop ?? 0;
		setCall(({ times }) => ({ of: paneName(row.source, row.id), times: times + 1 }));
		setLook((before) => before + 1);
		route.go({ kind: "open", source: row.source, id: row.id });
	};
	/** That it was important or not. `over`: what is said now, done with it: taken back, both are. */
	const answer = (row: Row, important: boolean, says: string, over?: typeof did) =>
		void feedback.answer(row, important).then(
			({ undo: forget }) =>
				setDid({
					...{ act: "answered", says, more: over?.more ?? [] },
					undo: async () => void (await Promise.all([forget(), over?.undo?.()])),
				}),
			failed("answered"),
		);
	const act = (row: Row, what: Act) => {
		if (what === "ask") return askFor(row);
		// It was there for what an agent said: that says nothing of whether it was important.
		const talked = errands.of(row.source, row.id);
		const asks = what === "done" && (talked === undefined || talked.over) ? feedback.asks(row) : undefined;
		void doIt(row, what).then((undo) => {
			const mine: NonNullable<typeof did> = {
				...{
					act: what,
					says: what === "important" ? tf(lifted.current ? "didMissed" : "noted") : t(DID[what]),
					undo,
				},
				...(what === "done"
					? {
							more: (["always", "quiet"] as const)
								.filter((each) => (each === "quiet" ? row.acts : (row.also ?? [])).includes(each as never))
								.map((each) => ({ act: each, run: () => act(row, each) })),
						}
					: {}),
			};
			setDid(mine);
			// Once it is known, if that is still what is said.
			void asks?.then((yes) => yes && setDid((now) => (now === mine ? { ...mine, asks: row } : now)));
		}, failed(what));
	};
	/** Each is one of its own: what one refuses is said, and the others go. */
	const all = async (rows: readonly Row[]) => {
		const undos = await Promise.allSettled(rows.map((row) => doIt(row, "done")));
		const done = undos.flatMap((each) => (each.status === "fulfilled" ? [each.value] : []));
		setDid({
			act: "done",
			says: t("didAll", done.length, rows.length - done.length),
			undo: async () => {
				await Promise.all(done.map((undo) => undo()));
			},
		});
	};
	/** How many times the person asked for what is in sight: again, of one already open, is to look again. */
	const [look, setLook] = useState(1);
	const contentOf = (pane: PaneId) => {
		const { source, id } = ofPane(pane);
		const service = services.find((each) => each.id === source);
		return service === undefined ? null : (
			<Conversation
				account={answers[source]?.account}
				id={id}
				look={shown === pane ? look : 0}
				reach={at.kind === "open" && shown === pane ? at.reach : undefined}
				row={known[pane]}
				answer={answers[source]}
				call={call.of === pane ? call.times : 0}
				onThere={() => {
					const row = known[pane];
					// Gone to, it was seen.
					if (row !== undefined) void doIt(row, "done").catch(() => undefined);
				}}
				foot={feedback.misses(known[pane]) ? <Missed onPress={() => act(known[pane]!, "important")} /> : null}
				onClose={(done) => {
					close([pane], true);
					if (done === undefined) return;
					setDid({ act: "closed", ...done });
					// Put away from inside, as from its row.
					const errand = errands.of(source, id);
					if (errand !== undefined && !errand.over) void errands.close(errand.id).catch(() => undefined);
				}}
				service={service}
				workspace={workspace}
			/>
		);
	};
	const list = settings ? (
		<FeedbackScreen feedback={feedback} onBack={() => setSettings(false)} />
	) : (
		<List
			answers={answers}
			attention={attention}
			filter={filter}
			apart={apart}
			misses={feedback.misses}
			onAct={act}
			onAll={(rows) => void all(rows)}
			onFilter={narrowTo}
			onSettings={() => setSettings(true)}
			onOpen={(row) => {
				const { source, id, reach, href, inside } = row;
				// Gone to, it was seen: the link itself takes one there.
				if (href !== undefined && inside !== true) return void doIt(row, "done").catch(() => undefined);
				place.current = scrollerOf(whole.current)?.scrollTop ?? 0;
				setCall((before) => ({ ...before, of: "" }));
				setLook((before) => before + 1);
				route.go({ kind: "open", source, id, ...(reach === undefined ? {} : { reach }) });
			}}
			open={at.kind === "open" ? `${at.source} ${at.id}` : ""}
			services={services}
			sorting={sorting}
			workspace={workspace}
		/>
	);
	const note =
		did === undefined ? null : (
			<output className={styles.note} data-inbox-note={did.act}>
				<span>{did.says}</span>
				{(did.more ?? []).map(({ act, run }) => (
					<Button data-inbox-tell={act} density="compact" hierarchy="tertiary" key={act} onClick={run}>
						{t(act)}
					</Button>
				))}
				{did.undo === undefined ? null : (
					<Button
						data-inbox-undo=""
						density="compact"
						hierarchy="tertiary"
						onClick={() => {
							did.undo!().then(() => setDid(undefined), failed(did.act));
						}}
					>
						{t("undo")}
					</Button>
				)}
				{did.asks === undefined ? null : (
					<WasIt onAnswer={(important) => answer(did.asks!, important, tf("noted"), did)} />
				)}
			</output>
		);
	const title = t("inbox");
	if (narrow)
		return (
			// biome-ignore lint/a11y/noStaticElementInteractions: its keys are short ways to the buttons in it.
			<div className={styles.phone} data-inbox-board="phone" onKeyDown={pressed} ref={whole} tabIndex={-1}>
				{feeds}
				{more}
				{shown === undefined ? null : (
					<div className={styles.back}>
						<IconButton
							aria-label={t("back")}
							data-inbox-back=""
							hierarchy="tertiary"
							onClick={() => route.go({ kind: "list" })}
						>
							<ArrowBackIcon />
						</IconButton>
						<span className={styles.muted}>{title}</span>
					</div>
				)}
				{shown === undefined ? list : contentOf(shown)}
				{note}
			</div>
		);
	// A tab of a service that is gone waits, out of sight, for it to come back.
	const there = panesOf(tree).filter((pane) => services.some(({ id }) => id === ofPane(pane).source));
	const panes = there.map((pane): Pane => {
		const { source } = ofPane(pane);
		const service = services.find((each) => each.id === source);
		const row = known[pane];
		return {
			pane,
			title: row === undefined ? (service?.title ?? "") : (row.subject ?? "") === "" ? row.who : row.subject!,
			closable: true,
			content: contentOf(pane),
			...(service === undefined ? {} : { icon: service.source.Icon }),
		};
	});
	/** The list has the whole width until something is opened. Its tabs are kept for the next one. */
	const reading = shown !== undefined && there.length > 0;
	return (
		// biome-ignore lint/a11y/noStaticElementInteractions: its keys are short ways to the buttons in it.
		<div className={styles.board} data-inbox-board="desktop" onKeyDown={pressed} ref={whole} tabIndex={-1}>
			{feeds}
			{more}
			<header
				className={styles.head}
				ref={bar}
				style={{ paddingInlineStart: room.start, paddingInlineEnd: room.end }}
			>
				{reading ? (
					<IconButton
						aria-label={t("back")}
						data-inbox-back=""
						density="compact"
						hierarchy="tertiary"
						onClick={() => route.go({ kind: "list" })}
						title={t("back")}
					>
						<ArrowBackIcon />
					</IconButton>
				) : null}
				<h2 className={styles.heading}>{title}</h2>
			</header>
			<div className={styles.sides} data-reading={reading ? "" : undefined}>
				<div className={styles.side}>
					{list}
					{note}
				</div>
				{reading ? (
					<div className={styles.open}>
						<PaneLayout
							focused={shown}
							onChange={(edit) =>
								keep((before) => ({ tree: applyPaneEdit(before.tree, edit) ?? before.tree }) as Stored)
							}
							onClose={close}
							onFocus={(pane, { by }) => {
								const next = { kind: "open", ...ofPane(pane) } as const;
								if (by === "tab") route.go(next);
								else route.replace(next);
							}}
							panes={panes}
							tree={tree}
						/>
					</div>
				) : null}
			</div>
		</div>
	);
}

/** The service's own view and, under it, what is always said the same way: from where an answer goes out, and to whom. */
function Conversation({
	service: { id: name, title, source },
	id,
	look,
	reach,
	row,
	account,
	foot,
	workspace,
	answer,
	call,
	onThere,
	onClose,
}: {
	readonly answer: SourceAnswer | undefined;
	readonly call: number;
	readonly onThere: () => void;
	readonly service: Service;
	readonly id: string;
	readonly look: number;
	readonly reach: string | undefined;
	readonly row: Row | undefined;
	readonly account: SourceAccount | undefined;
	readonly foot: ReactNode;
	readonly workspace: WorkspaceId;
	readonly onClose: ComponentProps<Service["source"]["View"]>["onClose"];
}) {
	const { t } = useMessages(messages);
	const from = row?.account ?? account;
	const [handed, setHanded] = useState<ComponentProps<typeof AgentChat>>();
	const host = useHost();
	const failed = (
		<p className={styles.pick} data-inbox-failed={name}>
			{t("failed")} {name === AGENTS ? <PiInboxLink request={id} workspace={workspace} /> : null}
		</p>
	);
	return (
		<div className={styles.conversation} data-inbox-conversation={name}>
			<div className={styles.filled}>
				{row?.href === undefined ? null : <Told onThere={onThere} row={row} />}
				<Handed value={setHanded}>
					<Guard instead={failed} key={id} {...(name === AGENTS ? { onFail: requestsBroke } : {})}>
						<source.View
							id={id}
							look={look}
							{...(onClose === undefined ? {} : { onClose })}
							{...(reach === undefined ? {} : { reach })}
							workspace={workspace}
						/>
					</Guard>
				</Handed>
			</div>
			{foot}
			{/* A mail says from whom and to whom in its own editor: they may be others than those of its row. */}
			{source.answers === false ? (
				<p className={styles.from} data-inbox-via={name}>
					<source.Icon />
					<span>{t("cantAnswer", title)}</span>
				</p>
			) : source.asides === true || name === MAIL.id || row === undefined || from === undefined ? null : (
				<p className={styles.from} data-inbox-via={name}>
					<source.Icon />
					<span>
						{t("goesOut", title, [from.name, from.address].filter(Boolean).join(" · "))}{" "}
						<b>{t("goesTo", row.who)}</b>
					</span>
				</p>
			)}
			{name === AGENTS || row === undefined ? null : (
				<AgentChat
					about={{ source: name, id, who: row.who, subject: row.subject ?? "" }}
					call={call}
					give={async (whole) =>
						(await host.root(async () => answer?.give?.(id, whole), BACKGROUND_CONTEXT)) ?? rowGiven(row)
					}
					ideas={ideasOf(source, row)}
					onDraft={answer?.draft === undefined ? undefined : (text) => answer.draft!(id, text)}
					reads={source.reads === true}
					whole={source.whole === true}
					{...handed}
				/>
			)}
		</div>
	);
}

/** What only tells: what it says, and the way to where it is. */
function Told({
	row: { who, subject = "", start, reason = "", href },
	onThere,
}: {
	readonly row: Row;
	readonly onThere: () => void;
}) {
	const { t } = useMessages(messages);
	return (
		<article className={styles.tells} data-inbox-told="">
			<h3>{who}</h3>
			{[...new Set([subject, start, reason])]
				.filter((each) => each !== "" && each !== who)
				.map((each) => (
					<p key={each}>{each}</p>
				))}
			<a className={styles.link} data-inbox-there="" href={href} onClick={onThere}>
				{t("there")}
			</a>
		</article>
	);
}
