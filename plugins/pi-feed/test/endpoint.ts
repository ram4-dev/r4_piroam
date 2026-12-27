// In the place of a compatible endpoint, a machine here that speaks as its API does and writes down all it is sent: what
// goes out is read as it would go, through Pi's own code, from a session's own worker.
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { BACKGROUND_CONTEXT as context, until, type WorkspaceId, withTicks } from "@earendil-works/pi-roam/v1";
import { CredentialSignIn, flowOf } from "@earendil-works/pi-roam/v1/auth";
import { CompatibleKind } from "@earendil-works/pi-roam/v1/providers";
import { makeThing, Things } from "@earendil-works/pi-roam/v1/server";
import { type PagePerson, type TestServer, within } from "@earendil-works/pi-roam/v1/testing";

export const KEY = "sk-CLAVE-DE-PRUEBA-7f3a";
export const MODEL = "small-flash";
export type Sent = { readonly headers: Record<string, unknown>; readonly raw: string };

/** Made and signed in as a person does. */
export async function endpoint(server: TestServer, place: WorkspaceId, by: PagePerson, host: string) {
	// Where keys are kept is still being made as the server starts.
	for (const end = Date.now() + 20_000; ; await new Promise((resolve) => setTimeout(resolve, 200)))
		try {
			const provider = await made(server, place, by, host);
			return { provider: provider as never, model: MODEL as never, thinking: "off" as const };
		} catch (error) {
			if (Date.now() > end || !String(error).includes("vault")) throw error;
		}
}
async function made(server: TestServer, place: WorkspaceId, by: PagePerson, host: string): Promise<string> {
	const attempt = await (await server.client(by, context)).root(async (ctx) => {
		const auth = await ctx.get(CredentialSignIn, {});
		const id = await auth.start({ flow: flowOf(CompatibleKind), method: "api_key" }, ctx);
		const asked = await until(
			auth.attempt,
			(now) => now?.status === "working" && now.prompt !== null,
			within("the key", ctx),
		);
		await auth.answer({ prompt: (asked as unknown as { prompt: { prompt: never } }).prompt.prompt, value: KEY }, ctx);
		await until(auth.attempt, (now) => now?.status === "done", within("signed in", ctx));
		return id;
	}, context);
	return server.host.root(async (ctx) => {
		const connection = { api: "openai-completions" as const, baseUrl: `http://${host}/v1` };
		const { thing } = await makeThing(
			await ctx.get(Things, {}),
			CompatibleKind,
			{ workspace: place, name: "own", input: { connection, attempt }, by: { kind: "person", person: by.person } },
			ctx,
		);
		const held = withTicks(await ctx.get(CompatibleKind.contract, { workspace: place, thing }), "configure")!;
		const definition = { id: MODEL, name: "Small Flash", reasoning: true, contextWindow: 1_048_576 };
		await held.setModel({ model: MODEL as never, definition }, ctx);
		return thing;
	}, context);
}

/** `loud`: it takes no `reasoning_effort`. `to`: it sends whoever asks to another machine. `late`: how long it takes. */
export async function machine(answer: (text: string) => string) {
	const got: Sent[] = [];
	const state = { status: 200, error: "Insufficient Balance", loud: false, to: "", late: 0, usage: true };
	const server = createServer(async (request, response) => {
		let raw = "";
		for await (const part of request) raw += part;
		got.push({ headers: request.headers, raw });
		const { late, loud, status, to, error, usage } = { ...state };
		if (late > 0) await new Promise((resolve) => setTimeout(resolve, late));
		const bad = (code: number, message: string) => {
			response.writeHead(code, { "content-type": "application/json" });
			response.end(JSON.stringify({ error: { message } }));
		};
		if (to !== "") {
			response.writeHead(307, { location: `http://${to}${request.url}` });
			return response.end();
		}
		const { messages, ...rest } = JSON.parse(raw) as { messages: { content: unknown }[] } & Record<string, unknown>;
		if (loud && "reasoning_effort" in rest) return bad(400, "Unrecognized argument: reasoning_effort");
		if (status !== 200) return bad(status, error);
		const said = messages.at(-1)!.content;
		const text = typeof said === "string" ? said : (said as { text: string }[]).map((part) => part.text).join("");
		const chunk = (more: object) =>
			response.write(
				`data: ${JSON.stringify({ id: "1", object: "chat.completion.chunk", created: 1, model: "x", ...more })}\n\n`,
			);
		response.writeHead(200, { "content-type": "text/event-stream" });
		chunk({ choices: [{ index: 0, delta: { role: "assistant", content: answer(text) } }] });
		chunk({ choices: [{ index: 0, delta: {}, finish_reason: "stop" }] });
		if (usage) chunk({ choices: [], usage: { prompt_tokens: 700, completion_tokens: 300, total_tokens: 1_000 } });
		response.end("data: [DONE]\n\n");
	});
	await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
	return {
		...{ got, state },
		host: `127.0.0.1:${(server.address() as AddressInfo).port}`,
		close: async () => {
			server.closeAllConnections();
			await new Promise((resolve) => server.close(resolve));
		},
	};
}
