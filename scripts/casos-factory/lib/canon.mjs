// One way to write a value: keys in order of their code units, no spaces, and only what reads the same in any language.
// What has no plain form (a Map, `undefined` in a list, -0, an exponent, a whole number past 2^53) is an error, never
// something that looks like it.

/** `value` as canonical JSON; a key whose value is `undefined` isn't there. */
export function canon(value, at = "") {
	if (value === null || typeof value === "boolean") return String(value);
	if (typeof value === "string") return JSON.stringify(whole(value, at));
	if (typeof value === "number") return plain(value, at);
	if (Array.isArray(value)) return `[${value.map((each, index) => canon(each, `${at}/${index}`)).join(",")}]`;
	const proto = typeof value === "object" ? Object.getPrototypeOf(value) : undefined;
	if (proto !== Object.prototype && proto !== null) throw new Error(`no plain form at ${at || "/"}: ${String(value)}`);
	const keys = Object.keys(value)
		.filter((key) => value[key] !== undefined)
		.sort();
	return `{${keys.map((key) => `${JSON.stringify(whole(key, at))}:${canon(value[key], `${at}/${key}`)}`).join(",")}}`;
}

/** Half a pair of UTF-16 is no text in the languages that keep it as UTF-8. */
function whole(text, at) {
	if (!text.isWellFormed()) throw new Error(`a text with half a character at ${at || "/"}`);
	return text;
}

function plain(value, at) {
	const text = Object.is(value, -0) ? "-0" : String(value);
	const good =
		Number.isFinite(value) && !/e|^-0$/.test(text) && (!Number.isInteger(value) || Number.isSafeInteger(value));
	if (!good) throw new Error(`a number with no plain form at ${at || "/"}: ${text}`);
	return text;
}

/** Reads JSON; throws for a number that wouldn't be the one written, and for a text with half a character. */
export function parse(text) {
	return JSON.parse(text, (key, value, { source }) => {
		whole(key, "a key");
		if (typeof value === "string") return whole(value, key);
		if (typeof value !== "number") return value;
		if (Object.is(value, -0) || !Number.isFinite(value) || (Number.isInteger(value) && !Number.isSafeInteger(value)))
			throw new Error(`a number that isn't read as written at "${key}": ${source}`);
		return value;
	});
}
