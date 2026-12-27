// The skills in a collie's setup in a real browser: all on, one off, all off, on a desktop and a phone.
// Run: npm run test:browser (needs a Chromium).
import assert from "node:assert/strict";
import { join } from "node:path";
import { it } from "node:test";
import { BACKGROUND_CONTEXT as context } from "@earendil-works/pi-roam/v1";
import { BROWSER_SKIP, DESKTOP, PHONE, SHOTS } from "@earendil-works/pi-roam/v1/testing";
import { SKILLS } from "../skills-contract.ts";
import { captainPage } from "./issue-page.ts";

const row = (name: string) => `[data-captain-skills] [data-captain-skill="${name}"]`;
/** Which switches are on, by the name of their row. */
const ON = `[...document.querySelectorAll("[data-captain-skill][data-on=true]")].map((row) => row.dataset.captainSkill)`;

for (const [name, viewport] of [
	["desktop", DESKTOP],
	["phone", PHONE],
] as const)
	it(`switches a collie's skills, on a ${name}`, { skip: BROWSER_SKIP }, async () => {
		const page = await captainPage(viewport, ["ok"]);
		const { browser } = page;
		const onAre = (names: readonly string[]) =>
			browser.wait(`JSON.stringify(${ON}) === ${JSON.stringify(JSON.stringify(names))}`);
		try {
			await page.show();
			if (name === "phone") {
				await browser.wait(`document.querySelector("[data-captain-panel=plan]") !== null`);
				await browser.click("[data-captain-panel=plan]");
			}
			await browser.wait(`document.querySelector("[data-captain-tab=setup]") !== null`);
			await browser.click("[data-captain-tab=setup]");
			await browser.wait(`document.querySelector(${JSON.stringify(row("all"))}) !== null`);
			await onAre(["all", ...SKILLS]);
			// The setup's other rows come above it as they are read, and it starts out of sight.
			await browser.wait(`document.querySelector("[data-captain-lift]") !== null`);
			await browser.evaluate(`document.querySelector("[data-captain-skills]").scrollIntoView()`);
			await browser.settled("[data-captain-skills]");
			await browser.screenshot(join(SHOTS, `skills-${name}.png`));
			await browser.click(row("deploy"));
			await onAre(["all", ...SKILLS.filter((each) => each !== "deploy")]);
			await browser.click(row("all"));
			await onAre([]);
			await browser.click(row("all"));
			await onAre(["all", ...SKILLS]);
			// Nothing of it is wider than the screen.
			assert.equal(
				await browser.evaluate(
					`(() => { const list = document.querySelector("[data-captain-skills]"); return list.scrollWidth <= list.clientWidth; })()`,
				),
				true,
			);
		} finally {
			await page.close(context);
		}
	});
