// A flock with a session in each state, for the browser tests of its sheep: in the panel's tab and in the sidebar.
import { BACKGROUND_CONTEXT as context, type SessionId } from "@earendil-works/pi-roam/v1";
import { Things } from "@earendil-works/pi-roam/v1/server";
import { callAnswer, ids, testModelProvider } from "@earendil-works/pi-roam/v1/testing";
import type { CrewRole } from "../contract.ts";
import { fakeGithub, fakeIssue } from "./fake-github.ts";
import type { captainPage } from "./issue-page.ts";

export const APP = "octocat/tienda";
/** The folders of the looks and plugins to have beside, RAM4's for one. */
export const BESIDE = (process.env.SHEEP_LOOK ?? "").split(":").filter(Boolean);
const WORK = callAnswer("bash", { command: "sleep 200" });
const ASK = callAnswer("codemode", {
	code: `return await tools.pi__things__workspace__ask({ question: "¿Cobramos en pesos o en dólares?", choices: ["Pesos", "Dólares"] });`,
});
/** Cut off: the test model can't read it, so the run fails. */
const BROKEN = "\u0001call bash {";

type Made = {
	name: string;
	script: string[];
	role?: CrewRole;
	issue?: string;
	stop?: true;
	/** What its collie says of its report; left out: that it is done. `with`: the one it waits for. */
	left?: "review" | "session" | "open";
	with?: string;
	sheep: string;
	says: RegExp;
};
export const FLOCK: readonly Made[] = [
	{
		name: "Pago con tarjeta",
		script: [ASK, "Pregunté la moneda."],
		sheep: "campana",
		says: /^(Te espera|Waits for you)$/,
	},
	{ name: "Migrar la base", script: [BROKEN], sheep: "negra", says: /^(Falló|Failed)$/ },
	{
		...{ name: "Carrito nuevo", script: [WORK], role: "worker", issue: `${APP}#12` },
		...{ sheep: "casco", says: /^(Trabajando|Working) · Worker$/ },
	},
	{ name: "Probar el carrito", script: [WORK], role: "verifier", sheep: "lentes", says: / · (Verificador|Verifier)$/ },
	{ name: "Compra en un celular", script: [WORK], role: "validation", sheep: "soporte", says: / · Valid/ },
	{ name: "Diseño de envíos", script: [WORK], role: "architect", sheep: "minera", says: / · (Arquitecto|Architect)$/ },
	{ name: "Ordenar las fotos", script: [WORK], sheep: "clasica", says: /^(Trabajando|Working)$/ },
	{
		...{ name: "Buscador", script: ["Listo: busca por nombre y por marca."], role: "worker", issue: `${APP}#7` },
		...{ sheep: "esquilada", says: /^(Terminó: lista para archivar|Done: ready to archive)$/ },
	},
	{ name: "Reseñas", script: [WORK], stop: true, sheep: "dormida", says: /^(Detenida|Stopped)$/ },
	{
		name: "Textos de la portada",
		script: ["Los textos están listos: 3 títulos y 12 descripciones, revisados con la guía de estilo de la tienda."],
		...{ sheep: "pastando", says: /^(Libre|Free) / },
	},
	{
		...{ name: "Cupones de descuento", script: ["Los cupones andan. PR #31."], role: "worker" },
		...{ left: "review", with: "Probar el carrito", sheep: "lupa", says: /(la revisa|by) Probar el carrito/ },
	},
	{
		...{ name: "Costo de envío", script: ["Falta el carrito nuevo para seguir."], role: "worker" },
		...{ left: "session", with: "Carrito nuevo", sheep: "reloj", says: /^(Espera a|Waits for) Carrito nuevo/ },
	},
	{
		...{ name: "Página de inicio", script: ["El inicio está listo para mirar."], left: "open" },
		...{ sheep: "carta", says: /^(El collie todavía no la atendió|The collie hasn't seen to it yet)/ },
	},
];
/** The issues its sessions are on; and one left at a question, which nobody is on. */
export const flockGithub = () =>
	fakeGithub({
		[APP]: {
			issues: [
				fakeIssue(APP, 12, { title: "Carrito nuevo", labels: ["agent:running"] }),
				fakeIssue(APP, 7, { title: "Buscador", state: "CLOSED" }),
				fakeIssue(APP, 9, { title: "Cupones", labels: ["agent:question"] }),
			],
		},
	});

/** Starts them all, each on a model of its own that answers by its script. */
export async function startFlock(page: Awaited<ReturnType<typeof captainPage>>): Promise<void> {
	const { server } = page;
	const pi = await server.host.root(async (ctx) => (await ctx.get(Things, {})).pi({}, ctx), context);
	await page.lead((book, ctx) => book.refresh({ force: true }, ctx));
	await page.limit(20);
	const sessions = new Map<string, SessionId>();
	for (const [at, { name, script, role, issue, stop }] of FLOCK.entries()) {
		const provider = await testModelProvider(
			server,
			{ workspace: pi, by: page.as, script, name: `Faux ${at}` },
			context,
		);
		const model = { provider, model: ids.model("faux-1"), thinking: "off" } as const;
		const asked = { name, brief: "Work.", call: `sheep-${at}`, model, role, issue };
		const { session } = await page.lead((book, ctx) => book.start(asked, ctx));
		sessions.set(name, session);
		if (!stop) continue;
		// One stopped before it has its brief never gets it: it is stopped at work.
		const has = async () => (await page.lead((book, ctx) => book.readCrew({ session, entries: 1 }, ctx))).state;
		const works = async () =>
			(await page.lead((book, ctx) => book.listCrew({}, ctx))).find((each) => each.session === session)?.lastEntryAt;
		for (let tries = 0; (await works()) == null || (await has()) !== "working"; tries++) {
			if (tries > 300) throw new Error(`${name}: it never began`);
			await new Promise((resolve) => setTimeout(resolve, 100));
		}
		await page.lead((book, ctx) => book.stopCrew({ session }, ctx));
	}
	// The collie says what became of each report, once it has it.
	const ended = FLOCK.filter(({ sheep }) => ["esquilada", "dormida", "pastando", "lupa", "reloj"].includes(sheep));
	for (const { name, left, with: other } of ended) {
		const session = sessions.get(name)!;
		const waits = { state: "session" as const, on: sessions.get(other ?? ""), review: left === "review" };
		const said = { session, note: "Visto", ...(left === undefined ? { state: "done" as const } : waits) };
		for (let tries = 0; ; tries++) {
			const [one] = await page.lead((book, ctx) => book.attend({ reports: [said] }, ctx));
			if (one!.ok) break;
			if (tries > 300) throw new Error(`${name}: ${one!.why}`);
			await new Promise((resolve) => setTimeout(resolve, 100));
		}
	}
}
