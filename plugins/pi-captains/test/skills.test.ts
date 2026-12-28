// The skills a collie has from the start: that it sees and reads them, that its flock doesn't, that one the machine has
// shows once, and that a person switches them off.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import { type SessionId, ThingsList, until } from "@earendil-works/pi-roam/v1";
import { callAnswer } from "@earendil-works/pi-roam/v1/testing";
import { LogbookKind } from "../contract.ts";
import { TEXTS } from "../skills/texts.ts";
import { withOwn } from "../skills.ts";
import { CollieSkills, SKILLS, type SkillName } from "../skills-contract.ts";
import { type CaptainServer, captainServer } from "./captain-server.ts";
import { ask, shown } from "./collie-talk.ts";

const ROOT = fileURLToPath(new URL("../", import.meta.url));
const TOOLS = "tools.ram4__captains__logbook__";
const read = (name: string) => readFileSync(new URL(`../skills/${name}`, import.meta.url), "utf8");
const seen = (list = "") => SKILLS.filter((name) => list.includes(`\n- ${name}: `));

describe("the texts", () => {
	it("are those of the .md files, one for each name", () => {
		const names = readdirSync(new URL("../skills/", import.meta.url)).filter((name) => name.endsWith(".md"));
		assert.deepEqual(names.sort(), SKILLS.map((name) => `${name}.md`).sort());
		assert.deepEqual(Object.keys(TEXTS), [...SKILLS]);
		assert.deepEqual(Object.keys(JSON.parse(read("origin.json")).skills), [...SKILLS]);
		for (const name of SKILLS) {
			const file = read(`${name}.md`);
			assert.ok(file.includes(`description: ${JSON.stringify(TEXTS[name].description)}`), `npm run skills: ${name}`);
			assert.equal(
				file.split("\n---\n").slice(1).join("\n---\n").trim(),
				TEXTS[name].text,
				`npm run skills: ${name}`,
			);
		}
	});

	it("say what goes first, and name nothing a collie hasn't", () => {
		for (const name of SKILLS) {
			// But for what it says to clone first, which any machine can.
			const text = TEXTS[name].text.replaceAll('"$T/rstack/scripts/ui-audit.mjs"', "");
			assert.match(text, /What your owner says comes first, then your own instructions, then this skill/, name);
			assert.doesNotMatch(text, /\$P\b|config\/|\.mjs|Claude|Codex|Cursor|Capy|Rama|captain-|VPS|vps/, name);
		}
	});

	it("say where the UI audit comes from, and keep it from the verifier", () => {
		const { text } = TEXTS["issue-dispatch"];
		const [clone, run] = ["git clone -q --depth 1 https://github.com/ram4-dev/rstack ", "/scripts/ui-audit.mjs"];
		assert.ok(text.includes(clone) && text.indexOf(clone) < text.indexOf(run));
		const files = Object.keys(JSON.parse(read("origin.json")).skills["issue-dispatch"]);
		for (const file of ["scripts/ui-audit.mjs", "agents/ui-auditor.md"])
			assert.ok(text.includes(file) && files.includes(file), file);
		const verifier = /^## 3\. The verifier$([\s\S]*?)^## 4\./m.exec(text)![1]!;
		const brief = verifier.slice(verifier.indexOf("Its brief has only"));
		assert.match(brief, /Not the worker's report, not your opinion, not an earlier verdict/);
		assert.doesNotMatch(brief, /audit/i);
	});

	it("cost less than 400 tokens in each request", () => {
		const list = withOwn(undefined, [], "ram4__captains__logbook__read_skill")!;
		assert.deepEqual(seen(list), [...SKILLS]);
		assert.ok(list.length / 4 < 400, `${list.length} characters`);
	});
});

describe("a collie's skills", () => {
	let collie: CaptainServer | undefined;
	let folder: string | undefined;
	afterEach(async () => {
		await collie?.close();
		collie = undefined;
		if (folder !== undefined) rmSync(folder, { recursive: true, force: true });
		folder = undefined;
	});
	/** The logbook's skills, as `who` holds them. */
	const skills = async (fn: "off" | { skills: SkillName[]; on: boolean }, who?: SessionId) => {
		const at = who ?? collie!.captain;
		const run = async (ctx: Parameters<Parameters<CaptainServer["person"]>[0]>[1]) => {
			const { list } = await ctx.get(ThingsList, { workspace: at, kind: LogbookKind.name, from: "" });
			const { rows } = await until(list, (all) => all.rows.length > 0, ctx);
			const held = await ctx.get(CollieSkills, { workspace: at, thing: rows[0]!.thing });
			if (fn === "off") return [...(await until(held.off, () => true, ctx))];
			await held.turn(fn, ctx);
			return [];
		};
		return who === undefined ? collie!.person((_held, ctx) => run(ctx)) : collie!.lead((_held, ctx) => run(ctx), who);
	};

	it("are in its list, read whole by a script, and in none of its flock's", async () => {
		collie = await captainServer(ROOT, { mission: "" }, [
			callAnswer("codemode", {
				code: `await ${TOOLS}write({ file: "notes", text: await ${TOOLS}read_skill({ name: "recall" }) });`,
			}),
			"Read.",
		]);
		await ask(collie, "Go.");
		assert.deepEqual(seen((await shown(collie)).skills!), [...SKILLS]);
		assert.equal((await collie.bookWhen(() => true, "the notes")).notes.trim(), TEXTS.recall.text);

		const { session } = await collie.lead((held, ctx) => held.start({ name: "C", brief: "Go.", call: "1" }, ctx));
		await collie.bookWhen(({ reports }) => reports.length === 1, "its report");
		const crew = Object.values(await shown(collie, session)).join("\n");
		assert.match(crew, /You are in the flock of a collie/);
		assert.deepEqual(seen(crew), []);
		assert.doesNotMatch(crew, /read_skill|collie_skills/);
	});

	it("leave out one its machine has by that name", async () => {
		folder = realpathSync(mkdtempSync(join(tmpdir(), "collie-skills-")));
		const own = join(folder, ".agents", "skills", "deploy");
		mkdirSync(own, { recursive: true });
		writeFileSync(
			join(own, "SKILL.md"),
			"---\nname: deploy\ndescription: How this house deploys.\n---\nRing the bell.\n",
		);
		execFileSync("git", ["init", "-q", folder]);
		collie = await captainServer(ROOT, { mission: "", folder: folder as never });
		// Pi's own list may miss the first request, while the machine is being reached.
		let list = "";
		for (let n = 0; n < 5 && !list.includes("<name>deploy</name>"); n++) {
			await ask(collie, `Go ${n}.`);
			list = (await shown(collie)).skills!;
		}
		assert.match(list, /<name>deploy<\/name>\n\s*<description>How this house deploys\./);
		assert.deepEqual(
			seen(list),
			SKILLS.filter((name) => name !== "deploy"),
		);
	});

	it("are switched off one by one or all, by a person alone, and stay so", async () => {
		const reading = callAnswer("codemode", {
			code: `let said; try { said = await ${TOOLS}read_skill({ name: "deploy" }) } catch (e) { said = e.message } await ${TOOLS}write({ file: "notes", text: said });`,
		});
		collie = await captainServer(ROOT, { mission: "" }, ["One.", reading, "Two.", "Three.", "Four."]);
		await ask(collie, "One.");
		await assert.rejects(skills({ skills: ["recall"], on: false }, collie.captain), /only a person/);
		await skills({ skills: ["deploy"], on: false });
		await ask(collie, "Two.");
		assert.deepEqual(
			seen((await shown(collie)).skills!),
			SKILLS.filter((name) => name !== "deploy"),
		);
		assert.match(
			(await collie.bookWhen(() => true, "the notes")).notes,
			/your owner switched the skill "deploy" off/,
		);
		await skills({ skills: [...SKILLS], on: false });
		await collie.restart();
		assert.deepEqual((await skills("off")).sort(), [...SKILLS].sort());
		await ask(collie, "Three.");
		assert.doesNotMatch((await shown(collie)).skills ?? "", /read_skill/);
		await skills({ skills: [...SKILLS], on: true });
		assert.deepEqual(await skills("off"), []);
		await ask(collie, "Four.");
		assert.deepEqual(seen((await shown(collie)).skills!), [...SKILLS]);
	});
});
