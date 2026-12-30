const [A, B, C, D] = ["a", "b", "c", "d"].map((each) => each.repeat(40));
const [UNO, DOS, TRES] = ["acme/uno", "acme/dos", "acme/tres"];

const verdict = (id, text) => ({ id: `verdict.${id}`, fn: "verdict.verdictOf", input: { text } });
const pull = (id, typed) => ({ id: `pull.${id}`, fn: "verdict.pullOf", input: { typed } });
const last = (word, sha = A) => `VEREDICTO: ${word}\nHEAD: ${sha}`;

const publish = (id, said, { passed = true, repos = [UNO, DOS], sha = A, report = "Bien." } = {}) => ({
	...{ id: `publish.${id}`, fn: "publish.publish", input: { repos, said, passed, sha, run: "corrida-1", report } },
});
const follow = (id, said, queue) => ({
	...{ id: `follow.${id}`, fn: "publish.followQueue", input: { repo: UNO, said: { [UNO]: said }, queue } },
});
const ALL = ["success", "failure", "neutral"];

export default [
	verdict("pass", last("PASS")),
	verdict("fail", last("FAIL")),
	verdict("after-a-report", `# Informe\n\nTodo bien.\n\n${last("PASS")}\n`),
	verdict("marked", `**VEREDICTO: FAIL**\n\nHEAD: \`${A}\``),
	verdict("blank-lines-between", `VEREDICTO: PASS\n\n \t\n\nHEAD: ${A}\n\n`),
	verdict("windows-lines", `Bien.\r\nVEREDICTO: PASS\r\nHEAD: ${A}\r\n`),
	verdict("old-mac-lines", `VEREDICTO: PASS\rHEAD: ${A}`),
	verdict("indented", `   VEREDICTO: PASS   \n\tHEAD: ${A}`),
	verdict("hard-space-around", `\u00A0VEREDICTO: PASS\u00A0\nHEAD: ${A}`),
	verdict("no-space-after-colon", `VEREDICTO:PASS\nHEAD:${A}`),
	verdict("hard-space-after-colon", `VEREDICTO:\u00A0PASS\nHEAD: ${A}`),
	verdict("many-spaces-after-colon", `VEREDICTO:   PASS\nHEAD:\t${A}`),
	verdict("mark-inside-the-word", `VEREDICTO: PA*SS\nHEAD: ${A}`),
	verdict("the-last-of-two", `${last("PASS", B)}\n\n${last("FAIL")}`),
	verdict("words-after", `${last("PASS")}\nPero no estoy seguro.`),
	verdict("only-marks-after", `${last("PASS")}\n**\n\`\`\``),
	verdict("words-between", `VEREDICTO: PASS\nMirá esto.\nHEAD: ${A}`),
	verdict("the-other-way-round", `HEAD: ${A}\nVEREDICTO: PASS`),
	verdict("quoted", `> VEREDICTO: PASS\n> HEAD: ${A}`),
	verdict("in-a-list", `- VEREDICTO: PASS\n- HEAD: ${A}`),
	// One line alone with something before it, or after.
	...Object.entries({ quoted: "> ", "in-a-list": "- ", "with-a-word": "Mi ", underlined: "_", tilde: "~" }).flatMap(
		([name, mark]) => [
			verdict(`${name}.only-the-verdict`, `${mark}VEREDICTO: PASS\nHEAD: ${A}`),
			verdict(`${name}.only-the-head`, `VEREDICTO: PASS\n${mark}HEAD: ${A}`),
			verdict(`${name}.after-the-verdict`, `VEREDICTO: PASS${mark}x\nHEAD: ${A}`),
			verdict(`${name}.after-the-head`, `VEREDICTO: PASS\nHEAD: ${A}${mark}x`),
		],
	),
	verdict("underlined.both", `_VEREDICTO: PASS_\n_HEAD: ${A}_`),
	verdict("underlined.only-the-verdict-around", `_VEREDICTO: PASS_\nHEAD: ${A}`),
	verdict("underlined.only-the-head-around", `VEREDICTO: PASS\n_HEAD: ${A}_`),
	verdict("point-after-the-verdict", `VEREDICTO: PASS.\nHEAD: ${A}`),
	verdict("point-after-the-head", `VEREDICTO: PASS\nHEAD: ${A}.`),
	verdict("starred.only-the-verdict", `**VEREDICTO: PASS**\nHEAD: ${A}`),
	verdict("ticked.only-the-verdict", `\`VEREDICTO: PASS\`\nHEAD: ${A}`),
	verdict("starred.only-the-head", `VEREDICTO: PASS\n**HEAD:** ${A}`),
	verdict("both-words", `VEREDICTO: PASS o FAIL\nHEAD: ${A}`),
	verdict("lower-case", `veredicto: pass\nHEAD: ${A}`),
	verdict("another-word", `VEREDICTO: PASSED\nHEAD: ${A}`),
	verdict("in-english", `VERDICT: PASS\nHEAD: ${A}`),
	verdict("space-before-colon", `VEREDICTO : PASS\nHEAD: ${A}`),
	verdict("no-head", "VEREDICTO: PASS"),
	verdict("only-head", `HEAD: ${A}`),
	...[39, 40, 41].map((length) => verdict(`head-of-${length}`, last("PASS", "a".repeat(length)))),
	verdict("head-in-capitals", last("PASS", A.toUpperCase())),
	verdict("head-of-no-hex", last("PASS", "g".repeat(40))),
	verdict("in-one-line", `VEREDICTO: PASS HEAD: ${A}`),
	verdict("head-of-every-digit", last("PASS", "0123456789abcdef".repeat(3).slice(0, 40))),
	verdict("empty", ""),
	verdict("blank", " \n \n"),

	pull("address", "https://github.com/acme/uno/pull/7"),
	pull("short", "acme/uno#7"),
	pull("spaces-around", "  acme/uno#7\n"),
	pull("address-of-its-files", "https://github.com/acme/uno/pull/7/files?w=1"),
	pull("address-with-query", "https://github.com/acme/uno/pull/7?w=1"),
	pull("address-with-anchor", "https://github.com/acme/uno/pull/7#issue-1"),
	pull("address-without-scheme", "github.com/acme/uno/pull/7"),
	pull("not-https", "http://github.com/acme/uno/pull/7"),
	pull("another-site", "https://github.example/acme/uno/pull/7"),
	pull("an-issue", "https://github.com/acme/uno/issues/7"),
	pull("path-alone", "acme/uno/pull/7"),
	pull("number-alone", "7"),
	pull("number-0", "acme/uno#0"),
	pull("number-with-0-first", "acme/uno#07"),
	pull("number-of-9", "acme/uno#999999999"),
	pull("number-of-10", "acme/uno#1000000000"),
	pull("number-1", "acme/uno#1"),
	pull("number-with-0-inside", "acme/uno#109"),
	pull("owner-of-1", "a/uno#7"),
	pull("name-of-1", "acme/u#7"),
	pull("digits-everywhere", "0a9/9b0#90"),
	pull("owner-digits-alone", "90/09#7"),
	pull("owner-9-first", "9acme/uno#7"),
	pull("name-three-dots", "acme/...#7"),
	pull("name-three-dots-address", "https://github.com/acme/.../pull/7"),
	pull("letters-after", "acme/uno#7a"),
	pull("owner-with-dash-first", "-acme/uno#7"),
	pull("dashes-inside", "ac-me/u-n.o_#7"),
	pull("owner-of-39", `${"a".repeat(39)}/uno#7`),
	pull("owner-of-40", `${"a".repeat(40)}/uno#7`),
	pull("name-of-100", `acme/${"b".repeat(100)}#7`),
	pull("name-of-101", `acme/${"b".repeat(101)}#7`),
	pull("name-a-dot", "acme/.#7"),
	pull("name-a-dot-address", "https://github.com/acme/./pull/7"),
	pull("name-two-dots-address", "https://github.com/acme/../pull/7"),
	pull("name-dots-and-more", "acme/..uno#7"),
	pull("name-dot-short", "acme/..#7"),
	pull("empty", ""),

	// Whatever a commit was told, and what is said of it now.
	...[true, false].flatMap((passed) =>
		[[], ...ALL.map((one) => [one]), ["failure", "success"], ["success", "failure"], ["neutral", "failure"]].map(
			(before) =>
				publish(
					`${passed ? "pass" : "fail"}.after-${before.join("-") || "nothing"}`,
					{ [UNO]: { [A]: before } },
					{ passed },
				),
		),
	),
	publish("where.the-first-that-has-it", { [UNO]: {}, [DOS]: { [A]: [] } }),
	publish("where.both-have-it", { [UNO]: { [A]: [] }, [DOS]: { [A]: [] } }),
	publish("where.the-second-had-failed", { [UNO]: { [A]: [] }, [DOS]: { [A]: ["failure"] } }),
	publish("where.the-first-had-failed", { [UNO]: { [A]: ["failure"] }, [DOS]: { [A]: [] } }),
	publish("where.another-commit-had-failed", { [UNO]: { [A]: [], [B]: ["failure"] } }),
	publish("where.named-as-what-an-object-has", {}, { repos: ["constructor"], sha: "constructor" }),
	publish("where.nowhere", { [UNO]: { [B]: [] } }),
	publish("where.no-repositories", {}, { repos: [] }),
	// The report isn't shown, only how long it is: in units of UTF-16.
	publish("report.empty", { [UNO]: { [A]: [] } }, { report: "" }),
	publish("report.with-accents", { [UNO]: { [A]: [] } }, { report: "Falló acá ✗ \u{1F600}", passed: false }),

	// Commits of a merge queue.
	...ALL.map((one) => follow(`head-${one}`, { [B]: [one], [C]: [] }, [{ commit: C, head: B }])),
	follow("head-success-then-failure", { [B]: ["success", "failure"], [C]: [] }, [{ commit: C, head: B }]),
	follow("head-not-told", { [B]: [], [C]: [] }, [{ commit: C, head: B }]),
	follow("head-not-there", { [C]: [] }, [{ commit: C, head: B }]),
	...ALL.map((one) => follow(`told-${one}-already`, { [B]: ["success"], [C]: [one] }, [{ commit: C, head: B }])),
	follow("commit-not-there", { [B]: ["success"] }, [{ commit: C, head: B }]),
	follow("is-its-own-head", { [B]: ["success"] }, [{ commit: B, head: B }]),
	follow("several", { [A]: ["success"], [B]: ["failure"], [C]: [], [D]: [] }, [
		{ commit: C, head: B },
		{ commit: D, head: A },
	]),
	follow("twice-the-same", { [A]: ["success"], [D]: [] }, [
		{ commit: D, head: A },
		{ commit: D, head: A },
	]),
	follow("empty", { [A]: ["success"] }, []),
	{ ...follow("invalid", {}, []), input: { repo: UNO, said: { [UNO]: { [A]: ["passed"] } }, queue: [] } },
	{ ...publish("invalid", {}), input: { repos: [TRES] } },
];
