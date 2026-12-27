// What is changed of a request on its way out. Neither looks at its headers, where the key is.

/** Asks that machine and no other: whoever answers from there can't send the words on to somebody else. */
export const onlyTo =
	(host: string, on: { heard: (response: Response) => void; refused: () => void }): typeof fetch =>
	async (to, init) => {
		const url = new URL(to instanceof Request ? to.url : to);
		if (url.host !== host) {
			on.refused();
			throw new Error("inbox: another machine");
		}
		const response = await fetch(to, { ...init, redirect: "error" });
		on.heard(response);
		return response;
	};

const THINKS = ["reasoning_effort", "reasoning", "thinking", "enable_thinking", "chat_template_kwargs"] as const;
/**
 * A model that thinks first would spend on it the few tokens there are for one word. Pi says nothing of it to an endpoint
 * it doesn't know: this does, in the way of that API, where nothing was said.
 */
export function quiet(payload: unknown, model: { readonly api: string; readonly reasoning?: boolean }): unknown {
	if (model.api !== "openai-completions" || model.reasoning !== true) return undefined;
	if (payload === null || typeof payload !== "object" || THINKS.some((key) => key in payload)) return undefined;
	return { ...payload, reasoning_effort: "none" };
}
const NOT_TAKEN =
	"unrecogni[sz]ed|unknown|unsupported|unexpected|invalid (?:value|param|arg|option|type|field|input|enum)|(?:is|was) invalid|not (?:supported|allowed|permitted|recogni[sz]ed|valid)|(?:does not|doesn't|cannot|can't) (?:support|accept|take)|extra (?:input|field|parameter)s?";
const REFUSES = new RegExp(
	`(?:${NOT_TAKEN})[^\\n]{0,60}\\breasoning[_ .-]?effort|\\breasoning[_ .-]?effort\\b[^\\n]{0,60}(?:${NOT_TAKEN})`,
	"i",
);
/** It says which there are, and `none` isn't one: with the parameter's name or without it, nothing else has these. */
const OTHERS_ONLY =
	/(?:should be|must be|expected|one of|allowed|supported|valid|options|values)\b[^\n]{0,80}\blow\b[^\p{L}\n]{1,6}\bmedium\b[^\p{L}\n]{0,4}(?:,|or|and|\s)[^\p{L}\n]{0,6}\bhigh\b/iu;
/** It gives back what it was sent, or it is about what the message says. */
const OF_THE_WORDS =
	/\\?"(?:messages|content|role)\\?"\s*:|content|block|den(?:y|ied)|reject|violat|flagged|policy|risk|safety|moderat|filter|prohibited|sensitive/i;
const wordsOf = (text: string): string[] => text.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [];
/** Three words in a row of `sent`, anywhere in `failed`. */
function repeats(failed: string, sent: string): boolean {
	const all = ` ${wordsOf(failed).join(" ")} `;
	const words = wordsOf(sent);
	return words.some((_, at) => at + 3 <= words.length && all.includes(` ${words.slice(at, at + 3).join(" ")} `));
}
/**
 * Whether it was refused only for what `quiet` says, so that it may be asked once more without. In doubt it isn't: a
 * message goes out once, and an answer that copies the request names that parameter too.
 */
export const refusesQuiet = (status: number, failed: string, sent: string): boolean =>
	(status === 400 || status === 422) &&
	(REFUSES.test(failed) || OTHERS_ONLY.test(failed)) &&
	!OF_THE_WORDS.test(failed) &&
	!repeats(failed, sent);
