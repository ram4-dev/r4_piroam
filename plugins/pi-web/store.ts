// What stays when Pi stops, by person: the copy of what each site saved, and what they pinned. And which addresses the
// bridge has open, so that one left by a Pi that stopped at once is closed at the next start.
import { gunzipSync, gzipSync } from "node:zlib";
import {
	and,
	arr,
	eq,
	type FacetHost,
	int,
	method,
	obj,
	oneOf,
	type PiRoamPrincipal,
	queries,
	query,
	str,
	WorkspaceId,
} from "@earendil-works/pi-roam/v1";
import { ForwardId } from "@earendil-works/pi-roam/v1/ports";
import { SiteId } from "./contract.ts";
import { verdict } from "./copy.ts";
import { webPlugin } from "./plugin.ts";

/** `body`: the JSON of the site's `localStorage`, packed. `rev` goes up with each change; `by` and `seq`: whose it was.
 * One that is deleted leaves its row, empty (`body` `""`) and with a number of its own: no number is ever used again. */
const Copies = webPlugin.table("copies", {
	version: 1,
	columns: { site: SiteId, person: str(), rev: int(), at: int(), size: int(), body: str(), by: str(), seq: int() },
	key: ["site", "person"],
});
const PinRows = webPlugin.table("pins", {
	version: 1,
	columns: { person: str(), site: SiteId, workspace: WorkspaceId, at: int() },
	key: ["person", "site"],
});
const Forwards = webPlugin.table("forwards", { version: 1, columns: { forward: str<ForwardId>() }, key: ["forward"] });

/** What Pi's page may frame: each site shown by itself (`of` its id), and where the bridge's addresses are (`BRIDGE`). */
const Sources = webPlugin.table("sources", { version: 1, columns: { of: str(), source: str() }, key: ["of"] });
export const BRIDGE = "bridge";
const Source = obj({ of: str(), source: str() });

const Whose = { site: SiteId, person: str() };
const Meta = obj({ rev: int(), at: int(), size: int() });
const Pin = obj({ site: SiteId, workspace: WorkspaceId, at: int() });
export const Store = webPlugin.local("store", {
	version: 1,
	params: {},
	members: {
		copies: queries(Meta, { of: obj(Whose) }),
		pins: queries(Pin, { of: obj({ person: str() }), one: obj(Whose) }),
		/** `rev` 0: there is none. */
		copy: method(obj(Whose), obj({ rev: int(), text: str() })),
		/**
		 * Keeps `text`, number `seq` of opening `by`, only over the revision it started from (`base`), or over an earlier one
		 * of that same opening: a confirmation that got lost. Else `newer`, and nothing changes.
		 */
		keep: method(
			obj({ ...Whose, text: str(), base: int(), by: str(), seq: int(), at: int() }),
			obj({ kind: oneOf("kept", "newer", "gone"), rev: int(), at: int() }),
		),
		/** For one that doesn't fit: whether it follows what there is, by the same rule. */
		place: method(
			obj({ ...Whose, base: int(), by: str(), seq: int() }),
			obj({ kind: oneOf("big", "newer", "gone"), rev: int(), at: int() }),
		),
		forget: method(obj({ ...Whose, at: int() })),
		pin: method(obj({ ...Whose, workspace: WorkspaceId, at: int() })),
		unpin: method(obj(Whose)),
		sources: queries(Source, { all: obj({}) }),
		/** `source` `""`: none. */
		allow: method(Source),
		/** Everything of a site that is gone. */
		clear: method(obj({ site: SiteId })),
		/** Everything of people who are gone. */
		removed: method(obj({ persons: arr(str()) })),
		forwards: method(obj({}), arr(ForwardId)),
		opened: method(obj({ forward: ForwardId })),
		shut: method(obj({ forward: ForwardId })),
	},
});

export function serveStore(host: FacetHost<PiRoamPrincipal>): void {
	host.serve(Store, (_params, self) => {
		const copies = self.table(Copies);
		const pins = self.table(PinRows);
		const forwards = self.table(Forwards);
		const sources = self.table(Sources);
		return {
			copies: self.queries(
				copies,
				{ map: ({ rev, at, size }) => ({ rev, at, size }), reads: ["rev", "at", "size"] },
				{
					of: ({ site, person }) =>
						query(Copies)
							.where((row) => and(eq(row.site, site), eq(row.person, person)))
							.orderBy((row) => row.person, "asc"),
				},
			),
			pins: self.queries(
				pins,
				{ map: ({ site, workspace, at }) => ({ site, workspace, at }) },
				{
					of: ({ person }) =>
						query(PinRows)
							.where((row) => eq(row.person, person))
							.orderBy((row) => row.site, "asc"),
					one: ({ site, person }) =>
						query(PinRows)
							.where((row) => and(eq(row.person, person), eq(row.site, site)))
							.orderBy((row) => row.site, "asc"),
				},
			),
			sources: self.queries(
				sources,
				{ map: (row) => row },
				{ all: (_args) => query(Sources).orderBy((row) => row.of, "asc") },
			),
			allow: (row, ctx) =>
				self.tx(async (tx) => {
					if (row.source === "") tx.delete(sources, { of: row.of });
					else if ((await tx.get(sources, { of: row.of }))?.source !== row.source) tx.put(sources, row);
					return null;
				}, ctx),
			copy: (key, ctx) =>
				self.tx(async (tx) => {
					const row = await tx.get(copies, key);
					return row === undefined || row.body === ""
						? { rev: row?.rev ?? 0, text: "" }
						: { rev: row.rev, text: gunzipSync(Buffer.from(row.body, "base64")).toString("utf8") };
				}, ctx),
			keep: ({ site, person, text, base, by, seq, at }, ctx) => {
				const body = gzipSync(text).toString("base64");
				return self.tx(async (tx) => {
					const row = await tx.get(copies, { site, person });
					const rev = row?.rev ?? 0;
					const said = row?.body === body ? "had" : verdict(row, { by, seq, base });
					if (row !== undefined && said !== "write")
						return {
							kind:
								said === "had" ? ("kept" as const) : row.body === "" ? ("gone" as const) : ("newer" as const),
							...{ rev, at: row.at },
						};
					const next = Math.max(rev, base) + 1;
					tx.put(copies, { site, person, rev: next, at, size: Buffer.byteLength(text), body, by, seq });
					return { kind: "kept" as const, rev: next, at };
				}, ctx);
			},
			place: ({ site, person, by, seq, base }, ctx) =>
				self.tx(async (tx) => {
					const row = await tx.get(copies, { site, person });
					const { rev = 0, at = 0 } = row ?? {};
					if (row === undefined || verdict(row, { by, seq, base }) !== "newer")
						return { kind: "big" as const, rev, at };
					return { kind: row.body === "" ? ("gone" as const) : ("newer" as const), rev, at };
				}, ctx),
			forget: ({ site, person, at }, ctx) =>
				self.tx(async (tx) => {
					const row = await tx.get(copies, { site, person });
					if (row !== undefined && row.body !== "")
						tx.put(copies, { ...row, rev: row.rev + 1, at, size: 0, body: "", by: "", seq: 0 });
					return null;
				}, ctx),
			pin: (row, ctx) =>
				self.tx(async (tx) => {
					if ((await tx.get(pins, { person: row.person, site: row.site })) === undefined) tx.put(pins, row);
					return null;
				}, ctx),
			unpin: ({ site, person }, ctx) =>
				self.tx(async (tx) => {
					tx.delete(pins, { person, site });
					return null;
				}, ctx),
			clear: ({ site }, ctx) =>
				self.tx(async (tx) => {
					for await (const { person } of tx.rows(
						copies,
						query(Copies).where((row) => eq(row.site, site)),
					))
						tx.delete(copies, { site, person });
					for await (const row of tx.rows(pins, query(PinRows)))
						if (row.site === site) tx.delete(pins, { person: row.person, site });
					tx.delete(sources, { of: site });
					return null;
				}, ctx),
			removed: ({ persons }, ctx) =>
				self.tx(async (tx) => {
					for await (const { site, person } of tx.rows(copies, query(Copies)))
						if (persons.includes(person)) tx.delete(copies, { site, person });
					for await (const { site, person } of tx.rows(pins, query(PinRows)))
						if (persons.includes(person)) tx.delete(pins, { site, person });
					return null;
				}, ctx),
			forwards: (_args, ctx) =>
				self.tx(async (tx) => {
					const all: ForwardId[] = [];
					for await (const { forward } of tx.rows(forwards, query(Forwards))) all.push(forward);
					return all;
				}, ctx),
			opened: (row, ctx) =>
				self.tx(async (tx) => {
					tx.put(forwards, row);
					return null;
				}, ctx),
			shut: (key, ctx) =>
				self.tx(async (tx) => {
					tx.delete(forwards, key);
					return null;
				}, ctx),
		};
	});
}
