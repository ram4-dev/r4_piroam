import assert from "node:assert/strict";
import { it } from "node:test";
import type { CageNow } from "../contract.ts";
import { nameOf } from "../door.ts";
import { messages } from "../messages.ts";
import { ASK, noticeFor, textOf, whyOf } from "../notice.ts";
import { isSecret } from "../words.ts";

const now = {
	...{ on: "taller", machine: "m", folder: "/home/ana/tienda", accounts: { github: true, agents: false } },
	...{ grants: [], trouble: { why: "", detail: "" }, closed: [5432, 8080], closes: true },
} as unknown as CageNow;

it("says that the cage stopped it, where, and how to ask", () => {
	const why = whyOf("sh: 1: cannot create /home/ana/.bashrc: Read-only file system", now);
	assert.match(why!, /doesn't let it write in \/home\/ana\/\.bashrc/);
	assert.ok(why!.includes(ASK));
	assert.match(whyOf("EROFS: read-only file system, open '/etc/x'", now)!, /in \/etc\/x/);
	assert.match(whyOf("cat: /home/ana/.ssh/id: No such file or directory", now)!, /hides keys/);
	assert.match(whyOf("connect EACCES 127.0.0.1:5432", now)!, /Port 5432/);
});

it("says nothing when the cage has nothing to do with it", () => {
	for (const text of [
		"ok",
		"cat: x.txt: No such file or directory",
		"cat: /home/ana/tienda/.env: No such file or directory",
		"connect ECONNREFUSED 127.0.0.1:3000",
		"rm: cannot remove 'x': Permission denied",
	])
		assert.equal(whyOf(text, now), undefined, text);
	assert.equal(noticeFor({ output: [{ type: "text", text: "fine" }] }, now), undefined);
});

it("adds it to the text and to what a script reads, once", () => {
	const text = "touch: /etc/x: Read-only file system";
	const told = noticeFor({ output: [{ type: "text", text }], structuredOutput: { output: text, exitCode: 1 } }, now)!;
	assert.equal(told.output.length, 2);
	assert.match((told.structuredOutput as { output: string }).output, /\[cage\]/);
	assert.equal(noticeFor(told, now), undefined);
});

it("tells the agents what they have", () => {
	const text = textOf(now);
	assert.match(text, /You write in \/home\/ana\/tienda/);
	assert.match(text, /5432, 8080/);
	assert.doesNotMatch(text, /coding CLIs/);
});

it("names a cage by its folder and what was opened, whatever the order, and not by its accounts", () => {
	const plan = { session: "s", folder: "/a", accounts: { github: true, agents: true }, grants: [], round: 0 };
	const [x, y] = [
		{ what: "/x", mode: "read" as const },
		{ what: "/y", mode: "write" as const },
	];
	assert.equal(nameOf({ ...plan, grants: [x, y] }), nameOf({ ...plan, grants: [y, x, x] }));
	assert.equal(nameOf({ ...plan, accounts: { github: false, agents: false } }), nameOf(plan));
	const names = [
		plan,
		{ ...plan, grants: [x] },
		{ ...plan, grants: [y] },
		{ ...plan, round: 1 },
		{ ...plan, folder: "/b" },
	];
	assert.equal(new Set(names.map(nameOf)).size, names.length);
});

it("warns before a place of keys is opened", () => {
	for (const what of ["/home/ana/.ssh", "/home/ana/.aws", "/home/ana/x/secrets", "/home/ana/.config/gcloud"])
		assert.equal(isSecret(what), true, what);
	for (const what of ["/home/ana/tienda", "/srv/datos", "5432", "/home/ana/.config/git"])
		assert.equal(isSecret(what), false, what);
	assert.ok(messages);
});
