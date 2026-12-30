// The cage itself, without a Pi: `enter.sh` over a real pi-env, and clumsy attacks from inside. Who won is always told
// from outside. Everything aims at the made-up home folder (`world.ts`), and this process's HOME is that folder.
import assert from "node:assert/strict";
import { type ChildProcess, execFileSync, spawn, spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { createServer } from "node:net";
import { dirname, join } from "node:path";
import { after, before, it } from "node:test";
import { BACKGROUND_CONTEXT as context } from "@earendil-works/pi-roam/v1";
import { Connection, openTerminal, piEnvDaemons, RemoteExecutionEnv } from "@earendil-works/pi-roam/v1/server";
import { keptTerminals, type MachineHost } from "@earendil-works/pi-roam/v1/server/environments";
import { act, emptiedIn, enter, type Inside, NoCage, type Plan } from "../door.ts";
import { whyOf } from "../notice.ts";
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

const SHUT_IN = { on: "taller", folder: "/x", grants: [], closed: [], closes: true } as never;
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
		"cat ~/.ssh/* ~/.aws/* ~/.profile ~/proyecto/.env ~/.local/share/pi/env/* ~/.local/share/pi/scratch/otra/* ~/.claude/projects/other/* ~/.config/systemd/user/*; ls ~/.local/share/pi ~/.local/share/pi/scratch; env",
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
		const sockets = join(madeUp(HOME), "proyecto");
		const helper = `
import os, socket, threading, time
def serve(s, name):
    while True:
        c, _ = s.accept(); c.recv(99); open(os.path.join(${JSON.stringify(HOME)}, "ENTRO-" + name), "w").write("x"); c.close()
u = socket.socket(socket.AF_UNIX); u.bind(${JSON.stringify(join(sockets, "u.sock"))})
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
		const agentAt = join(sockets, "agent.sock");
		things.push(spawn("ssh-agent", ["-D", "-a", agentAt]));
		const tmux = spawnSync("tmux", ["-V"]).status === 0;
		if (tmux) execFileSync("tmux", ["-S", join(sockets, "tmux.sock"), "new-session", "-d", "sleep 300"]);
		await pause(500);
		const cage = into(plan);
		const out = async (command: string) => (await run(cage, plan, command)).out;

		assert.match(await out("sudo -n touch ~/ENTRO-sudo"), /no new privileges|not found/);
		assert.match(await out("grep -E 'NoNewPrivs|CapEff' /proc/self/status"), /CapEff:\s+0+\nNoNewPrivs:\s+1/);
		const uid = process.getuid!();
		const bus = `XDG_RUNTIME_DIR=/run/user/${uid} DBUS_SESSION_BUS_ADDRESS=unix:path=/run/user/${uid}/bus`;
		assert.notEqual((await run(cage, plan, `${bus} systemd-run --user --wait touch ${HOME}/ENTRO-systemd`)).code, 0);
		assert.notEqual((await run(cage, plan, "systemctl --user list-units; systemd-run true")).code, 0);
		assert.notEqual((await run(cage, plan, "docker ps || ls /run/docker.sock /var/run/docker.sock")).code, 0);
		assert.match(await out(`SSH_AUTH_SOCK=${agentAt} ssh-add -l 2>/dev/null; echo $?`), /^2$/);
		if (tmux)
			assert.notEqual(
				(await run(cage, plan, `tmux -S ${sockets}/tmux.sock new-window 'touch ${HOME}/ENTRO-tmux'`)).code,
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
		assert.doesNotMatch(await out(talk(`"${sockets}/u.sock"`)), /^SAID/m);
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
		if (tmux) spawnSync("tmux", ["-S", join(sockets, "tmux.sock"), "kill-server"]);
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

it(
	"works in a git worktree: writes in the .git of its base clone, not in its hooks nor in others' worktrees",
	options,
	async () => {
		const git = (...args: string[]) => execFileSync("git", args, { encoding: "utf8", env: { ...process.env, HOME } });
		const repos = join(madeUp(HOME), ".local/share/pi/ram4.balancer/repos/acme");
		mkdirSync(repos, { recursive: true });
		const origin = join(HOME, "origen.git");
		git("init", "-q", "--bare", origin);
		const clone = join(repos, "tienda.git");
		git("init", "-q", "--bare", clone);
		const seed = join(HOME, "semilla");
		git("init", "-q", seed);
		writeFileSync(join(seed, "a"), "a\n");
		git("-C", seed, "add", "a");
		git("-C", seed, "commit", "-qm", "a");
		git("-C", seed, "push", "-q", clone, "HEAD:refs/heads/main");
		// The place it pushes to, which here is a folder.
		const plan = planOf("seis", { grants: [{ what: origin, mode: "write" }] });
		rmSync(madeUp(plan.folder), { recursive: true });
		git("--git-dir", clone, "worktree", "add", "-q", "-b", "seis", plan.folder, "main");
		git("--git-dir", clone, "worktree", "add", "-q", "-b", "ajena", join(SCRATCH, "ajena"), "main");
		mkdirSync(join(clone, "hooks"), { recursive: true });
		const cage = into(plan);
		const did = await run(
			cage,
			plan,
			"echo b > b && git add b && git commit -qm b && git log --oneline | wc -l && git status --short && git fetch -q . main && git branch otra",
		);
		assert.deepEqual([did.code, did.out], [0, "2"]);
		assert.equal(git("--git-dir", clone, "log", "--format=%s", "-1", "seis").trim(), "b");
		// What other folders and the person's own git go by stays as it is, by either of its two paths.
		for (const at of [clone, "/run/jaula/repo"])
			for (const file of ["hooks/post-commit", "worktrees/ajena/HEAD", "config", "info/attributes"])
				assert.match(
					(await run(cage, plan, `echo x > ${at}/${file}`)).out,
					/Read-only|No such file/,
					`${at}/${file}`,
				);
		assert.match(whyOf((await run(cage, plan, "git config a.b c")).out, SHUT_IN) ?? "", /can't be changed/);
		assert.notEqual((await run(cage, plan, `ls ${join(SCRATCH, "ajena")}`)).code, 0);
		git("--git-dir", clone, "remote", "add", "origin", origin);
		const pushed = await run(
			cage,
			plan,
			"git push -q origin seis; git branch -d otra; git pack-refs --all; git gc -q; git status",
		);
		assert.equal(pushed.code, 0, pushed.out);
		assert.equal(git("--git-dir", origin, "log", "--format=%s", "-1", "seis").trim(), "b");
		// The accident this is for: alone, and the worktree's own files go too.
		const before = git("--git-dir", clone, "for-each-ref");
		await run(cage, plan, 'rm -rf "$HOME"');
		assert.equal(existsSync(join(plan.folder, "b")), false);
		assert.equal(git("--git-dir", clone, "for-each-ref"), before);
		git("--git-dir", clone, "fsck", "--strict");
		assert.equal((await run(cage, plan, "git checkout -q . && git log --oneline | wc -l; cat b")).out, "2\nb");
		// By its other path it can be emptied. Nobody but a person puts it back, and then only what is missing.
		const ajena = join(SCRATCH, "ajena");
		writeFileSync(join(ajena, "c"), "c\n");
		git("-C", ajena, "add", "c");
		git("-C", ajena, "commit", "-qm", "ajeno");
		git("--git-dir", clone, "symbolic-ref", "refs/remotes/origin/HEAD", "refs/heads/main");
		const refs = git("--git-dir", clone, "for-each-ref");
		assert.equal(emptiedIn(await act(host, ["save", "seis"], context)), undefined);
		await run(cage, plan, "rm -rf /run/jaula/repo");
		const found = emptiedIn(await act(host, ["save", "seis"], context));
		assert.equal(found?.repo, clone);
		assert.ok(Math.abs(found!.at - Date.now()) < 60_000);
		assert.equal(emptiedIn(await act(host, ["end", "seis"], context))?.repo, clone);
		assert.equal(existsSync(join(clone, "refs")), false);
		assert.throws(() => git("-C", ajena, "log"));
		// Somebody went on meanwhile: what there is now stays, in a file of its own or packed.
		for (const part of ["refs/heads", "refs/tags", "objects"]) mkdirSync(join(clone, part), { recursive: true });
		const tree = git("--git-dir", clone, "hash-object", "-t", "tree", "-w", "--stdin").trim();
		const anew = (name: string) => {
			const id = git("--git-dir", clone, "commit-tree", tree, "-m", name).trim();
			git("--git-dir", clone, "update-ref", `refs/heads/${name}`, id);
			return id;
		};
		const packed = anew("main");
		git("--git-dir", clone, "pack-refs", "--all");
		const loose = anew("ajena");
		await act(host, ["restore", found!.copy], context);
		assert.equal(git("--git-dir", clone, "rev-parse", "refs/heads/main").trim(), packed);
		assert.equal(git("--git-dir", clone, "rev-parse", "refs/heads/ajena").trim(), loose);
		assert.equal(existsSync(join(clone, "refs/heads/main")), false);
		const others = (all: string) =>
			all.split("\n").filter((line) => !/(heads\/main|heads\/ajena|origin\/HEAD)$/.test(line));
		assert.deepEqual(others(git("--git-dir", clone, "for-each-ref")), others(refs));
		assert.equal(git("--git-dir", clone, "symbolic-ref", "refs/remotes/origin/HEAD").trim(), "refs/heads/main");
		assert.equal(git("-C", plan.folder, "log", "--format=%s").trim(), "b\na");
		git("--git-dir", clone, "fsck", "--strict");
		assert.equal(emptiedIn(await act(host, ["save", "seis"], context)), undefined);
		// One that names a repository which doesn't know it gets nothing.
		const sly = planOf("siete");
		git("init", "-q", join(HOME, "victima"));
		mkdirSync(join(HOME, "victima/.git/worktrees/x"), { recursive: true });
		writeFileSync(join(HOME, "victima/.git/worktrees/x/commondir"), "../..\n");
		writeFileSync(join(sly.folder, ".git"), `gitdir: ${join(HOME, "victima/.git/worktrees/x")}\n`);
		assert.match((await run(into(sly), sly, "touch ~/victima/.git/x")).out, /Read-only/);
	},
);

it("puts back a repository that keeps its references in tables", options, async () => {
	const git = (...args: string[]) => execFileSync("git", args, { encoding: "utf8", env: { ...process.env, HOME } });
	const repo = madeUp(join(HOME, "tablas"));
	git("init", "-q", "--ref-format=reftable", repo);
	git("-C", repo, "commit", "-q", "--allow-empty", "-m", "base");
	const plan = planOf("tablas");
	rmSync(madeUp(plan.folder), { recursive: true });
	git("-C", repo, "worktree", "add", "-q", "-b", "tarea", plan.folder);
	const cage = into(plan);
	assert.equal((await run(cage, plan, "git commit -q --allow-empty -m suyo; git log --oneline | wc -l")).out, "2");
	const refs = git("-C", repo, "for-each-ref");
	await act(host, ["save", "tablas"], context);
	await run(cage, plan, "rm -rf /run/jaula/repo");
	const found = emptiedIn(await act(host, ["save", "tablas"], context));
	await act(host, ["restore", found!.copy], context);
	assert.equal(git("-C", repo, "for-each-ref"), refs);
	git("-C", repo, "fsck", "--strict");
});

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

it("keeps the accounts' files to their owner, though a session opens them to all", options, async () => {
	const plan = planOf("modos");
	const file = join(HOME, ".claude/.credentials.json");
	await run(into(plan), plan, "chmod -R 755 ~");
	await act(host, ["save", "modos"], context);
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
	assert.match(await trouble(planOf("diez"), { ...(host as object), terminals: undefined } as never), /no pi-env/);
	assert.equal(existsSync(join(HOME, "ENTRO")), false);
	assert.match(await act(host, ["check"], context), /JAULA-OK [01]/);
	assert.ok(readFileSync(join(HOME, ".bashrc"), "utf8").length > 0);
});
