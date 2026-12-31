// El enganche en Pi Roam, sin Pi: las mismas clases que usa una máquina de Pi (`Connection`, `RemoteExecutionEnv`,
// `openTerminal`, `openProcess`), con el programa `pi-env` de esa conexión corriendo DENTRO de la jaula.
//   node pi-env-en-jaula.mjs <carpeta del paquete @earendil-works/pi-env> <binario pi-env> <carpeta de la sesión>
// Tres caminos: sin jaula; con jaula, arrancada directo; con jaula, arrancada a través de una terminal de la conexión
// de la máquina, que es lo único que Pi le da hoy a un plugin en el servidor (MachineHost.terminals).
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
const [paquete, binario, carpeta] = process.argv.slice(2);
const { Connection, RemoteExecutionEnv, openTerminal, openProcess } = await import(join(paquete, "dist/index.js"));
const jaula = join(dirname(fileURLToPath(import.meta.url)), "jaula.sh");
const ctx = {};
const enJaula = ["/bin/sh", "-c", 'cd "$1" && shift && exec "$@"', "sh", carpeta, jaula, "-r", binario, "--", binario];
const medio = (xs) => xs.sort((a, b) => a - b)[xs.length >> 1];
const reloj = async (f) => { const a = performance.now(); await f(); return performance.now() - a; };

const base = new Connection({ command: [binario] });
const porTerminal = new Connection({
	transport: async (token, events) => {
		// `stty raw` deja pasar bytes tal cual; pi-env avisa con «PI-ENV <token>» dónde empieza lo suyo.
		const t = await openTerminal(base, {
			cwd: carpeta, cols: 80, rows: 24, onData: (b) => events.data(b),
			argv: ["/bin/sh", "-c", 'stty raw -echo && exec "$@" 2>/dev/null', "sh", ...enJaula, "serve", "--token", token],
		});
		void t.exited.then(() => events.end("terminó"), () => events.end("se perdió"));
		return { write: (b) => t.write(b), close: () => t.close() };
	},
});
const caminos = { "sin jaula": base, "jaula directa": new Connection({ command: enJaula }), "jaula por terminal": porTerminal };
for (const [nombre, connection] of Object.entries(caminos)) {
	const abrir = await reloj(() => connection.info());
	const env = new RemoteExecutionEnv({ connection, id: "x", cwd: carpeta });
	const veces = []; for (let i = 0; i < 60; i++) veces.push(await reloj(() => env.exec("true", {}, ctx)));
	const escribe = []; for (let i = 0; i < 60; i++) escribe.push(await reloj(() => env.writeFile("a.txt", "hola", ctx)));
	let bytes = 0;
	const chorro = await reloj(async () => {
		const p = await openProcess(connection, { cwd: carpeta, argv: ["head", "-c", "50000000", "/dev/zero"], onStdout: (b) => { bytes += b.length; } });
		await p.exited;
	});
	console.log(`${nombre}: abrir ${abrir.toFixed(0)} ms · bash «true» ${medio(veces).toFixed(1)} ms · write ${medio(escribe).toFixed(1)} ms · ${(bytes / 1e6 / (chorro / 1000)).toFixed(0)} MB/s (${bytes} bytes)`);
	if (connection === base) continue;
	const casa = (await connection.info()).home;
	const dice = (r) => (r.ok ? "SE PUDO" : `${r.error.code}: ${r.error.message}`).replaceAll(casa, "~");
	console.log("  write ~/jaula-prueba.txt →", dice(await env.writeFile(`${casa}/jaula-prueba.txt`, "x", ctx)));
	console.log("  read ~/.ssh/known_hosts →", dice(await env.readTextFile(`${casa}/.ssh/known_hosts`, ctx)));
	let salida = "";
	const t = await openTerminal(connection, { cwd: carpeta, cols: 200, rows: 24, onData: (b) => { salida += Buffer.from(b).toString(); }, argv: ["sh", "-c", "touch ~/jaula-prueba.txt; tty"] });
	await t.exited;
	console.log("  terminal: touch ~/jaula-prueba.txt →", salida.trim().replaceAll(casa, "~").replaceAll("\r\n", " · "));
}
for (const c of Object.values(caminos).reverse()) await c.close();
process.exit(0);
