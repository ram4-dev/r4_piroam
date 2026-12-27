// A question the collie asked with Pi's own tool: as a piece, and as the collie itself finds it and takes it away.
import assert from "node:assert/strict";
import { afterEach, beforeEach, describe, it } from "node:test";
import {
	agentTool,
	BACKGROUND_CONTEXT as context,
	RequestInbox,
	type SessionId,
	withTicks,
} from "@earendil-works/pi-roam/v1";
import { AgentConversation, SessionControl } from "@earendil-works/pi-roam/v1/sessions";
import { callAnswer, ROOT_CONVERSATION } from "@earendil-works/pi-roam/v1/testing";
import { LogbookKind } from "../contract.ts";
import { answeredBy, askedPiece, type Question, requestOf } from "../you-asked.ts";
import { OwnAsked } from "../you-contract.ts";
import { groupOf, readPiece } from "../you-pieces.ts";
import { asServer, captain, close, open, owner, start, t } from "./world.ts";
import { show } from "./you-world.ts";

const ASKED = { request: "r1", session: "s", question: "¿Pesos o dólares?", why: "", choices: ["Pesos"], at: 5 };
const asked = (more: object) => askedPiece({ ...ASKED, ...more } as unknown as Question);

it("is a piece with its words and its answers, that waits, and none of the collie's can be taken for it", () => {
	const row = asked({ why: "Para la tienda." });
	assert.deepEqual(row.piece, {
		...{ id: "ask:r1", kind: "question", title: "¿Pesos o dólares?", text: "Para la tienda.", actions: ["Pesos"] },
	});
	assert.deepEqual([groupOf(row), requestOf(row.piece.id), requestOf("pay")], ["waits", "r1", undefined]);
	assert.ok("wrong" in readPiece({ ...row.piece, actions: ["a", "b"] }));
	const long = asked({ question: `¿${"Qué hacemos con esto ".repeat(20)}?`, why: "Porque sí." }).piece;
	assert.ok(long.title!.length < 100 && long.text!.startsWith("¿Qué hacemos") && long.text!.endsWith("Porque sí."));
	const by = [asked({}), asked({ choices: [] }), asked({ choices: null })].map(({ piece }) => answeredBy(piece));
	assert.deepEqual(by, ["buttons", "words", "flock"]);
	assert.equal(groupOf(asked({ choices: [] })), "waits");
	assert.equal(answeredBy({ id: "pay", kind: "question", actions: ["a", "b"] }), undefined);
});

describe("the collie", () => {
	beforeEach(() => open());
	afterEach(close);
	const inbox = () =>
		t.host.root(
			async (ctx) => {
				const { rows } = await (await ctx.get(RequestInbox, {})).page({ closed: false, limit: 100 }, ctx);
				return rows.map(({ description, conversation }) => [description, conversation === undefined]);
			},
			context,
			{ principal: owner },
		);
	const waiting = async (count: number) => {
		for (let tries = 0; ; tries++) {
			const rows = await inbox();
			if (rows.length === count) return rows;
			assert.ok(tries < 200, `${JSON.stringify(rows)}, not ${count}`);
			await new Promise((resolve) => setTimeout(resolve, 50));
		}
	};
	const said = (session: SessionId) =>
		asServer(async (ctx) => {
			const conversation = await ctx.get(AgentConversation, { session, conversation: ROOT_CONVERSATION });
			const { items } = await withTicks(conversation, "read")!.entries({ limit: 100, order: "ascending" }, ctx);
			return JSON.stringify(items);
		});
	const tell = (session: SessionId, text: string) =>
		asServer(async (ctx) =>
			(await ctx.get(SessionControl, { session })).send(
				{ text, author: { kind: "person", person: owner.person, name: "Ana" }, requestId: text },
				ctx,
			),
		);

	it("finds what it asked in list_reports, with its words, and takes it away; what it showed isn't there", async () => {
		const list = `tools.${agentTool(LogbookKind.name, "list-reports")}({})`;
		const who = await captain("Asks", "", [
			callAnswer("codemode", {
				code: 'return await tools.pi__things__workspace__ask({ question: "Pesos or dollars?", choices: ["Pesos", "Dollars"] });',
			}),
			"Asked.",
			callAnswer("codemode", {
				code: `const { asked } = await ${list};
const took = await tools.pi__things__workspace__withdraw({ request: asked[0].request });
const { asked: left } = await ${list};
return ["FOUND", asked.length, asked[0].question, took.status, left === undefined].join("|");`,
			}),
			"Taken away.",
		]);
		await show({ id: "pay", kind: "decision", title: "Publish it?", actions: ["Publish", "Not yet"] }, who);
		await waiting(1);
		await tell(who.captain, "Ask me.");
		// What it showed was asked from no conversation: so the page tells them apart.
		assert.deepEqual((await waiting(2)).toSorted(), [
			["Pesos or dollars?", false],
			["Publish it?", true],
		]);
		await tell(who.captain, "Never mind.");
		assert.deepEqual(await waiting(1), [["Publish it?", true]]);
		for (let tries = 0; !(await said(who.captain)).includes("FOUND|1|Pesos or dollars?|closed|true"); tries++) {
			assert.ok(tries < 100, await said(who.captain));
			await new Promise((resolve) => setTimeout(resolve, 100));
		}
		// Its flock reads none of it.
		const sheep = await start(who);
		const as = { principal: { kind: "worker", session: sheep } } as const;
		const read = t.host.root(
			async (ctx) => (await ctx.get(OwnAsked, { thing: who.logbook })).open({}, ctx),
			context,
			as,
		);
		await assert.rejects(read, /only the collie/);
	});
});
