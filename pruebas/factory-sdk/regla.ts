// Whether a failed attempt was the server's fall, told only by typed facts. Each rule adds a condition to the one before.

export type Facts = {
	/** Durable's reason, a closed list: `model_error` is any failure of a request, the server's fall among them. */
	readonly reason: string;
	readonly sentBoot: string;
	readonly nowBoot: string;
	readonly outputTokens: number;
	readonly endedAt: number;
	readonly mark: "none" | "server-there" | "server-gone";
	/** When the server that sent it last noted it was alive, and when the one that asks began. */
	readonly aliveAt: number;
	readonly bootedAt: number;
};

const TYPED = ["interrupted", "restart_limit"];
const changed = (f: Facts) => f.reason === "model_error" && f.sentBoot !== "" && f.sentBoot !== f.nowBoot;
const noAnswer = (f: Facts) => changed(f) && f.outputTokens === 0;

export const RULES = {
	/** The server is another one. */
	arranque: changed,
	/** And the model answered nothing: the design's second condition. */
	"arranque + sin tokens": noAnswer,
	/** And it failed at most 10 s before the new server began: the design's third, "a short window". */
	"arranque + sin tokens + 10 s": (f: Facts) => noAnswer(f) && f.bootedAt - f.endedAt <= 10_000,
	/** And it failed once the old server had said its last, and before the new one began. */
	"arranque + sin tokens + nadie arriba": (f: Facts) =>
		noAnswer(f) && f.endedAt >= f.aliveAt && f.endedAt <= f.bootedAt,
	/**
	 * And the worker didn't note, when the run ended, that its server was there. No clock in it: a worker that loses its
	 * server leaves before it can note anything.
	 */
	"arranque + sin tokens + sin nota del worker": (f: Facts) => noAnswer(f) && f.mark !== "server-there",
	/** The worker's own note that its server was gone. */
	"nota del worker": (f: Facts) => f.reason === "model_error" && f.mark === "server-gone",
	/** The two best at once. */
	"sin nota y nadie arriba": (f: Facts) =>
		noAnswer(f) && f.mark !== "server-there" && f.endedAt >= f.aliveAt && f.endedAt <= f.bootedAt,
} as const satisfies Record<string, (f: Facts) => boolean>;
export type Rule = keyof typeof RULES;

/** Durable says it itself. */
export const isTyped = (f: Pick<Facts, "reason">) => TYPED.includes(f.reason);
