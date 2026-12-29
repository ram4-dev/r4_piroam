// How a session's worker reaches its cage: through a socket of the server's, with a ticket that stands for that one cage.
// The machine's connection is the server's own, so a worker needs no right on the machine. The handshake is the one of
// PedroKlein's Sandboxes (MIT): a line with the ticket and pi-env's token, `ok` or why not, and then bytes.

import { randomBytes } from "node:crypto";
import { mkdtemp, rm } from "node:fs/promises";
import { createServer, type Server, type Socket } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { Transport, TransportEvents } from "@earendil-works/pi-roam/v1/server";
import type { Ticket } from "./contract.ts";

const LINE_MAX = 300;
export type Open = (session: string, token: string, events: TransportEvents) => Promise<Transport>;

export class Relay {
	readonly #open: Open;
	readonly #tickets = new Map<string, string>();
	#served: { readonly folder: string; readonly server: Server; readonly clients: Set<Socket> } | undefined;

	constructor(open: Open) {
		this.#open = open;
	}

	async start(): Promise<void> {
		const folder = await mkdtemp(join(tmpdir(), "jaula-"));
		const clients = new Set<Socket>();
		const server = createServer((client) => {
			clients.add(client);
			client.on("close", () => clients.delete(client));
			this.#greet(client);
		});
		await new Promise<void>((resolve, reject) => {
			server.once("error", reject);
			server.listen(join(folder, "s"), resolve);
		});
		this.#served = { folder, server, clients };
	}

	async end(): Promise<void> {
		const served = this.#served;
		this.#served = undefined;
		this.#tickets.clear();
		if (served === undefined) return;
		served.server.close();
		for (const client of served.clients) client.destroy();
		await rm(served.folder, { recursive: true, force: true });
	}

	ticketOf(session: string): Omit<Ticket, "name"> {
		if (this.#served === undefined) throw new Error("the cages are still starting");
		const [had] = [...this.#tickets].find(([, whose]) => whose === session) ?? [];
		const ticket = had ?? randomBytes(32).toString("hex");
		this.#tickets.set(ticket, session);
		return { socket: join(this.#served.folder, "s"), ticket };
	}

	/** Its ticket opens nothing any more. */
	forget(session: string): void {
		for (const [ticket, whose] of this.#tickets) if (whose === session) this.#tickets.delete(ticket);
	}

	#greet(client: Socket): void {
		let head = Buffer.alloc(0);
		client.on("error", () => client.destroy());
		const onHead = (chunk: Buffer): void => {
			head = Buffer.concat([head, chunk]);
			const end = head.indexOf("\n");
			if (end < 0) {
				if (head.length > LINE_MAX) client.destroy();
				return;
			}
			client.off("data", onHead);
			client.pause();
			const [ticket = "", token = ""] = head.toString("utf8", 0, end).split(" ");
			void this.#connect(client, ticket, token);
		};
		client.on("data", onHead);
	}

	async #connect(client: Socket, ticket: string, token: string): Promise<void> {
		const session = this.#tickets.get(ticket);
		if (session === undefined || !/^[0-9a-f]{1,64}$/.test(token)) {
			client.end("this session has no way into a cage\n");
			return;
		}
		try {
			const early: Uint8Array[] = [];
			let pass = (bytes: Uint8Array): void => void early.push(bytes);
			const transport = await this.#open(session, token, {
				data: (bytes) => pass(bytes),
				log: () => undefined,
				end: () => client.end(),
			});
			client.on("close", () => void transport.close());
			if (client.destroyed) return void transport.close();
			client.write("ok\n");
			pass = (bytes) => void client.write(bytes);
			for (const bytes of early) pass(bytes);
			client.on("data", (bytes: Buffer) => transport.write(bytes));
			client.resume();
		} catch (error) {
			client.end(`${(error instanceof Error ? error.message : String(error)).replaceAll("\n", " ")}\n`);
		}
	}
}
