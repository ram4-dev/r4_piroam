// A real server of Pi with the plugin, something that gives its ports an address, and a site.
import { cpSync, mkdirSync, mkdtempSync, realpathSync, rmSync, symlinkSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import {
	type Ctx,
	BACKGROUND_CONTEXT as context,
	type PiRoamPrincipal,
	until,
	Workspace,
	type WorkspaceId,
} from "@earendil-works/pi-roam/v1";
import { Things } from "@earendil-works/pi-roam/v1/server";
import { type PagePerson, type TestServer, within } from "@earendil-works/pi-roam/v1/testing";
import { type SiteId, SiteKind } from "../contract.ts";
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
