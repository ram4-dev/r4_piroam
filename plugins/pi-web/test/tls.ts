// Pi behind an address of its own, as a reverse proxy with HTTPS puts it. The browser is told to take the certificate.
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { request } from "node:http";
import { createServer } from "node:https";
import { type AddressInfo, connect } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";

/** `to`: Pi's port, or whose it is by the name that is asked for. */
export async function ownAddress(name: string, to: number | ((host: string) => number | undefined)) {
	const folder = mkdtempSync(join(tmpdir(), "web-tls-"));
	const [key, cert] = [join(folder, "key"), join(folder, "cert")];
	const about = ["req", "-x509", "-newkey", "rsa:2048", "-nodes", "-days", "2", "-subj", `/CN=${name}`];
	execFileSync("openssl", [...about, "-keyout", key, "-out", cert], { stdio: "ignore" });
	const server = createServer({ key: readFileSync(key), cert: readFileSync(cert) }, (asked, answer) => {
		const { method, headers, url: path } = asked;
		const host = headers.host ?? "";
		const port = typeof to === "number" ? to : to(host);
		if (port === undefined) return void answer.writeHead(502).end();
		// What gives a bridge its address tells it so, as Radius does.
		const said =
			typeof to === "number"
				? headers
				: { ...headers, host: `localhost:${port}`, "x-forwarded-host": host, "x-forwarded-proto": "https" };
		const sent = request({ host: "127.0.0.1", port, path, method, headers: said }, (came) => {
			answer.writeHead(came.statusCode ?? 502, came.headers);
			came.pipe(answer);
		});
		sent.on("error", () => answer.destroy());
		asked.pipe(sent);
	});
	rmSync(folder, { recursive: true });
	server.on("upgrade", (asked, socket, head) => {
		const link = connect(typeof to === "number" ? to : 0, "127.0.0.1", () => {
			const { rawHeaders } = asked;
			const lines = rawHeaders.flatMap((each, at) => (at % 2 === 0 ? [`${each}: ${rawHeaders[at + 1]}`] : []));
			link.write(`GET ${asked.url} HTTP/1.1\r\n${lines.join("\r\n")}\r\n\r\n`);
			link.write(head);
			link.pipe(socket).pipe(link);
		});
		link.on("error", () => socket.destroy());
		socket.on("error", () => link.destroy());
	});
	await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
	const { port } = server.address() as AddressInfo;
	return {
		host: `${name}:${port}`,
		origin: `https://${name}:${port}`,
		close: () => {
			server.closeAllConnections();
			server.close();
		},
	};
}
