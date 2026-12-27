// The section as a person uses it, on a desktop and on a phone. `FEED_SHOTS`: a folder for captures.
import assert from "node:assert/strict";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { it } from "node:test";
import { BACKGROUND_CONTEXT as context } from "@earendil-works/pi-roam/v1";
import { CodingApp } from "@earendil-works/pi-roam/v1/coding";
import { BROWSER_SKIP, DESKTOP, openPage, owner, PHONE, TEST_MODEL_PROVIDER } from "@earendil-works/pi-roam/v1/testing";
import { endpoint, machine } from "./endpoint.ts";
import { blue, inside, KARAOKE, outside, ROOT } from "./world.ts";

const SHOTS = process.env.FEED_SHOTS;
const BESIDE = (process.env.FEED_BESIDE ?? "").split(":").filter((each) => each !== "");
const picture = (name: string, width = 64, height = 40) => ({
	$type: "app.bsky.embed.images#view",
	images: [{ thumb: `https://cdn.bsky.app/img/${name}.jpg`, alt: "A chart", aspectRatio: { width, height } }],
});
for (const [size, scheme] of [
	["desktop", "light"],
	["phone", "dark"],
] as const)
	it(`is used on a ${size}`, { skip: BROWSER_SKIP, timeout: 160_000 }, async () => {
		const out = outside();
		const ai = await machine(out.reply);
		const phone = size === "phone";
		const leo = { handle: "leo.bsky.social" };
		out.state.posts["ana.bsky.social"] = [
			blue("a", "A new model separates voices in real time https://a.com/post #audio", {
				minutes: 3,
				embed: picture("a"),
			}),
			blue("b", "Two charts of the same", { embed: { images: [picture("b").images[0], picture("c").images[0]] } }),
			blue("c", `${"A long story about a decoder. ".repeat(30)}\n\nThe end.`, { minutes: 300 }),
			blue(
				"evil",
				'<img src=x onerror="window.hurt=1"><script>window.hurt=1</script> [x](javascript:window.hurt=1)',
				{ minutes: 40 },
			),
			...Array.from({ length: 12 }, (_, n) => blue(`m${n}`, `Something else, ${n}`, { minutes: 400 + n })),
		];
		out.state.posts["leo.bsky.social"] = [blue("d", "Leo tries WebRTC", { ...leo, minutes: 8 })];
		const page = await openPage(
			{
				plugins: [ROOT, TEST_MODEL_PROVIDER, ...BESIDE],
				...{ as: owner, viewport: phone ? PHONE : DESKTOP, colorScheme: scheme },
			},
			context,
		);
		const { browser, server } = page;
		const q = (selector: string) => `document.querySelector(${JSON.stringify(selector)})`;
		const has = (selector: string) => browser.wait(`${q(selector)} !== null`);
		const press = async (selector: string) => {
			await has(selector);
			await browser.evaluate(`${q(selector)}.scrollIntoView({ block: "nearest" })`);
			await browser.click(selector);
		};
		const key = async (name: string, code: number) => {
			const about = { key: name, code: name, windowsVirtualKeyCode: code };
			await browser.call("Input.dispatchKeyEvent", {
				type: "keyDown",
				...about,
				...(code === 13 ? { text: "\r" } : {}),
			});
			await browser.call("Input.dispatchKeyEvent", { type: "keyUp", ...about });
		};
		/** In a window that has come to rest: a press on one that still moves lands beside. */
		const still = async (selector: string) => {
			await has(`[data-feed-modal] ${selector}`);
			await browser.wait(`${q("[data-feed-modal]")}.getAnimations().every((each) => each.playState === "finished")`);
		};
		const shot = async (name: string) => {
			if (SHOTS === undefined) return;
			await new Promise((resolve) => setTimeout(resolve, 500));
			mkdirSync(SHOTS, { recursive: true });
			const { data } = (await browser.call("Page.captureScreenshot", { format: "webp", quality: 70 })) as {
				data: string;
			};
			writeFileSync(join(SHOTS, `${size}-${name}.webp`), Buffer.from(data, "base64"));
		};
		const narrow = async (where: string) =>
			assert.equal(
				await browser.evaluate(
					`(() => { const box = ${q("[data-feed-board]")}.getBoundingClientRect(); return [...document.querySelectorAll("[data-feed-sheet], [data-feed-page]")].filter((each) => each.scrollWidth > each.clientWidth + 1).length + (box.right > innerWidth + 1 ? 1 : 0); })()`,
				),
				0,
				`nothing wider than its place: ${where}`,
			);
		try {
			const w = await inside(server);
			await page.open(`/at/w/${w.pi}?app=${CodingApp}`);
			await has("[data-feed-open]");
			await browser.evaluate(`${q("[data-feed-open]")}.click()`);
			await has("[data-feed-start]");
			assert.equal(await browser.evaluate(`${q("[data-feed-board]")}.dataset.feedBoard`), phone ? "phone" : "wide");
			await shot("0-start");

			// Its settings, by hand.
			await press("[data-feed-start]");
			await has("[data-feed-settings]");
			const write = async (selector: string, text: string) => {
				await press(selector);
				await browser.call("Input.insertText", { text });
			};
			await write("[data-feed-project] input", "Karaoke");
			await write("[data-feed-project] textarea", "Separates voices from songs, in the browser");
			await write("[data-feed-sources]", "@ana.bsky.social\n@leo.bsky.social\nhttps://x.com/nobody");
			await press("[data-feed-check]");
			await browser.wait(`document.querySelectorAll("[data-feed-settings] li").length === 3`);
			assert.equal(
				await browser.evaluate(`document.querySelectorAll("[data-feed-settings] li[data-good]").length`),
				2,
			);
			await narrow("the settings");
			await shot("1-settings");
			await press("[data-feed-keep]");
			await browser.wait(`document.querySelectorAll("[data-feed-post]").length >= 8`);
			// Without a model they come as written, and the line above says what is missing.
			await w.set({ ...KARAOKE, sources: ["@ana.bsky.social", "@leo.bsky.social"], model: await w.model() });

			// What a stranger writes is only words.
			assert.equal(await browser.evaluate("window.hurt === undefined"), true);
			assert.equal(
				await browser.evaluate(
					`document.querySelectorAll("[data-feed-post] script, [data-feed-post] [onerror]").length`,
				),
				0,
			);
			assert.equal(
				await browser.evaluate(
					`[...document.querySelectorAll("[data-feed-board] a")].every((each) => /^(https:|http:.127)/.test(each.href) || each.href.startsWith(location.origin))`,
				),
				true,
			);
			// Its pictures come from Pi and are there.
			await browser.wait(
				`(() => { const img = ${q("[data-feed-picture] img")}; return img !== null && img.complete && img.naturalWidth > 1 && img.src.startsWith(location.origin); })()`,
			);
			await narrow("the timeline");
			await shot("2-timeline");

			// Marks.
			const first = (await browser.evaluate(`${q("[data-feed-post]")}.dataset.feedPost`)) as string;
			const of = (selector: string) => `[data-feed-post="${first}"] ${selector}`;
			await press(of("[data-feed-act=like]"));
			await browser.wait(`${q(of("[data-feed-act=like]"))}.getAttribute("aria-pressed") === "true"`);
			await press(of("[data-feed-act=save]"));
			await browser.wait(`${q(of("[data-feed-act=save]"))}.getAttribute("aria-pressed") === "true"`);
			assert.equal((await w.read((own, ctx) => own.order({ tab: "saved", name: "" }, ctx))).length, 1);
			await press(of("[data-feed-more]"));
			await still("[data-feed-item=hide]");
			await shot("3-menu");
			await press("[data-feed-item=hide]");
			await has("[data-feed-gone] button");
			await browser.evaluate(`${q("[data-feed-gone] button")}.click()`);
			await has(of("[data-feed-act=like]"));

			// A post, and back to where it was.
			await browser.evaluate(`${q("[data-feed-sheet]")}.scrollTo(0, 500)`);
			await browser.wait(`${q("[data-feed-sheet]")}.scrollTop > 300`);
			const top = await browser.evaluate(`${q("[data-feed-sheet]")}.scrollTop`);
			await browser.evaluate(`(document.querySelectorAll("[data-feed-act=reply]")[2]).click()`);
			await has("[data-feed-detail]");
			assert.match((await browser.evaluate("location.pathname")) as string, /\/post\//);
			await narrow("a post");
			await shot("4-post");
			await press("[data-feed-back]");
			await browser.wait(`${q("[data-feed-detail]")} === null`);
			assert.equal(await browser.evaluate(`${q("[data-feed-sheet]")}.scrollTop`), top);

			// A picture, whole, and out with Escape.
			await browser.evaluate(`${q("[data-feed-picture]")}.click()`);
			await has("[data-feed-modal] [data-feed-close]");
			await shot("5-picture");
			await key("Escape", 27);
			await browser.wait(`${q("[data-feed-modal]")} === null`);

			// Sent to an agent.
			await browser.evaluate(`${q("[data-feed-act=send]")}.click()`);
			await still("[data-feed-send]");
			await shot("6-send");
			await press("[data-feed-send]");
			await has("[data-feed-session]");
			await key("Escape", 27);
			await browser.wait(`${q("[data-feed-modal]")} === null`);

			// New ones wait to be asked for.
			out.state.posts["leo.bsky.social"]!.unshift(blue("new", "Leo has news", { ...leo, minutes: 1 }));
			const now = await w.mine(() => true, "now");
			await w.read((own, ctx) => own.refresh({}, ctx));
			await w.looked(now.last);
			await browser.evaluate(`${q("[data-feed-sheet]")}.scrollTo(0, 0)`);
			await has("[data-feed-newer]");
			await press("[data-feed-newer]");
			await browser.wait(
				`[...document.querySelectorAll("[data-feed-post]")].some((each) => each.innerText.includes("Leo has news"))`,
			);
			await browser.evaluate(`[...document.querySelectorAll("[data-feed-original]")][0].click()`);

			// The other tabs, the search and the lists.
			const chosen = `document.querySelector("[data-feed-tab][aria-selected=true]").dataset.feedTab === document.activeElement.dataset.feedTab`;
			await browser.evaluate(`${q("[data-feed-tab]")}.focus()`);
			await key("ArrowLeft", 37);
			await browser.wait(`document.activeElement.dataset.feedTab === "Karaoke" && ${chosen}`);
			await key("Home", 36);
			await browser.wait(`document.activeElement === ${q("[data-feed-tab]")} && ${chosen}`);
			await browser.evaluate(`${q('[data-feed-tab="Karaoke"]')}.click()`);
			await browser.wait(`${q('[data-feed-tab="Karaoke"]')}.getAttribute("aria-selected") === "true"`);
			await browser.wait(`${q('[data-feed-sheet="Karaoke"] [data-feed-post]')} !== null`);
			await press("[data-feed-go=search]");
			await write("[data-feed-page] [data-feed-search]", "webrtc");
			await key("Enter", 13);
			await browser.wait(`document.querySelectorAll("[data-feed-page] [data-feed-post]").length === 1`);
			await shot("7-search");
			await press("[data-feed-go=sent]");
			await browser.wait(`document.querySelectorAll("[data-feed-page] [data-feed-post]").length === 1`);
			// Where a compatible endpoint is asked is in no list the person sees.
			const was = (await w.read((own, ctx) => own.settings({}, ctx))).settings.model;
			const { last } = await w.mine(() => true, "now");
			await w.set({ model: await endpoint(server, w.pi, w.owner, ai.host) });
			out.state.posts["leo.bsky.social"]!.unshift(blue("own", "Leo again", { ...leo, minutes: 1 }));
			await w.read((own, ctx) => own.refresh({}, ctx));
			assert.equal((await w.looked(last)).trouble, null);
			assert.ok(ai.got.length > 0);
			if (!phone) {
				await has("[data-coding-rail] [data-feed-engine]");
				const bar = (await browser.evaluate(`${q("[data-coding-rail]")}.innerText`)) as string;
				assert.doesNotMatch(bar, /Feed: model/);
			}
			await w.set({ model: was });

			// What an agent changed, taken back by hand, and its door shut.
			await w.agentSets({ each: 7, times: ["10:15"] }, "Principal");
			await browser.evaluate(phone ? `${q("[data-feed-menu]")}.click()` : `${q("[data-feed-go=settings]")}.click()`);
			if (phone) await press("[data-feed-modal] [data-feed-item=settings]");
			await has("[data-feed-changed]");
			assert.match(
				(await browser.evaluate(`${q("[data-feed-changed]")}.innerText`)) as string,
				/Principal[\s\S]*times, posts each time/,
			);
			assert.equal(await browser.evaluate(`${q("[data-feed-set=each]")}.value`), "7");
			await narrow("the settings an agent changed");
			await shot("8-agents");
			await press("[data-feed-undo]");
			await browser.wait(`${q("[data-feed-changed]")} === null && ${q("[data-feed-set=each]")}.value === "15"`);
			await press("[data-feed-let]");
			await browser.wait(`!${q("[data-feed-let]")}.checked && !${q("[data-feed-let]")}.disabled`);
			await assert.rejects(w.agentSets({ each: 9 }, "Principal"));
			await press("[data-feed-go=home]");
			assert.deepEqual(browser.errors, []);
			assert.deepEqual(out.state.wrong, []);
		} finally {
			await page.close(context);
			await ai.close();
			out.close();
		}
	});
