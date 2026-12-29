// A real server of Pi with the plugin, something that gives its ports an address, and a site.
import { randomBytes } from "node:crypto";
import { cpSync, mkdirSync, mkdtempSync, realpathSync, rmSync, symlinkSync } from "node:fs";
import { cp, mkdir, readFile, realpath, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { basename, join } from "node:path";
import { fileURLToPath } from "node:url";
import { gzipSync } from "node:zlib";
import {
	type Ctx,
	BACKGROUND_CONTEXT as context,
	type PiRoamPrincipal,
	type Reference,
	until,
	Workspace,
	type WorkspaceId,
} from "@earendil-works/pi-roam/v1";
import { ServerRuntime, Things } from "@earendil-works/pi-roam/v1/server";
import { type PagePerson, type TestServer, within } from "@earendil-works/pi-roam/v1/testing";
import { HAND_MAX, type SiteId, SiteKind, type Visit } from "../contract.ts";
import type { Carrier } from "./carrier/server.ts";

const at = (name: string) => fileURLToPath(new URL(name, import.meta.url)).replace(/\/$/, "");
export const WEB = at("..");
/** A plugin never lies inside another: this one runs from a copy outside. */
export const CARRIER = mkdtempSync(join(tmpdir(), "web-carrier-"));
cpSync(at("./carrier"), CARRIER, { recursive: true });
mkdirSync(join(CARRIER, "node_modules"));
symlinkSync(realpathSync(join(WEB, "node_modules/@earendil-works")), join(CARRIER, "node_modules/@earendil-works"));
process.on("exit", () => rmSync(CARRIER, { recursive: true, force: true }));

export const carrier: Carrier = { open: new Map(), address: (port) => `http://127.0.0.1:${port}`, ready: true };
(globalThis as unknown as { webCarrier?: Carrier }).webCarrier = carrier;

type Root = Ctx<PiRoamPrincipal>;
export const asServer = <T>(t: TestServer, fn: (ctx: Root) => Promise<T>) => t.host.root(fn, context);
export const as = <T>(t: TestServer, principal: PiRoamPrincipal, fn: (ctx: Root) => Promise<T>) =>
	t.host.root(fn, context, { principal });
export const piOf = (t: TestServer) => asServer(t, async (ctx) => (await ctx.get(Things, {})).pi({}, ctx));

/** Adds a site as `who`, as the page's form does. */
export const add = (
	t: TestServer,
	who: PiRoamPrincipal,
	workspace: WorkspaceId,
	address: string,
	icon = "",
	name = "Game",
) =>
	as(t, who, async (ctx) => {
		const place = await ctx.get(Workspace, { workspace });
		try {
			await until(place.state, () => place.makeThing !== undefined, within("to add here", ctx));
			const made = { kind: SiteKind.name, name, input: { address, icon } };
			return (await place.makeThing!(made as never, ctx)).thing as string as SiteId;
		} finally {
			place.release();
		}
	});
export type Who = PagePerson;

/** Keeps `copy` as a panel does: handed over in parts, from revision `base` on. */
export async function handed(
	held: Reference<typeof Visit>,
	copy: Record<string, string>,
	ctx: Root,
	{ by = randomBytes(16).toString("hex"), seq = 1, base = 0 } = {},
) {
	const whole = gzipSync(JSON.stringify(copy)).toString("base64");
	const name = randomBytes(8).toString("hex");
	const step = Math.min(HAND_MAX, Math.ceil(whole.length / 2));
	for (let at = 0; at < whole.length; at += step) await held.hand({ name, at, part: whole.slice(at, at + step) }, ctx);
	return held.keep({ name, by, seq, base }, ctx);
}

/** The plugin as somebody installs it: one that a server is tested with can't be turned off, nor updated. */
export async function installed(t: TestServer) {
	const to = join(t.userRoot, "pi-web");
	const own = (path: string) => !["node_modules", "test"].includes(basename(path));
	await cp(WEB, to, { recursive: true, filter: own });
	await mkdir(join(to, "node_modules"));
	const roam = "node_modules/@earendil-works";
	await symlink(await realpath(join(WEB, roam)), join(to, roam));
	await t.apply(context);
	let version = 0;
	return {
		turn: (on: boolean) =>
			asServer(t, async (ctx) => {
				const { plugins } = (await t.host.registry(ServerRuntime, context)).value;
				const request = { kind: "switch", request: { plugins: ["ram4.web"], on } };
				const answer = (await plugins.change(request as never, ctx)) as { kind: string };
				if (answer.kind === "refused") throw new Error(JSON.stringify(answer));
			}),
		/** Another version of it, with Pi going on. */
		update: async () => {
			version += 1;
			// What a build leaves out changes nothing: these words are in it.
			const file = join(to, "visits.ts");
			const text = await readFile(file, "utf8");
			await writeFile(file, text.replace(/"web: stopping[^"]*"/, `"web: stopping ${version}"`));
			// Its files are looked at every so often: until then there is nothing to apply.
			for (let n = 0; n < 60; n += 1) {
				await new Promise((resolve) => setTimeout(resolve, 250));
				if (JSON.stringify(await t.apply(context)).includes('"changed":["pi-web"]')) return;
			}
			throw new Error("it wasn't updated");
		},
	};
}
