// The worker's end of `relay.ts`.
import { connect } from "node:net";
import type { Transport, TransportEvents } from "@earendil-works/pi-roam/v1/worker";
import type { Ticket } from "./contract.ts";

export function relayed({ socket, ticket }: Ticket, token: string, events: TransportEvents, signal: AbortSignal) {
	return new Promise<Transport>((resolve, reject) => {
		const client = connect(socket);
		let head: Buffer | undefined = Buffer.alloc(0);
		const gone = (why: string): void => {
			reject(new Error(why));
			events.end(why);
		};
		signal.addEventListener("abort", () => client.destroy(), { once: true });
		client.on("connect", () => client.write(`${ticket} ${token}\n`));
		client.on("error", (error) => gone(error.message));
		client.on("close", () => gone("the way into the cage closed"));
		client.on("data", (chunk: Buffer) => {
			if (head === undefined) return events.data(chunk);
			head = Buffer.concat([head, chunk]);
			const end = head.indexOf("\n");
			if (end < 0) return;
			const [answer, rest] = [head.toString("utf8", 0, end), head.subarray(end + 1)];
			if (answer !== "ok") return reject(new Error(answer));
			head = undefined;
			client.pause();
			resolve({ write: (data) => void client.write(data), close: () => void client.end() });
			// Nothing may come before whoever waits for the transport has it.
			setImmediate(() => {
				if (rest.length > 0) events.data(rest);
				client.resume();
			});
		});
	});
}
