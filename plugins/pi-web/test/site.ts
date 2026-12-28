// A site that doesn't let itself be framed, on this machine: the bridge's requests to it are brought here.
import { createServer, type IncomingMessage, type RequestOptions, request, type ServerResponse } from "node:http";
import type { request as secure } from "node:https";
import type { AddressInfo } from "node:net";
import { gzipSync } from "node:zlib";

export const HOST = "game.example.com";
export const DENIES = {
	"x-frame-options": "SAMEORIGIN",
	"content-security-policy": "default-src 'self'; frame-ancestors 'self'; report-uri /told",
};
/** It counts its frames, saves what it is told to, and rests while hidden, as games do. */
export const GAME = `<!DOCTYPE html>
<html><head><meta charset="utf-8"><title>Game</title><script src="/game.js"></script></head><body><p id="said"></p></body></html>`;
const SCRIPT = `
window.keys = []; window.frames_ = 0; window.found = localStorage.getItem("game"); window.rests = 0;
addEventListener("keydown", (event) => keys.push(event.key));
addEventListener("visibilitychange", () => { if (document.hidden) rests += 1; });
const go = () => { if (!document.hidden) frames_ += 1; requestAnimationFrame(go); }; go();
addEventListener("DOMContentLoaded", () => { said.textContent = "Saved: " + (found ?? "nothing"); });
`;
export const PACKED = gzipSync("x".repeat(5_000));

export type Asked = { readonly url: string; readonly method: string; readonly headers: IncomingMessage["headers"] };
export async function site(more: Record<string, (asked: IncomingMessage, answer: ServerResponse) => void> = {}) {
	const asked: Asked[] = [];
	const server = createServer((question, answer) => {
		const { url = "/", method = "GET", headers } = question;
		asked.push({ url, method, headers });
		const path = url.split("?")[0]!;
		const own = more[path];
		if (own !== undefined) return own(question, answer);
		const say = (type: string, body: string | Buffer, extra = {}) => {
			answer.writeHead(200, {
				"content-type": type,
				"content-length": Buffer.byteLength(body),
				...DENIES,
				...extra,
			});
			answer.end(body);
		};
		if (path === "/play/") return say("text/html", GAME, { "set-cookie": "theirs=1", etag: '"page"' });
		if (path === "/game.js") return say("text/javascript", SCRIPT, { etag: '"one"', "cache-control": "max-age=60" });
		if (path === "/packed.js") return say("text/javascript", PACKED, { "content-encoding": "gzip" });
		if (path === "/away") return answer.writeHead(302, { location: "https://other.example.org/x" }).end();
		if (path === "/inside") return answer.writeHead(302, { location: `https://${HOST}/play/?a=1` }).end();
		answer.writeHead(404).end("no");
	});
	await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
	const { port } = server.address() as AddressInfo;
	const ask = ((url: URL, options: RequestOptions, came?: (answer: IncomingMessage) => void) => {
		const { agent: _agent, headers, ...rest } = options;
		return request(
			{
				...rest,
				...{ host: "127.0.0.1", port, path: `${url.pathname}${url.search}` },
				headers: { ...(headers as object), host: url.host },
			},
			came,
		);
	}) as unknown as typeof secure;
	return {
		asked,
		ask,
		close: () => {
			server.closeAllConnections();
			server.close();
		},
	};
}
