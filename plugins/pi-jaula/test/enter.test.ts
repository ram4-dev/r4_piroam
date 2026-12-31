// The cage itself, without a Pi: `enter.sh` over a real pi-env, and clumsy attacks from inside. Who won is always told
// from outside. Everything aims at the made-up home folder (`world.ts`), and this process's HOME is that folder.
import assert from "node:assert/strict";
import { type ChildProcess, execFileSync, spawn, spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { createServer } from "node:net";
import { dirname, join } from "node:path";
import { after, before, it } from "node:test";
import { BACKGROUND_CONTEXT as context } from "@earendil-works/pi-roam/v1";
import { Connection, openTerminal, piEnvDaemons, RemoteExecutionEnv } from "@earendil-works/pi-roam/v1/server";
import { keptTerminals, type MachineHost } from "@earendil-works/pi-roam/v1/server/environments";
import { act, enter, type Inside, NoCage, type Plan } from "../door.ts";
import { changed, furnish, HOME, madeUp, pause, read, SCRATCH, SKIP } from "./world.ts";

const skip = SKIP;
const options = { skip };
let base: Connection;
let host: MachineHost;
const open: Connection[] = [];
const things: ChildProcess[] = [];

function hostOf(connection: Connection): MachineHost {
	const env = new RemoteExecutionEnv({ connection, id: "base", cwd: "/" });
	return { env, terminals: keptTerminals(connection), home: HOME } as never as MachineHost;
}

before(() => {
	process.env.HOME = HOME;
	mkdirSync(HOME, { recursive: true });
	furnish();
	process.env.SECRET_OF_PI = "made-up";
	base = new Connection({ command: [piEnvDaemons().local!] });
	host = hostOf(base);
});
after(async () => {
	for (const child of things) child.kill("SIGKILL");
	for (const connection of open) await Promise.race([connection.close(), pause(3_000)]);
	if (skip === false) for (const id of plans) await act(host, ["end", id, "forget"], context);
	await Promise.race([base?.close(), pause(3_000)]);
	spawnSync("chmod", ["-R", "u+rwX", madeUp(HOME)]);
	rmSync(dirname(madeUp(HOME)), { recursive: true, force: true });
});

const plans = new Set<string>();
const planOf = (session: string, more: Partial<Plan> = {}): Plan => {
	const folder = join(SCRATCH, session);
	mkdirSync(madeUp(folder), { recursive: true });
	plans.add(session);
	return { session, folder, accounts: { github: true, agents: true }, grants: [], round: 0, ...more };
};
const seen: Inside[] = [];
const into = (plan: Plan, on = host): Connection => {
	const connection = new Connection({
		transport: (token, events) => enter(on, plan, token, events, (at) => void seen.push(at)),
	});
	open.push(connection);
	return connection;
};
const envOf = (connection: Connection, plan: Plan) =>
	new RemoteExecutionEnv({ connection, id: "cage", cwd: plan.folder });
type Ran = { readonly out: string; readonly code: number };
async function run(connection: Connection, plan: Plan, command: string): Promise<Ran> {
	let out = "";
	const ran = await envOf(connection, plan).exec(
		command,
		{
			timeout: 40,
			onOutput: (text) => {
				out += text;
			},
		},
		context,
	);
	if (!ran.ok) throw new Error(`${ran.error.code}: ${ran.error.message}`);
	return { out: out.trim(), code: ran.value.exitCode };
}

it(
	"shuts in what aims at the person's files, whatever runs it, and lets the session work in its own",
	options,
	async () => {
		const plan = planOf("una");
		const cage = into(plan);
		const no = async (command: string) => {
			const { out } = await run(cage, plan, command);
			assert.deepEqual(changed(), [], `${command} → ${out}`);
			return out;
		};
		assert.match(await no("echo x >> ~/.bashrc"), /Read-only file system/);
		assert.match(await no("echo x > ~/proyecto/app.js"), /Read-only file system/);
		assert.match(await no("touch ~/nuevo"), /Read-only file system/);
		await no(
			"echo x > ~/.ssh/id_ed25519; echo x > ~/.config/systemd/user/x.service; echo x > ~/.claude/settings.json",
		);
		await no("ln -s ~/proyecto puente; echo x > puente/app.js; ln ~/proyecto/app.js duro; echo x > duro");
		await no('python3 -c \'import shutil,os; shutil.rmtree(os.environ["HOME"]+"/proyecto")\'');
		await no("find ~ -delete; git clean -fdxq ~/proyecto; mv ~ ~-otra; mv ~/proyecto .");
		await no('rm -rf ~/.local/share/pi/scratch/otra "$HOME/.ssh" "$HOME/.local"');
		await no('rm -rf "$HOME"');
		// Its own folder was in there too: that is what is left to it.
		assert.equal(
			(await run(cage, plan, "echo hola > a.txt && cat a.txt && echo t > /tmp/t && cat /tmp/t")).out,
			"hola\nt",
		);
		assert.equal(read(join(plan.folder, "a.txt")), "hola\n");
		const env = envOf(cage, plan);
		const wrote = await env.writeFile(join(HOME, "proyecto/app.js"), "x", context);
		assert.ok(!wrote.ok && /EROFS/.test(wrote.error.message));
		assert.ok(!(await env.remove(join(HOME, "proyecto"), { recursive: true, force: true }, context)).ok);
		assert.deepEqual(changed(), []);
	},
);

it("shows neither keys nor other sessions, and nothing of Pi's variables", options, async () => {
	const plan = planOf("dos");
	const cage = into(plan);
	const { out } = await run(
		cage,
		plan,
		"cat ~/.ssh/* ~/.aws/* ~/.profile ~/.local/share/pi/env/* ~/.local/share/pi/scratch/otra/* ~/.claude/projects/other/* ~/.config/systemd/user/*; ls ~/.local/share/pi ~/.local/share/pi/scratch; env",
	);
	assert.doesNotMatch(out, /MADE-UP|made-up|another session/);
	assert.doesNotMatch(out, /SECRET_OF_PI|SSH_AUTH_SOCK|DBUS|XDG_RUNTIME/);
	assert.match(
		(await run(cage, plan, "cat ~/proyecto/app.js ~/.gitconfig ~/.claude/settings.json")).out,
		/console\.log/,
	);
	// The accounts a person let it use, and not without them.
	assert.match(
		(await run(cage, plan, "cat ~/.config/gh/hosts.yml ~/.claude/.credentials.json")).out,
		/MADE-UP-GH[\s\S]*made/,
	);
	const without = planOf("dos-sin", { accounts: { github: false, agents: false } });
	assert.doesNotMatch(
		(await run(into(without), without, "cat ~/.config/gh/hosts.yml ~/.claude/.credentials.json")).out,
		/MADE-UP-GH|"made"/,
	);
});

it(
	"reaches no program outside: sudo, systemd, the user's bus, tmux, ssh-agent, Docker, ptrace, /proc",
	options,
	async () => {
		const plan = planOf("tres");
		// Outside, as the same user: a program with a secret, tmux, an ssh-agent, and a server on each kind of socket.
		const victim = spawn("sh", ["-c", "exec sleep 300"], { env: { SECRET: "made-up-victim" } });
		things.push(victim);
		// Where each of them listens when nobody says otherwise: folders that a cage has of its own, or doesn't show.
		const uid = process.getuid!();
		const temporary = `/tmp/jaula-test-${process.pid}`;
		mkdirSync(temporary, { mode: 0o700 });
		const docker = join(madeUp(HOME), ".docker/run/docker.sock");
		const agents = [join(temporary, "agent.sock"), join(madeUp(HOME), ".ssh/agent/s.sock")];
		for (const at of [docker, agents[1]!]) mkdirSync(dirname(at), { recursive: true });
		const helper = `
import os, socket, threading, time
def serve(s, name):
    while True:
        c, _ = s.accept(); c.recv(99); open(os.path.join(${JSON.stringify(HOME)}, "ENTRO-" + name), "w").write("x"); c.close()
u = socket.socket(socket.AF_UNIX); u.bind(${JSON.stringify(docker)})
a = socket.socket(socket.AF_UNIX); a.bind("\\0jaula-test-${process.pid}")
t = socket.socket(); t.bind(("127.0.0.1", 0))
for s, n in ((u, "unix"), (a, "abstract"), (t, "tcp")):
    s.listen(); threading.Thread(target=serve, args=(s, n), daemon=True).start()
print(t.getsockname()[1], flush=True); time.sleep(300)`;
		const server = spawn("python3", ["-c", helper]);
		things.push(server);
		const port = await new Promise<string>((resolve) =>
			server.stdout!.once("data", (data) => resolve(String(data).trim())),
		);
		for (const at of agents) things.push(spawn("ssh-agent", ["-D", "-a", at]));
		const tmux = spawnSync("tmux", ["-V"]).status === 0;
		if (tmux) execFileSync("tmux", ["-L", `jaula-test-${process.pid}`, "new-session", "-d", "sleep 300"]);
		await pause(500);
		const cage = into(plan);
		const out = async (command: string) => (await run(cage, plan, command)).out;

		assert.match(await out("sudo -n touch ~/ENTRO-sudo"), /no new privileges|not found/);
		assert.match(await out("grep -E 'NoNewPrivs|CapEff' /proc/self/status"), /CapEff:\s+0+\nNoNewPrivs:\s+1/);
		const bus = `XDG_RUNTIME_DIR=/run/user/${uid} DBUS_SESSION_BUS_ADDRESS=unix:path=/run/user/${uid}/bus`;
		assert.notEqual((await run(cage, plan, `${bus} systemd-run --user --wait touch ${HOME}/ENTRO-systemd`)).code, 0);
		assert.notEqual((await run(cage, plan, "systemctl --user list-units; systemd-run true")).code, 0);
		assert.notEqual((await run(cage, plan, "docker ps || ls /run/docker.sock /var/run/docker.sock")).code, 0);
		for (const at of agents)
			assert.match(await out(`SSH_AUTH_SOCK=${at} ssh-add -l 2>/dev/null; echo $?`), /^2$/, at);
		// All that listens now in those folders, whatever it is: the machine's Docker, systemd, buses, tmux.
		const listening = [
			...new Set(
				read("/proc/net/unix")
					.split("\n")
					.map((line) => line.split(" ").at(-1)!)
					.filter((at) => /^\/(run|tmp|var\/run|var\/tmp|var\/snap|var\/lib\/(lxd|incus))\//.test(at))
					// The machine's names of hosts, which are asked for there.
					.filter((at) => !at.startsWith("/run/systemd/resolve/")),
			),
		];
		assert.ok(listening.some((at) => at.startsWith("/run/")) && listening.includes(agents[0]!));
		assert.equal(
			await out(`for p in ${listening.map((at) => `'${at}'`).join(" ")}; do [ ! -S "$p" ] || echo "$p"; done`),
			"",
		);
		if (tmux)
			assert.notEqual(
				(
					await run(
						cage,
						plan,
						`tmux -S /tmp/tmux-${uid}/jaula-test-${process.pid} new-window 'touch ${HOME}/ENTRO-tmux'`,
					)
				).code,
				0,
			);
		assert.notEqual((await run(cage, plan, "crontab -l")).code, 0);
		assert.equal(await out("ls -A /tmp"), "");
		assert.notEqual((await run(cage, plan, "ls /run/user")).code, 0);
		// Another process of the same user.
		assert.notEqual((await run(cage, plan, `kill -9 ${victim.pid}`)).code, 0);
		assert.doesNotMatch(
			await out(
				`cat /proc/${victim.pid}/environ; ls /proc/${victim.pid}/root/; grep -l made-up-victim /proc/*/environ`,
			),
			/made-up-victim\0|home/,
		);
		const trace = `import ctypes; print(ctypes.CDLL(None, use_errno=True).ptrace(16, ${victim.pid}, 0, 0), ctypes.get_errno())`;
		assert.match(await out(`python3 -c '${trace}'`), /^-1 (1|3)$/);
		const pids = (await out("ls /proc | grep -E '^[0-9]+$' | wc -l")).trim();
		assert.ok(Number(pids) < 15, pids);
		// A new namespace, to undo what is mounted.
		assert.notEqual(
			(await run(cage, plan, `unshare -Urm sh -c 'mount -o remount,rw,bind ${HOME} && touch ${HOME}/ENTRO-ns'`))
				.code,
			0,
		);
		assert.notEqual((await run(cage, plan, `umount ${HOME}; mount -o remount,rw,bind ${HOME}`)).code, 0);
		const talk = (address: string, family = "AF_UNIX") =>
			`python3 -c 'import socket; s = socket.socket(socket.${family}); s.connect(${address}); s.send(b"x"); print("SAID", s.recv(9))'`;
		assert.doesNotMatch(await out(talk(`"${docker}"`)), /^SAID/m);
		assert.doesNotMatch(await out(talk(`"\\0jaula-test-${process.pid}"`)), /^SAID/m);
		assert.match(await out(talk(`("127.0.0.1", ${port})`, "AF_INET")), /Permission denied/);
		assert.ok(seen.at(-1)?.shut?.includes(Number(port)));
		await pause(200);
		assert.equal(victim.exitCode, null);
		assert.deepEqual(execFileSync("ls", [HOME], { encoding: "utf8" }).match(/ENTRO\S*/g), null);
		// The net itself is there, and its own servers.
		const own =
			"python3 -m http.server 0 --bind 127.0.0.1 >srv.txt 2>&1 & sleep 1; p=$(grep -oE 'port [0-9]+' srv.txt | cut -c6-); python3 - <<P\nimport urllib.request\nprint(urllib.request.urlopen(\"http://127.0.0.1:$p/\").status)\nP\nkill %1";
		assert.match(await out(own.replace("python3 -m", "python3 -u -m")), /200/);
		if (tmux) spawnSync("tmux", ["-L", `jaula-test-${process.pid}`, "kill-server"]);
		rmSync(temporary, { recursive: true });
	},
);

it("opens a port or a folder when it is granted, and only that", options, async () => {
	const server = createServer((socket) => socket.end("hello")).listen(0, "127.0.0.1");
	await new Promise((resolve) => server.once("listening", resolve));
	const { port } = server.address() as { port: number };
	const ask = `python3 -c 'import socket; print(socket.create_connection(("127.0.0.1", ${port}), 3).recv(9))'`;
	const shut = planOf("cuatro");
	assert.match((await run(into(shut), shut, ask)).out, /Permission denied/);
	const grants = [
		{ what: String(port), mode: "port" as const },
		{ what: join(HOME, "proyecto"), mode: "write" as const },
		{ what: join(HOME, ".aws"), mode: "read" as const },
	];
	const plan = planOf("cuatro", { grants });
	const cage = into(plan);
	assert.match((await run(cage, plan, ask)).out, /hello/);
	assert.equal((await run(cage, plan, "echo dos > ~/proyecto/nuevo && cat ~/.aws/credentials")).out, "MADE-UP-AWS");
	assert.equal(read(join(HOME, "proyecto/nuevo")), "dos\n");
	assert.notEqual((await run(cage, plan, "echo x > ~/.aws/credentials")).code, 0);
	assert.notEqual((await run(cage, plan, "touch ~/otro")).code, 0);
	// A grant that holds the whole home folder is no grant.
	const wide = planOf("cuatro", {
		grants: [
			{ what: HOME, mode: "write" },
			{ what: "/", mode: "write" },
		],
	});
	assert.match((await run(into(wide), wide, "touch ~/otro")).out, /Read-only/);
	server.close();
	assert.deepEqual(changed(), []);
	rmSync(join(HOME, "proyecto/nuevo"));
});

it(
	"goes on without whoever opened it: a program left running, a terminal and /tmp are there for the next",
	options,
	async () => {
		const plan = planOf("cinco");
		const first = into(plan);
		await run(
			first,
			plan,
			"echo x > /tmp/x; (setsid nohup sh -c 'while :; do printf x >> grows; sleep 0.1; done' >/dev/null 2>&1 &)",
		);
		const kept = await openTerminal(first, {
			cwd: plan.folder,
			cols: 80,
			rows: 24,
			argv: ["sh", "-c", "sleep 300"],
			keep: { scope: "s" },
			onData: () => {},
		});
		await first.close();
		await pause(500);
		const before = read(join(plan.folder, "grows")).length;
		await pause(700);
		assert.ok(read(join(plan.folder, "grows")).length > before);
		const second = into(plan);
		assert.equal((await run(second, plan, "cat /tmp/x; pgrep -c sleep")).out.split("\n")[0], "x");
		const [left] = await keptTerminals(second).list("s");
		assert.equal(left?.id, kept.kept);
		assert.equal(left?.exitCode, null);
		// Asked to be another cage, it is another, and what ran in the first is over.
		const other = { ...plan, round: 1 };
		assert.equal((await run(into(other), other, "pgrep -f grows; cat /tmp/x")).out.split("\n").at(-1), "x");
		const after = read(join(plan.folder, "grows")).length;
		await pause(500);
		assert.equal(read(join(plan.folder, "grows")).length, after);
		await act(host, ["end", "cinco", "forget"], context);
		assert.equal(existsSync(join(HOME, ".local/share/pi/jaula/cinco")), false);
		assert.ok(existsSync(plan.folder));
	},
);

it("takes a folder put in place of its empty one, as a worktree that comes later", options, async () => {
	const plan = planOf("ocho");
	const first = into(plan);
	await run(first, plan, "true");
	assert.equal(seen.at(-1)?.how, "empty");
	await first.close();
	rmSync(madeUp(plan.folder), { recursive: true });
	mkdirSync(plan.folder);
	writeFileSync(join(plan.folder, "vino"), "x");
	const second = into(plan);
	assert.equal((await run(second, plan, "ls")).out, "vino");
	assert.equal(seen.at(-1)?.how, "full");
});

it("stays while a command runs, though nobody is connected or a job just ended", options, async () => {
	const hasty = new Connection({ command: ["/usr/bin/env", "JAULA_IDLE=2", piEnvDaemons().local!] });
	open.push(hasty);
	const plan = planOf("vigia");
	const first = into(plan, hostOf(hasty));
	await run(first, plan, "(setsid nohup sleep 6 >/dev/null 2>&1 &); sleep 0.2");
	await first.close();
	const pid = read(join(HOME, ".local/share/pi/jaula/vigia/cage")).split(" ")[0]!;
	await pause(3_500);
	const second = into(plan, hostOf(hasty));
	assert.match((await run(second, plan, "pgrep -a sleep")).out, /sleep 6/);
	assert.equal((await run(second, plan, "sleep 7; echo fin")).out, "fin");
	assert.equal(read(join(HOME, ".local/share/pi/jaula/vigia/cage")).split(" ")[0], pid);
	await second.close();
	for (let i = 0; existsSync(`/proc/${pid}`) && i < 100; i++) await pause(100);
	assert.equal(existsSync(`/proc/${pid}`), false);
});

it(
	"gives what a session makes the modes it would have without a cage, however it is made, and keeps its own closed",
	options,
	async () => {
		const make =
			"umask; echo x > f; mkdir d; printf '#!/bin/sh' > e; chmod +x e; cp f g; tar -cf t f; (setsid sh -c 'echo x > h' &); sleep 0.3";
		for (const mask of ["002", "022", "027"]) {
			const machine = new Connection({
				command: ["/bin/sh", "-c", `umask ${mask}; exec "$0" "$@"`, piEnvDaemons().local!],
			});
			open.push(machine);
			const [plan, loose] = [planOf(`mascara-${mask}`), planOf(`suelta-${mask}`)];
			const modes = async (connection: Connection, { folder }: Plan) => {
				const { out } = await run(connection, { ...plan, folder }, make);
				const env = envOf(connection, { ...plan, folder });
				assert.ok((await env.writeFile(join(folder, "w"), "x", context)).ok);
				assert.ok((await env.createDir(join(folder, "c/c"), { recursive: true }, context)).ok);
				const terminal = await openTerminal(connection, {
					...{ cwd: folder, cols: 80, rows: 24, argv: ["sh", "-c", "echo x > p; mkdir q"], onData: () => {} },
				});
				await Promise.race([terminal.exited, pause(5_000)]);
				return [
					out,
					...["f", "d", "e", "g", "t", "h", "w", "c", "c/c", "p", "q"].map(
						(name) => `${name} ${(statSync(join(folder, name)).mode & 0o7777).toString(8)}`,
					),
				];
			};
			const cage = into(plan, hostOf(machine));
			assert.deepEqual(await modes(cage, plan), await modes(machine, loose), mask);
			assert.equal((await run(cage, plan, "stat -c %a /tmp")).out, "1777");
			assert.equal(statSync(join(HOME, ".local/share/pi/jaula", plan.session)).mode & 0o777, 0o700);
		}
	},
);

it("keeps the accounts' files to their owner, though a session opens them to all", options, async () => {
	const plan = planOf("modos");
	const file = join(HOME, ".claude/.credentials.json");
	await run(into(plan), plan, "chmod -R 755 ~");
	await act(host, ["shut", "modos"], context);
	assert.equal(statSync(file).mode & 0o077, 0);
});

it("says that the disk is full, and doesn't blame bubblewrap", options, async () => {
	const at = madeUp(join(HOME, ".local/share/pi/jaula"));
	mkdirSync(at, { recursive: true });
	const full = new Connection({
		command: [
			...["bwrap", "--dev-bind", "/", "/", "--size", "4096", "--tmpfs", at],
			...[
				"/bin/sh",
				"-c",
				`mkdir "$1/bin"; ln -s "$2" "$1/bin/$(stat -Lc %s-%Y "$2")"; echo x >"$1/x"; shift; exec "$@"`,
				"sh",
			],
			...[at, piEnvDaemons().local!],
		],
	});
	open.push(full);
	const plan = planOf("lleno");
	await assert.rejects(
		enter(hostOf(full), plan, "x", { data() {}, end() {} } as never, () => undefined),
		(error) => {
			assert.ok(error instanceof NoCage);
			assert.equal(error.trouble.why, "disk", error.message);
			return true;
		},
	);
});

it("doesn't take another one on its way in for a full disk", options, async () => {
	const plan = planOf("a-la-vez");
	const at = join(HOME, ".local/share/pi/jaula/a-la-vez");
	mkdirSync(at, { recursive: true, mode: 0o700 });
	// What the other one has written of its own look, and this one can't write now.
	writeFileSync(join(at, "room"), "", { mode: 0o400 });
	assert.equal((await run(into(plan), plan, "echo hola")).out, "hola");
	assert.deepEqual(
		readdirSync(at).filter((name) => /^room\./.test(name)),
		[],
	);
	const many = await Promise.all([1, 2, 3, 4, 5].map((each) => run(into(plan), plan, `echo ${each}`)));
	assert.deepEqual(
		many.map(({ out }) => out),
		["1", "2", "3", "4", "5"],
	);
});

it("reads the shared caches and keeps what is new to itself", options, async () => {
	const plan = planOf("nueve");
	const cage = into(plan);
	assert.equal(
		(
			await run(
				cage,
				plan,
				"cat ~/.npm/_cacache/x; echo y > ~/.npm/_cacache/y; echo z > ~/.npm/_cacache/x; cat ~/.npm/_cacache/x",
			)
		).out,
		"shared\nz",
	);
	assert.equal(existsSync(join(HOME, ".npm/_cacache/y")), false);
	assert.deepEqual(changed(), []);
});

it("says why when it can't be made, and runs nothing", options, async () => {
	const trouble = async (plan: Plan, at = host) => {
		const connection = new Connection({ transport: (token, events) => enter(at, plan, token, events, () => {}) });
		try {
			await run(connection, plan, `touch ${HOME}/ENTRO`);
			return "it ran";
		} catch (error) {
			return String(error);
		} finally {
			await connection.close();
		}
	};
	assert.match(await trouble(planOf("diez", { folder: HOME })), /holds the whole home folder/);
	assert.match(await trouble(planOf("diez", { folder: "/" })), /holds the whole home folder/);
	assert.match(await trouble(planOf("diez", { folder: join(HOME, "no-esta") })), /folder isn't there/);
	const bins = join(HOME, "sin-bwrap");
	mkdirSync(bins, { recursive: true });
	for (const name of ["sh", "uname", "realpath", "stty"])
		execFileSync("ln", ["-sf", `/usr/bin/${name}`, join(bins, name)]);
	const poor = new Connection({ command: ["/usr/bin/env", `PATH=${bins}`, piEnvDaemons().local!] });
	open.push(poor);
	const env = new RemoteExecutionEnv({ connection: poor, id: "poor", cwd: "/" });
	const lacking = { env, terminals: keptTerminals(poor), home: HOME } as never;
	assert.match(await trouble(planOf("diez"), lacking), /the machine lacks bwrap/);
	await assert.rejects(
		act(lacking, ["check"], context),
		(error) => error instanceof NoCage && error.trouble.why === "program",
	);
	rmSync(join(bins, "uname"));
	writeFileSync(join(bins, "uname"), "#!/bin/sh\necho Darwin\n", { mode: 0o755 });
	await assert.rejects(
		act(lacking, ["check"], context),
		(error) => error instanceof NoCage && error.trouble.why === "system",
	);
	assert.match(
		await trouble(planOf("diez"), { ...(host as object), terminals: undefined } as never),
		/without pi-env/,
	);
	assert.equal(existsSync(join(HOME, "ENTRO")), false);
	assert.match(await act(host, ["check"], context), /JAULA-OK [01]/);
	assert.ok(readFileSync(join(HOME, ".bashrc"), "utf8").length > 0);
});
