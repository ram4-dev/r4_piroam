// Pi behind an address of its own, as a reverse proxy with HTTPS puts it. The browser is told to take the certificate.
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { request } from "node:http";
import { createServer } from "node:https";
import { type AddressInfo, connect } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";

export async function ownAddress(name: string, pi: number) {
	const folder = mkdtempSync(join(tmpdir(), "web-tls-"));
	const [key, cert] = [join(folder, "key"), join(folder, "cert")];
	const about = ["req", "-x509", "-newkey", "rsa:2048", "-nodes", "-days", "2", "-subj", `/CN=${name}`];
	execFileSync("openssl", [...about, "-keyout", key, "-out", cert], { stdio: "ignore" });
	const server = createServer({ key: readFileSync(key), cert: readFileSync(cert) }, (asked, answer) => {
		const { method, headers, url: path } = asked;
		const sent = request({ host: "127.0.0.1", port: pi, path, method, headers }, (came) => {
			answer.writeHead(came.statusCode ?? 502, came.headers);
			came.pipe(answer);
		});
		sent.on("error", () => answer.destroy());
		asked.pipe(sent);
	});
	rmSync(folder, { recursive: true });
	server.on("upgrade", (asked, socket, head) => {
		const to = connect(pi, "127.0.0.1", () => {
			const { rawHeaders } = asked;
			const lines = rawHeaders.flatMap((each, at) => (at % 2 === 0 ? [`${each}: ${rawHeaders[at + 1]}`] : []));
			to.write(`GET ${asked.url} HTTP/1.1\r\n${lines.join("\r\n")}\r\n\r\n`);
			to.write(head);
			to.pipe(socket).pipe(to);
		});
		to.on("error", () => socket.destroy());
		socket.on("error", () => to.destroy());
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
