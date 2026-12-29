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
/**
 * It counts its frames, saves when S is pressed, rests while hidden, and tells the page around it how it goes (what a
 * test hears). T tries to take Pi's window, R to read Pi, and H makes it deaf.
 */
export const GAME = `<!DOCTYPE html>
<html><head><meta charset="utf-8"><title>Game</title><script src="/game.js"></script></head>
<body><p id="said"></p></body></html>`;
const SCRIPT = `
const game = { found: localStorage.getItem("game")?.slice(0, 80) ?? null, keys: "", drawn: 0, hidden: false, read: "", id: Math.random() };
addEventListener("keydown", ({ key }) => {
	game.keys += key;
	if (key === "s") localStorage.setItem("game", "saved " + game.keys + game.id);
	if (key === "x") localStorage.setItem("game", "saved " + game.keys + "x".repeat(4500000));
	if (key === "m") {
		const bytes = new Uint8Array(3000);
		let text = "";
		// Nothing of it packs: as many KB as the address says.
		for (let n = Number(new URLSearchParams(location.search).get("kb") ?? 400) / 4; n > 0; n -= 1)
			text += btoa(String.fromCharCode(...crypto.getRandomValues(bytes)));
		localStorage.setItem("game", "saved " + game.keys + text);
	}
	// From here on nobody gets an answer about what it saved.
	if (key === "h") Storage.prototype.getItem = () => { throw new Error("broken"); };
	if (key === "t") try { top.location.href = "https://example.com/"; } catch {}
	if (key === "r") try { game.read = top.document.title + top.localStorage.length; } catch { game.read = "refused"; }
});
addEventListener("visibilitychange", () => { game.hidden = document.hidden; });
const go = () => { if (!document.hidden) game.drawn += 1; requestAnimationFrame(go); };
go();
setInterval(() => parent.postMessage({ game }, "*"), 50);
addEventListener("DOMContentLoaded", () => { document.body.style.cssText = "font: 24px sans-serif; background: #dff3e4"; said.textContent = "Saved: " + (game.found ?? "nothing"); });
`;
/** The same game where the site's rules name its scripts one by one. */
const NAMED_GAME = `<!DOCTYPE html><html><head><script nonce="a">${SCRIPT}</script></head><body><p id="said"></p></body></html>`;
const NAMED = {
	...DENIES,
	"content-security-policy": "default-src 'none'; script-src 'nonce-a'; frame-ancestors 'none'",
};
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
		// As slow as its address says.
		const wait = Number(new URL(url, "https://a.com").searchParams.get("wait") ?? 0);
		if (path === "/play/" && wait > 0) return void setTimeout(() => say("text/html", GAME), wait);
		if (path === "/play/") return say("text/html", GAME, { "set-cookie": "theirs=1", etag: '"page"' });
		if (path === "/named/") return say("text/html", NAMED_GAME, NAMED);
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
		port,
		asked,
		ask,
		close: () => {
			server.closeAllConnections();
			server.close();
		},
	};
}
