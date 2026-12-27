import assert from "node:assert/strict";
import { it } from "node:test";
import { sentencesOf, voiceFor } from "../you-voice.ts";

const voice = (lang: string) => ({ lang, name: lang }) as SpeechSynthesisVoice;

it("says a text one sentence at a time, and a number with a point is no end", () => {
	assert.deepEqual(sentencesOf("Hola. ¿Todo bien? Bajó a 1.2 s… ¡Listo!"), [
		"Hola.",
		"¿Todo bien?",
		"Bajó a 1.2 s…",
		"¡Listo!",
	]);
	assert.deepEqual(sentencesOf("  "), []);
});

it("in Spanish, a voice from Argentina first, then the closest there is", () => {
	const all = ["en-US", "es-ES", "es-MX", "es_AR"].map(voice);
	assert.equal(voiceFor("es", all)?.lang, "es_AR");
	assert.equal(voiceFor("es-ES", all.slice(0, 3))?.lang, "es-MX");
	assert.equal(voiceFor("es", all.slice(0, 2))?.lang, "es-ES");
	assert.equal(voiceFor("en-GB", all)?.lang, "en-US");
	assert.equal(voiceFor("ja", all), undefined);
});
