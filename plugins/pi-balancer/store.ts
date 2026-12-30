// What must outlive a restart: the places held for sessions being opened, those that wait for one (`queue.ts`), the
// sessions that take none (captains and architects), and who each machine last said it is. A machine's id in Pi may come to stand for another machine (a Pi
// restored on another computer: its This device), so what is stored of one only tells that it changed: it never makes
// two machines one.

import {
	arr,
	bool,
	EpochMs,
	epochNow,
	type FacetHost,
	int,
	json,
	lit,
	method,
	nul,
	num,
	obj,
	oneOf,
	opt,
	type PiRoamPrincipal,
	queries,
	query,
	SessionId,
	type Static,
	str,
	type Tx,
	union,
} from "@earendil-works/pi-roam/v1";
import { MachineId } from "@earendil-works/pi-roam/v1/environments";
import { type FileView, Hardware } from "./contract.ts";
import { isAnother } from "./measure.ts";
import { balancerPlugin } from "./plugin.ts";

/** A place kept for a session being opened: `session` once it is made, `""` before. */
const HOLD = { id: str(), machine: MachineId, session: union([SessionId, lit("")]), at: EpochMs };
export const Hold = obj(HOLD);

const HoldTable = balancerPlugin.table("holds", {
	version: 1,
	columns: { id: str(), machine: str<MachineId>(), session: str(), at: EpochMs },
	key: ["id"],
});
/** What the work of a session is said to need, by its place's id: kept longer than the place. */
export const Need = obj({ ...HOLD, ramGb: num() });
const NeedTable = balancerPlugin.table("needs", {
	version: 1,
	columns: { id: str(), machine: str<MachineId>(), session: str(), at: EpochMs, ramGb: num() },
	key: ["id"],
});

/** A session that waits for a machine. */
const KEPT = {
	/** Given by whoever asks (`origin`): asked again with it, it is the same one. */
	id: str(),
	origin: str(),
	name: str(),
	/** Who asked, in words. */
	by: str(),
	/** As JSON: whose rights it is made with and where, what is wanted of the machine, and what `origin` keeps with it. */
	asker: str(),
	asked: str(),
	extra: str(),
	urgent: bool(),
	/** The lower, the sooner. */
	rank: num(),
	at: EpochMs,
	why: str(),
	/** The machines it may use once they have room, as last seen. */
	fits: json(arr(MachineId), { version: 1 }),
	/** The machine it was given and since when; `""` and 0 while it waits. Its place there is held under `id`. */
	machine: str(),
	given: int(),
	reason: str(),
	/** How often it was given a machine and nothing came of it. */
	tries: int(),
};
const QueueTable = balancerPlugin.table("queue", { version: 1, columns: KEPT, key: ["id"] });
export const Kept = obj({ ...KEPT, fits: arr(MachineId) });
export type Kept = Static<typeof Kept>;

/** Machines past their limits: since when, whether Pi's owner was told, and since when they are well again (0: no). */
const StrainTable = balancerPlugin.table("strains", {
	version: 1,
	columns: { machine: str<MachineId>(), since: int(), told: bool(), well: int() },
	key: ["machine"],
});
export const Strain = obj({ machine: MachineId, since: int(), told: bool(), well: int() });
export type Strain = Static<typeof Strain>;

const LeadTable = balancerPlugin.table("leads", { version: 1, columns: { session: SessionId }, key: ["session"] });
const IdentityTable = balancerPlugin.table("identities", {
	version: 1,
	columns: { machine: str<MachineId>(), identity: str() },
	key: ["machine"],
});

/** Machines set by a person that another machine answers for now, until a person sets them again. */
const ChangeTable = balancerPlugin.table("changes", {
	version: 1,
	columns: { machine: str<MachineId>(), at: EpochMs },
	key: ["machine"],
});

/** rstack's file, one row once there was one (`id` is always the same): `last`, its last valid text, `""` for none. */
const FileTable = balancerPlugin.table("file", {
	version: 1,
	columns: { id: str(), path: str(), last: str(), status: str<FileStatus>(), problem: str() },
	key: ["id"],
});
const THE_FILE = "dispatch";
type FileStatus = FileView["status"];
const FileRow = obj({ path: str(), last: str(), status: oneOf("ok", "invalid", "missing"), problem: str() });

/** What each machine is made of, as it last told: the Settings show the limit that comes from it. */
const HardwareTable = balancerPlugin.table("hardware", {
	version: 1,
	columns: { machine: str<MachineId>(), cores: int(), ramTotalGb: num() },
	key: ["machine"],
});

/** The worktree of each session made with a repo, kept after the session is deleted: its folder is still there. */
const TREE = {
	session: SessionId,
	machine: str<MachineId>(),
	/** The session's own, which Pi made empty for it; its real path once `ready`. */
	folder: str(),
	/** `owner/name`, in lower case. */
	repo: str(),
	/** As its folder was last seen (`contract.server.ts`); `making`: not over; `unknown`: it is looked at again. */
	state: str<TreeState>(),
	why: str(),
	/** The branch wanted, and the one it was given; `""`: at a commit, on none. */
	asked: str(),
	branch: str(),
	/** The commit it began at; before it is ready, the one asked for. */
	commit: str(),
	/** The repo's main branch then. */
	main: str(),
	/** The clone behind it, its real path; `""` before. */
	clone: str(),
	/** The pull request asked for, or the one its session opened; 0: none known. */
	pr: int(),
	/** How what is said of it is known: `made` by the try that told, `found` by another, `later`: after it was `unknown`. */
	how: str<TreeHow>(),
	/** What was asked for: a commit (`""`: none), a pull request (0: none), and the newest of it, if it was looked up. */
	wants: str(),
	wantsPr: int(),
	tip: str(),
	/** What isn't in one just made: `lfs`, `submodules`, `branch`. And `own`: it has a git of its own, no worktree. */
	notes: json(arr(str()), { version: 1 }),
	at: EpochMs,
	tries: int(),
	tried: EpochMs,
	/** Its agents were told it was still being made: they hear when it is over. */
	awaited: bool(),
};
const TREE_STATES = ["making", "ready", "none", "other", "unknown"] as const;
type TreeState = (typeof TREE_STATES)[number];
const TREE_HOWS = ["made", "found", "later"] as const;
type TreeHow = (typeof TREE_HOWS)[number];
const TreeTable = balancerPlugin.table("worktrees", { version: 1, columns: TREE, key: ["session"] });
export const Tree = obj({
	...{ ...TREE, machine: MachineId, notes: arr(str()) },
	...{ state: oneOf(...TREE_STATES), how: oneOf(...TREE_HOWS) },
});
export type Tree = Static<typeof Tree>;
const MaybeTree = union([Tree, nul()]);

/** `""`: it answered, with no identity to tell. */
const Identity = obj({ machine: MachineId, identity: str() });

const NEW_KEPT = {
	...{ id: str(), origin: str(), name: str(), by: str(), asker: str(), asked: str(), extra: str() },
	...{ urgent: bool(), why: str(), fits: arr(MachineId) },
};

export const BalancerStore = balancerPlugin.local("store", {
	version: 5,
	params: {},
	members: {
		all: method(obj({}), obj({ holds: arr(Hold), needs: arr(Need), leads: arr(SessionId), changed: arr(MachineId) })),
		dropNeeds: method(obj({ ids: arr(str()) })),
		queue: queries(Kept, { all: obj({}) }),
		waiting: method(obj({}), arr(Kept)),
		/** Puts one last; one that is there already stays as it is. */
		enqueue: method(obj({ row: obj(NEW_KEPT) })),
		/** What was seen of one that waits. */
		seen: method(obj({ id: str(), why: str(), fits: arr(MachineId) })),
		/** What its origin keeps with it. */
		keepWith: method(obj({ id: str(), extra: str() })),
		/** Gives it `machine`, its place there held in the same commit. `false`: it is gone, or has one. */
		give: method(obj({ id: str(), machine: MachineId, reason: str(), ramGb: num() }), bool()),
		/**
		 * Nothing came of it: its place is given back and it waits again, where it was, or `last`. `counts`: it was a try, of
		 * the few it has.
		 */
		takeBack: method(obj({ id: str(), why: str(), counts: bool(), last: bool() })),
		/** Takes out one that still waits; `false`: it is gone, or has its machine already. */
		cancel: method(obj({ id: str() }), bool()),
		/** `held`: its place is the session's that was made. */
		unqueue: method(obj({ id: str(), held: bool() })),
		move: method(obj({ id: str(), to: oneOf("first", "up", "down") })),
		strains: method(obj({}), arr(Strain)),
		strain: method(obj({ row: Strain })),
		unstrain: method(obj({ machine: MachineId })),
		/** The machines another one answers for now, live. */
		changes: queries(MachineId, { all: obj({}) }),
		/** Keeps a place on `machine` from now. */
		hold: method(obj({ id: str(), machine: MachineId, ramGb: opt(num()) })),
		/** The session `id`'s place was kept for is made; `lead`: it takes none. */
		made: method(obj({ id: str(), session: SessionId })),
		drop: method(obj({ ids: arr(str()) })),
		lead: method(obj({ session: SessionId })),
		/**
		 * Notes who each machine says it is. One that is another machine than before loses the places held on it, and is
		 * `changed` when a person had set it (`set`).
		 */
		confirm: method(obj({ told: arr(Identity), set: arr(MachineId), hardware: arr(Hardware) })),
		file: queries(FileRow, { all: obj({}) }),
		/** What reading the file gave; one missing that never was there, nor `named` by RSTACK_DISPATCH, is no file. */
		noteFile: method(
			obj({
				path: str(),
				named: bool(),
				read: union([
					obj({ kind: lit("ok"), text: str() }),
					obj({ kind: lit("invalid"), problem: str() }),
					obj({ kind: lit("missing") }),
				]),
			}),
		),
		forgetFile: method(obj({})),
		hardware: queries(Hardware, { all: obj({}) }),
		/** A person said what these are to do. */
		settle: method(obj({ machines: arr(MachineId) })),
		/** Notes that a session is to have a worktree; `false`: it was noted before, and stays as it is. */
		addTree: method(
			obj({
				row: obj({
					...{ session: SessionId, machine: MachineId, folder: str(), repo: str() },
					...{ branch: str(), commit: str(), pr: int() },
				}),
			}),
			bool(),
		),
		tree: method(obj({ session: SessionId }), MaybeTree),
		/** The oldest first; `open`: only those `making` or `unknown`. */
		trees: method(obj({ open: opt(bool()) }), arr(Tree)),
		/**
		 * Gives the session of a repository a branch no other has, the one wanted or it with a number: not on GitHub
		 * (`taken`), nor given to another session, on any machine. Asked again it is the same one. `""`: it wants none.
		 */
		nameTree: method(obj({ session: SessionId, taken: arr(str()) }), str()),
		/** One more try begins; `null`: it is over. */
		tryTree: method(obj({ session: SessionId }), MaybeTree),
		/** Nothing came of a try, or of a look, and there will be another. */
		noteTree: method(obj({ session: SessionId, why: str() })),
		endTree: method(
			obj({
				...{
					session: SessionId,
					state: oneOf("ready", "none", "other", "unknown"),
					why: str(),
					folder: opt(str()),
					clone: opt(str()),
				},
				...{ commit: opt(str()), branch: opt(str()), main: opt(str()), notes: opt(arr(str())) },
				...{ how: opt(oneOf(...TREE_HOWS)), tip: opt(str()) },
			}),
			MaybeTree,
		),
		/** Its agents go on without it for now; answers it as it is. */
		awaitTree: method(obj({ session: SessionId }), MaybeTree),
		pullTree: method(obj({ session: SessionId, pr: int() })),
		forgetTree: method(obj({ session: SessionId })),
		/** A session deleted for good. */
		forget: method(obj({ session: SessionId })),
	},
});

/** After this long waiting, one is as urgent as those asked to be. */
const URGENT_MS = 2 * 60 * 60_000;
export const isUrgent = ({ urgent, at }: Pick<Kept, "urgent" | "at">, now = epochNow()) =>
	urgent || now - at > URGENT_MS;
/** Those that wait, the next one first: the urgent ones, then as they came. */
export function inOrder(all: readonly Kept[]): Kept[] {
	const now = epochNow();
	const late = (row: Kept) => Number(!isUrgent(row, now));
	return [...all].sort((a, b) => late(a) - late(b) || a.rank - b.rank);
}

export function serveStore(host: FacetHost<PiRoamPrincipal>): void {
	host.serve(BalancerStore, (_params, self) => {
		const holds = self.table(HoldTable);
		const needs = self.table(NeedTable);
		const queue = self.table(QueueTable);
		const strains = self.table(StrainTable);
		const allKept = async (tx: Tx): Promise<Kept[]> => {
			const all: Kept[] = [];
			for await (const row of tx.rows(queue, query(QueueTable))) all.push({ ...row, fits: [...row.fits] });
			return inOrder(all);
		};
		/** Without the session made there its need goes with its place. */
		const dropHold = (tx: Tx, id: string) => {
			tx.delete(holds, { id });
			tx.delete(needs, { id });
		};
		const keep = (tx: Tx, id: string, machine: MachineId, ramGb: number) => {
			const at = epochNow();
			tx.put(holds, { id, machine, session: "", at });
			if (ramGb > 0) tx.put(needs, { id, machine, session: "", at, ramGb });
		};
		const leads = self.table(LeadTable);
		const identities = self.table(IdentityTable);
		const changes = self.table(ChangeTable);
		const hardware = self.table(HardwareTable);
		const files = self.table(FileTable);
		const trees = self.table(TreeTable);
		/** Writes `change` to the worktree of `session`, `null` for none; answers it as it is then. */
		const changeTree = async (tx: Tx, session: SessionId, change: (row: Tree) => Partial<Tree> | null) => {
			const found = await tx.get(trees, { session });
			if (found === undefined) return null;
			const row = { ...found, notes: [...found.notes] };
			const changed = change(row);
			if (changed === null) return null;
			if (Object.keys(changed).length > 0) tx.update(trees, { session }, changed);
			return { ...row, ...changed };
		};
		return {
			all: (_args, ctx) =>
				self.tx(async (tx) => {
					const all = { holds: [], needs: [], leads: [], changed: [] } as {
						holds: Static<typeof Hold>[];
						needs: Static<typeof Need>[];
						leads: SessionId[];
						changed: MachineId[];
					};
					for await (const row of tx.rows(holds, query(HoldTable)))
						all.holds.push({ ...row, session: row.session as SessionId | "" });
					for await (const row of tx.rows(needs, query(NeedTable)))
						all.needs.push({ ...row, session: row.session as SessionId | "" });
					for await (const { session } of tx.rows(leads, query(LeadTable))) all.leads.push(session);
					for await (const { machine } of tx.rows(changes, query(ChangeTable))) all.changed.push(machine);
					return all;
				}, ctx),
			changes: self.queries(
				changes,
				{ map: ({ machine }) => machine, reads: ["machine"] },
				{ all: (_args: Record<never, never>) => query(ChangeTable) },
			),
			file: self.queries(
				files,
				{
					map: ({ path, last, status, problem }) => ({ path, last, status, problem }),
					reads: ["path", "last", "status", "problem"],
				},
				{ all: (_args: Record<never, never>) => query(FileTable) },
			),
			noteFile: ({ path, named, read }, ctx) =>
				self.tx(async (tx) => {
					const before = await tx.get(files, { id: THE_FILE });
					if (read.kind === "missing" && before === undefined && !named) return null;
					const next = {
						id: THE_FILE,
						path,
						// What it said last holds until it says something else that is valid.
						last: read.kind === "ok" ? read.text : (before?.last ?? ""),
						status: read.kind,
						problem: read.kind === "invalid" ? read.problem : "",
					};
					if (
						before?.path !== next.path ||
						before.last !== next.last ||
						before.status !== next.status ||
						before.problem !== next.problem
					)
						tx.put(files, next);
					return null;
				}, ctx),
			forgetFile: (_args, ctx) =>
				self.tx(async (tx) => {
					tx.delete(files, { id: THE_FILE });
					return null;
				}, ctx),
			hardware: self.queries(
				hardware,
				{ map: (row) => row, reads: ["machine", "cores", "ramTotalGb"] },
				{ all: (_args: Record<never, never>) => query(HardwareTable) },
			),
			dropNeeds: ({ ids }, ctx) =>
				self.tx(async (tx) => {
					for (const id of ids) tx.delete(needs, { id });
					return null;
				}, ctx),
			queue: self.queries(
				queue,
				{
					map: (row) => ({ ...row, fits: [...row.fits] }),
					reads: Object.keys(KEPT) as (keyof typeof KEPT)[],
				},
				{ all: (_args: Record<never, never>) => query(QueueTable) },
			),
			waiting: (_args, ctx) => self.tx(allKept, ctx),
			enqueue: ({ row }, ctx) =>
				self.tx(async (tx) => {
					if ((await tx.get(queue, { id: row.id })) !== undefined) return null;
					const rank = Math.max(0, ...(await allKept(tx)).map((each) => each.rank)) + 1;
					tx.put(queue, { ...row, rank, at: epochNow(), machine: "", given: 0, reason: "", tries: 0 });
					return null;
				}, ctx),
			seen: ({ id, why, fits }, ctx) =>
				self.tx(async (tx) => {
					const row = await tx.get(queue, { id });
					if (row === undefined || (row.why === why && String(row.fits) === String(fits))) return null;
					tx.update(queue, { id }, { why, fits });
					return null;
				}, ctx),
			keepWith: ({ id, extra }, ctx) =>
				self.tx(async (tx) => {
					if ((await tx.get(queue, { id })) !== undefined) tx.update(queue, { id }, { extra });
					return null;
				}, ctx),
			give: ({ id, machine, reason, ramGb }, ctx) =>
				self.tx(async (tx) => {
					const row = await tx.get(queue, { id });
					if (row === undefined || row.machine !== "") return false;
					tx.update(queue, { id }, { machine, reason, given: epochNow() });
					keep(tx, id, machine, ramGb);
					return true;
				}, ctx),
			cancel: ({ id }, ctx) =>
				self.tx(async (tx) => {
					const row = await tx.get(queue, { id });
					if (row === undefined || row.machine !== "") return false;
					tx.delete(queue, { id });
					return true;
				}, ctx),
			takeBack: ({ id, why, counts, last }, ctx) =>
				self.tx(async (tx) => {
					const row = await tx.get(queue, { id });
					if (row === undefined || row.machine === "") return null;
					const rank = last ? Math.max(...(await allKept(tx)).map((each) => each.rank)) + 1 : row.rank;
					const tries = row.tries + (counts ? 1 : 0);
					tx.update(queue, { id }, { machine: "", given: 0, reason: "", why, rank, tries });
					dropHold(tx, id);
					return null;
				}, ctx),
			unqueue: ({ id, held }, ctx) =>
				self.tx(async (tx) => {
					const row = await tx.get(queue, { id });
					tx.delete(queue, { id });
					if (!held && row !== undefined && row.machine !== "") dropHold(tx, id);
					return null;
				}, ctx),
			move: ({ id, to }, ctx) =>
				self.tx(async (tx) => {
					const all = await allKept(tx);
					const from = all.findIndex((row) => row.id === id);
					if (from === -1) return null;
					const at = to === "first" ? 0 : Math.max(0, Math.min(all.length - 1, from + (to === "up" ? -1 : 1)));
					const [row] = all.splice(from, 1);
					all.splice(at, 0, row!);
					// As a person put them, whatever each was asked with: those above an urgent one are urgent too.
					const last = all.findLastIndex((each) => isUrgent(each));
					for (const [place, each] of all.entries())
						tx.update(queue, { id: each.id }, { rank: place + 1, urgent: place <= last });
					return null;
				}, ctx),
			strains: (_args, ctx) =>
				self.tx(async (tx) => {
					const all: Strain[] = [];
					for await (const row of tx.rows(strains, query(StrainTable))) all.push(row);
					return all;
				}, ctx),
			strain: ({ row }, ctx) =>
				self.tx(async (tx) => {
					tx.put(strains, row);
					return null;
				}, ctx),
			unstrain: ({ machine }, ctx) =>
				self.tx(async (tx) => {
					tx.delete(strains, { machine });
					return null;
				}, ctx),
			hold: ({ id, machine, ramGb }, ctx) =>
				self.tx(async (tx) => {
					keep(tx, id, machine, ramGb ?? 0);
					return null;
				}, ctx),
			made: ({ id, session }, ctx) =>
				self.tx(async (tx) => {
					if ((await tx.get(holds, { id })) !== undefined) tx.update(holds, { id }, { session });
					if ((await tx.get(needs, { id })) !== undefined) tx.update(needs, { id }, { session });
					return null;
				}, ctx),
			drop: ({ ids }, ctx) =>
				self.tx(async (tx) => {
					for (const id of ids) {
						const hold = await tx.get(holds, { id });
						tx.delete(holds, { id });
						// A session that was made goes on needing it.
						if (hold?.session === "") tx.delete(needs, { id });
					}
					return null;
				}, ctx),
			lead: ({ session }, ctx) =>
				self.tx(async (tx) => {
					tx.put(leads, { session });
					return null;
				}, ctx),
			confirm: ({ told, set, hardware: made }, ctx) =>
				self.tx(async (tx) => {
					for (const row of made) {
						const before = await tx.get(hardware, { machine: row.machine });
						if (before?.cores !== row.cores || before.ramTotalGb !== row.ramTotalGb) tx.put(hardware, row);
					}
					for (const { machine, identity } of told) {
						const before = await tx.get(identities, { machine });
						if (before?.identity === identity) continue;
						tx.put(identities, { machine, identity });
						if (before === undefined || !isAnother(before.identity, identity)) continue;
						if (set.includes(machine)) tx.put(changes, { machine, at: epochNow() });
						for await (const hold of tx.rows(holds, query(HoldTable)))
							if (hold.machine === machine) dropHold(tx, hold.id);
					}
					return null;
				}, ctx),
			addTree: ({ row: { branch, ...row } }, ctx) =>
				self.tx(async (tx) => {
					if ((await tx.get(trees, { session: row.session })) !== undefined) return false;
					const since = { at: epochNow(), tries: 0, tried: epochNow(), awaited: false };
					const empty = { state: "making" as const, why: "", branch: "", main: "", clone: "", notes: [] };
					const asked = { asked: branch, wants: row.commit, wantsPr: row.pr, tip: "", how: "found" as const };
					tx.put(trees, { ...row, ...empty, ...since, ...asked });
					return true;
				}, ctx),
			tree: ({ session }, ctx) => self.tx((tx) => changeTree(tx, session, () => ({})), ctx),
			trees: ({ open = false }, ctx) =>
				self.tx(async (tx) => {
					const all: Tree[] = [];
					for await (const row of tx.rows(trees, query(TreeTable)))
						if (!open || row.state === "making" || row.state === "unknown")
							all.push({ ...row, notes: [...row.notes] });
					return all.sort((a, b) => a.at - b.at);
				}, ctx),
			nameTree: ({ session, taken }, ctx) =>
				self.tx(async (tx) => {
					const row = await tx.get(trees, { session });
					if (row === undefined || row.asked === "") return "";
					const used = new Set(taken);
					if (row.branch !== "" && !used.has(row.branch)) return row.branch;
					for await (const each of tx.rows(trees, query(TreeTable)))
						if (each.repo === row.repo && each.session !== session && each.branch !== "") used.add(each.branch);
					let branch = row.asked;
					for (let number = 2; used.has(branch); number++) branch = `${row.asked}-${number}`;
					tx.update(trees, { session }, { branch });
					return branch;
				}, ctx),
			tryTree: ({ session }, ctx) =>
				self.tx(
					(tx) =>
						changeTree(tx, session, ({ state, tries }) =>
							state === "making" ? { tries: tries + 1, tried: epochNow() } : null,
						),
					ctx,
				),
			noteTree: ({ session, why }, ctx) =>
				self.tx(async (tx) => {
					await changeTree(tx, session, () => ({ why, tried: epochNow() }));
					return null;
				}, ctx),
			endTree: ({ session, ...end }, ctx) =>
				self.tx((tx) => changeTree(tx, session, () => ({ ...end, tried: epochNow() })), ctx),
			awaitTree: ({ session }, ctx) =>
				self.tx((tx) => changeTree(tx, session, ({ state }) => (state === "making" ? { awaited: true } : {})), ctx),
			pullTree: ({ session, pr }, ctx) =>
				self.tx(async (tx) => {
					await changeTree(tx, session, () => ({ pr }));
					return null;
				}, ctx),
			forgetTree: ({ session }, ctx) =>
				self.tx(async (tx) => {
					tx.delete(trees, { session });
					return null;
				}, ctx),
			settle: ({ machines }, ctx) =>
				self.tx(async (tx) => {
					for (const machine of machines) tx.delete(changes, { machine });
					return null;
				}, ctx),
			forget: ({ session }, ctx) =>
				self.tx(async (tx) => {
					tx.delete(leads, { session });
					return null;
				}, ctx),
		};
	});
}
