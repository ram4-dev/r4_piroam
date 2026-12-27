// A piece said aloud, only when its owner asks: by the voice their own device has, one sentence at a time, so the page
// shows the one being said. Nothing here starts by itself.

import { useCallback, useEffect, useMemo, useRef, useState } from "react";

/** `text` in sentences, as they are said. */
export const sentencesOf = (text: string): readonly string[] =>
	text
		.split(/(?<=[.!?…])\s+/u)
		.map((each) => each.trim())
		.filter((each) => each !== "");

const voices = () => globalThis.speechSynthesis?.getVoices() ?? [];
/** A voice for `language`: of the same place, else of the closest there is. Spanish from Argentina, else from America. */
export function voiceFor(
	language: string,
	all: readonly SpeechSynthesisVoice[] = voices(),
): SpeechSynthesisVoice | undefined {
	const [short = ""] = language.toLowerCase().split("-");
	const wanted = short === "es" ? ["es-ar", "es-uy", "es-419", "es-us", "es-mx", "es"] : [language, short];
	const tag = (voice: SpeechSynthesisVoice) => voice.lang.toLowerCase().replace("_", "-");
	return wanted
		.map((each) => all.find((voice) => tag(voice).startsWith(each.toLowerCase())))
		.find((voice) => voice !== undefined);
}

export type Voice = {
	readonly sentences: readonly string[];
	/** The one being said, or to be said next. */
	readonly at: number;
	readonly speaks: boolean;
	/** The device has no voice for it. */
	readonly mute: boolean;
	readonly toggle: () => void;
};

/** `text`'s voice; another text, or none, and it is silent. */
export function useVoice(text: string | undefined, language: string): Voice {
	const sentences = useMemo(() => (text === undefined ? [] : sentencesOf(text)), [text]);
	const [at, setAt] = useState(0);
	const [speaks, setSpeaks] = useState(false);
	const [mute, setMute] = useState(false);
	/** Goes up as it is told to stop: what was still to say then says nothing. */
	const turn = useRef(0);
	const stop = useCallback(() => {
		turn.current += 1;
		globalThis.speechSynthesis?.cancel();
		setSpeaks(false);
	}, []);
	// biome-ignore lint/correctness/useExhaustiveDependencies: `text`: another one is another voice.
	useEffect(() => {
		// Safari has its list only once asked.
		voices();
		return () => {
			stop();
			setAt(0);
			setMute(false);
		};
	}, [text, stop]);
	const toggle = () => {
		if (speaks) return stop();
		const voice = voiceFor(language);
		if (voice === undefined) return setMute(true);
		turn.current += 1;
		const mine = turn.current;
		const say = (next: number) => {
			if (turn.current !== mine) return;
			const words = sentences[next];
			setAt(words === undefined ? 0 : next);
			if (words === undefined) return setSpeaks(false);
			const said = new SpeechSynthesisUtterance(words);
			said.voice = voice;
			said.lang = voice.lang;
			said.onend = () => say(next + 1);
			said.onerror = () => turn.current === mine && stop();
			globalThis.speechSynthesis.speak(said);
		};
		setSpeaks(true);
		say(at);
	};
	return { sentences, at, speaks, mute, toggle };
}
