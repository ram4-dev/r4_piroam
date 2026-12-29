// The owner's chat with their collie in a real browser, over a real server: what the collie shows with its own tool, one
// piece at a time; answered, put off, written about and found again; by a finger and by the keyboard.
// YOU_BESIDE: the folders of the looks to have beside, separated by `:`.
import assert from "node:assert/strict";
import { it } from "node:test";
import { fileURLToPath } from "node:url";
import { until } from "@earendil-works/pi-roam/v1";
import { BROWSER_SKIP, type Browser, callAnswer, DESKTOP, PHONE, within } from "@earendil-works/pi-roam/v1/testing";
import { front, inFront, pause, type YouPage, youPage } from "./you-page.ts";

const picture = (name: string) => fileURLToPath(new URL(`../${name}`, import.meta.url));
const PORTRAIT = picture("collies/mate.webp");
const WIDE = picture("docs/avatar.webp");
const beside = (process.env.YOU_BESIDE ?? "").split(":").filter(Boolean);

const PAY = {
	...{ id: "pay", kind: "decision", title: "Publish the card payment?", short: "the payment", spends: true },
	...{ text: "Three payments went through. From now on it charges.", actions: ["Publish", "Not yet"] },
	files: [{ path: PORTRAIT }],
};
const LOGO = {
	...{ id: "logo", kind: "choice", title: "Which logo?", short: "the logo", pick: 2 },
	files: [
		{ path: PORTRAIT, label: "Mate" },
		{ path: picture("collies/chef.webp"), label: "Chef" },
	],
};
const DAY = [
	{ id: "agenda", kind: "job", title: "New agenda", stage: "ready" },
	{ id: "speed", kind: "job", title: "Opens fast", stage: "doing" },
	LOGO,
	{ id: "failed", kind: "trouble", title: "Two notices were not sent", value: "2 of 40" },
	{ id: "fast", kind: "number", title: "Opens faster", value: "1.2 s", series: [48, 21, 12].map(bar) },
	{ id: "screens", kind: "images", title: "The new screens", files: [{ path: WIDE }, { path: PORTRAIT }] },
	{ id: "before", kind: "compare", title: "How it looks now", files: [{ path: WIDE }, { path: PORTRAIT }] },
] as const;
function bar(value: number, at: number) {
	return { label: `Day ${at + 1}`, value };
}

const count = (browser: Browser, selector: string) =>
	browser.evaluate<number>(`document.querySelectorAll(${JSON.stringify(selector)}).length`);
const marks = (browser: Browser) =>
	browser.evaluate<string[]>(`[...document.querySelectorAll("[data-you-mark]")].map((mark) => mark.dataset.youMark)`);
const pane = (browser: Browser) => browser.text("[data-you-pane]");
const says = (browser: Browser, words: string) =>
	browser.wait(`document.querySelector("[data-you-pane]").innerText.includes(${JSON.stringify(words)})`);
const press = async (browser: Browser, key: string) => {
	const text = key.length === 1 ? key : undefined;
	for (const type of ["keyDown", "keyUp"])
		await browser.call("Input.dispatchKeyEvent", {
			type,
			key,
			...(text !== undefined && type === "keyDown" ? { text } : {}),
		});
};
const talkOf = (page: YouPage, ready: (said: readonly { text: string; sent: boolean }[]) => boolean) =>
	page.lead((you, ctx) => until(you.talk, ready, within("what they said", ctx)));
/** Its own size once every picture in front is in. */
const loaded = (browser: Browser) =>
	browser.wait(
		`[...document.querySelectorAll("[data-you-slide]:not([inert]) img")].every((image) => image.complete && image.naturalWidth > 0)`,
	);
/** Nothing is out of the window, and what is pressed is large enough for a finger. */
async function fits(browser: Browser, finger: boolean): Promise<void> {
	const wrong = await browser.evaluate<string[]>(`(() => {
		const screen = document.querySelector("[data-you]").getBoundingClientRect();
		const parts = [...document.querySelectorAll("[data-you-pane] *, [data-you-write] *, [data-you-home], [data-you-find]")];
		return parts.filter((part) => part.checkVisibility()).flatMap((part) => {
			const { left, right, bottom, width, height } = part.getBoundingClientRect();
			if (width === 0) return [];
			const out = left < screen.left - 1 || right > screen.right + 1 || bottom > screen.bottom + 1;
			const small = ${finger} && part.matches("button:not([data-you-mark], [data-you-later], [data-you-back], [data-you-back-is])") && Math.min(width, height) < 38;
			return out || small ? [(out ? "out: " : "small: ") + part.outerHTML.slice(0, 120)] : [];
		});
	})()`);
	assert.deepEqual(wrong, []);
}

it("the collie shows with its own tool, and its owner answers, by touch", { skip: BROWSER_SKIP }, async () => {
	const script = [
		callAnswer("show", PAY),
		"Done.",
		callAnswer("show", {
			...{ id: "said", kind: "text", text: "It gives the money back.", about: "pay" },
		}),
		"Done.",
		"Published.",
	];
	const page = await youPage({ viewport: PHONE, script, made: { mission: "Show me the payment." }, beside });
	const { browser } = page;
	try {
		await page.visit();
		await inFront(browser, "pay");
		await loaded(browser);
		assert.match(await pane(browser), /Publish the card payment\?/);
		// Nothing of its flock's chat is here: neither the mission nor what it says in plain words.
		assert.doesNotMatch(await browser.text("[data-you]"), /Show me the payment|Done\./);
		await page.shot("pay-phone");
		await fits(browser, true);

		// What they write is about the piece in front, and so is the answer.
		assert.equal(
			await browser.evaluate(`document.querySelector("[data-you-text]").placeholder`),
			"Write about the payment",
		);
		await browser.type("[data-you-text]", "And if it fails?");
		await page.shot("write-phone");
		await browser.click("[data-you-send]");
		await says(browser, "And if it fails?");
		await says(browser, "It gives the money back.");
		const [asked] = await talkOf(page, (all) => all.some(({ sent }) => sent));
		assert.equal(asked?.text, "And if it fails?");

		// An answer can be taken back, and only then does the collie hear it.
		await browser.click('[data-you-choice="Publish"]');
		await browser.wait('document.querySelector("[data-you-held]") !== null');
		await browser.click("[data-you-undo]");
		await browser.wait("document.querySelector('[data-you-choice=\"Publish\"]') !== null");
		await browser.click('[data-you-choice="Publish"]');
		await inFront(browser, "");
		await browser.wait('document.querySelector("[data-you-held]") === null');
		const said = await talkOf(page, (all) => all.some(({ text, sent }) => text === "Publish" && sent));
		assert.equal(said.filter(({ text }) => text === "Publish").length, 1);
		await says(browser, "Nothing waits for you");
		await page.shot("calm-phone");

		// The collie heard it as their message, and the chat with its flock shows it so, without the marks its model reads.
		await browser.click("[data-you-flock]");
		await browser.wait('document.querySelectorAll("[data-you-owner-said]").length === 2');
		assert.match(await browser.text("[data-transcript]"), /About «Publish the card payment\?»/);
		assert.doesNotMatch(await browser.text("[data-transcript]"), /owner-message|owner-answer/);
	} finally {
		await page.close();
	}
});

it(
	"goes from one to the next by a finger; what comes meanwhile never takes the place",
	{ skip: BROWSER_SKIP },
	async () => {
		const page = await youPage({ viewport: PHONE, beside });
		const { browser } = page;
		try {
			await page.show(PAY, ...DAY);
			await page.visit();
			const all = await marks(browser);
			assert.deepEqual(all.slice(0, 3), ["pay", "logo", "failed"]);
			assert.deepEqual([...all.slice(3)].sort(), ["", "before", "fast", "screens"]);
			const { y, height } = await browser.box("[data-you-pane]");
			// Over the pictures the page scrolls; over the glass it goes along with the finger.
			await browser.swipe(330, 300, 40, 305);
			await inFront(browser, "logo");
			await pause(500);
			await browser.swipe(60, y + height - 20, 340, y + height - 24);
			await inFront(browser, "pay");
			await pause(600);
			// Up, the detail; and Back closes it.
			await browser.swipe(200, y + height - 20, 200, y - 160);
			await browser.wait('document.querySelector("[data-you-detail-of=pay]") !== null');
			await browser.back();
			await browser.wait('document.querySelector("[data-you-detail-of=pay]") === null');
			await pause(400);
			// Down, later: it goes to the end, and can come back.
			await browser.swipe(200, y + 20, 200, y + 190);
			await inFront(browser, "logo");
			assert.equal((await marks(browser)).at(-2), "pay");
			// The click a drag may end in goes nowhere: this one comes after it.
			await pause(120);
			await browser.click("[data-you-undo]");
			await inFront(browser, "pay");
			assert.deepEqual(await marks(browser), all);

			// Another question comes: said small, behind the ones that wait.
			await page.show({
				id: "when",
				kind: "question",
				title: "When do I tell them?",
				actions: ["Morning", "Evening"],
			});
			await browser.wait('document.querySelector("[data-you-notice]")?.innerText.includes("When do I tell them?")');
			assert.equal(await front(browser), "pay");
			assert.deepEqual((await marks(browser)).slice(0, 3), ["pay", "logo", "when"]);
			// It drops in: a press where it was a moment before is a press of nothing.
			await browser.settled("[data-you-notice]");
			await browser.click("[data-you-notice]");
			await inFront(browser, "when");
			await browser.wait('document.querySelector("[data-you-notice]") === null');
			assert.equal((await marks(browser)).length, all.length + 1, "it is among the others, not by itself");

			// Each kind, as it is drawn.
			for (const [at, id] of (await marks(browser)).entries()) {
				await browser.click(`[data-you-mark]:nth-child(${at + 1})`);
				await inFront(browser, id);
				await pause(700);
				await loaded(browser);
				await fits(browser, true);
				await page.shot(`phone-${id || "end"}`);
			}
			// Gone past, what there was to look at doesn't come again; what waits does.
			await browser.reload();
			await browser.wait('document.querySelector("[data-you=ready] [data-you-pane]") !== null');
			assert.deepEqual((await marks(browser)).slice(0, 3), ["pay", "logo", "when"]);
			assert.ok((await marks(browser)).length <= 5, String(await marks(browser)));
		} finally {
			await page.close();
		}
	},
);

it(
	"by the keyboard on a computer; and finds again what it was shown and what was said",
	{ skip: BROWSER_SKIP },
	async () => {
		const page = await youPage({ viewport: DESKTOP, beside });
		const { browser } = page;
		try {
			await page.show(PAY, ...DAY);
			await page.visit();
			await page.shot("desktop-pay");
			await fits(browser, false);
			await press(browser, "ArrowRight");
			await inFront(browser, "logo");
			await pause(400);
			assert.equal(
				await browser.evaluate(`document.querySelector("[data-you-thumb][aria-pressed=true]").dataset.youThumb`),
				"1",
			);
			await browser.click('[data-you-thumb="0"]');
			await says(browser, "Go with Mate");
			await press(browser, "ArrowLeft");
			await inFront(browser, "pay");
			await pause(400);
			await press(browser, "d");
			await inFront(browser, "logo");
			await pause(300);
			// What is written is no shortcut, and stays with its piece.
			await press(browser, "e");
			await browser.wait('document.activeElement === document.querySelector("[data-you-text]")');
			await browser.type("[data-you-text]", "1 d b");
			assert.equal(await count(browser, "[data-you-answer]"), 0);
			await press(browser, "Escape");
			await press(browser, "ArrowRight");
			await inFront(browser, "failed");
			assert.equal(await browser.evaluate(`document.querySelector("[data-you-text]").value`), "");
			await pause(400);
			await press(browser, "ArrowLeft");
			await inFront(browser, "logo");
			await browser.wait('document.querySelector("[data-you-text]").value === "1 d b"');
			// About something else, with the same words.
			await browser.click("[data-you-about=chat]");
			await browser.wait('document.querySelector("[data-you-about=chat]").ariaPressed === "true"');
			assert.equal(await browser.evaluate(`document.querySelector("[data-you-text]").value`), "1 d b");
			await browser.click("[data-you-send]");
			const said = await talkOf(page, (all) => all.length > 0);
			assert.equal(said[0]?.text, "1 d b");
			await pause(300);
			await press(browser, "1");
			await browser.wait(
				'document.querySelector("[data-you-answer=Mate]") !== null || document.querySelector("[data-you-pane]").dataset.youPane !== "logo"',
			);

			await press(browser, "b");
			await browser.wait('document.querySelectorAll("[data-you-line]").length >= 7');
			await browser.type("[data-you-book] input", "fáster");
			await browser.wait('document.querySelectorAll("[data-you-line]").length === 1');
			await page.shot("desktop-find");
			await browser.click("[data-you-tab=talk]");
			await browser.wait('document.querySelector("[data-you-book]").innerText.includes("Nothing with those words")');
			await browser.type("[data-you-book] input", "");
			await browser.click("[data-you-tab=pieces]");
			await browser.click("[data-you-line=fast]");
			await inFront(browser, "fast");
			await press(browser, "?");
			await browser.wait('document.querySelector("[data-you-keys]") !== null');
			await browser.escape();

			// And the chat with its flock is a press away, and this one from there.
			// Not where it was a moment ago: the top moves a little as something is unread there.
			await browser.evaluate('document.querySelector("[data-you-flock]").click()');
			await browser.wait('document.querySelector("[data-coding-session]") !== null');
			assert.equal(await count(browser, "[data-you]"), 0);
			await browser.click("[data-captain-you]");
			await browser.wait('document.querySelector("[data-you=ready]") !== null');
		} finally {
			await page.close();
		}
	},
);
