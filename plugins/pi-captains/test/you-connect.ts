// A copy of Collies with the owner's chat connected: the few lines its own files are still to have, as they are there
// now. Each has to be found, so a file that changed says so here.
import { cp, mkdtemp, readFile, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { basename, join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = fileURLToPath(new URL("../", import.meta.url));
const LEFT_OUT = ["node_modules", "docs", "test"];

type Edit = readonly [file: string, after: string, added: string];
const EDITS: readonly Edit[] = [
	["server.ts", 'import { serveWaiting } from "./waiting.ts";\n', 'import { serveYou } from "./you.ts";\n'],
	["server.ts", "	serveWaiting(host);\n", "	serveYou(host);\n"],
	["worker.ts", 'import { wikiTools } from "./wiki-tools.ts";\n', 'import { serveYouTools } from "./you-tool.ts";\n'],
	["worker.ts", "	captainMakeTool(self);\n", "	serveYouTools(host);\n"],
	[
		"web.tsx",
		'import { CaptainsSource } from "./source.web.ts";\n',
		[
			'import { entryRenderer } from "@earendil-works/pi-roam/v1/web/transcript";',
			'import { OwnerSaid } from "./you-contract.ts";',
			'import { youMessages } from "./you-messages.ts";',
			'import { OwnerSaidView } from "./you-said.tsx";\n',
		].join("\n"),
	],
	["web.tsx", "	self.contribute(CaptainsSource, SOURCE);\n", "	entryRenderer(self, OwnerSaid, OwnerSaidView);\n"],
	["web.tsx", "	self.contribute(Translations, [", "...youMessages.translations, "],
	[
		"captain-view.tsx",
		'import { useLogbook } from "./use-logbook.ts";\n',
		'import { youMessages } from "./you-messages.ts";\nimport { YouOpen, YouScreen } from "./you-screen.tsx";\n',
	],
	[
		"captain-view.tsx",
		"	const [hidden, setHidden] = usePageSlot(Hidden);\n",
		"	const [you, setYou] = usePageSlot(YouOpen, workspace);\n	const { t: say } = useMessages(youMessages);\n",
	],
	[
		"captain-view.tsx",
		"	const { captain } = thing.held.data.book;\n",
		"	if (you) return <YouScreen name={name} onFlock={() => setYou(false)} workspace={workspace} />;\n",
	],
	[
		"captain-view.tsx",
		"				<div className={styles.end}>\n",
		'					<Button data-captain-you="" hierarchy="tertiary" onClick={() => setYou(true)}>\n						{say("you")}\n					</Button>\n',
	],
];

/** The folder of the copy, and what clears it. */
export async function connected(): Promise<{ readonly root: string; readonly clear: () => Promise<void> }> {
	const folder = await mkdtemp(join(tmpdir(), "captains-you-"));
	const root = join(folder, "collies");
	await cp(ROOT, root, { recursive: true, filter: (from) => !LEFT_OUT.includes(basename(from)) });
	await symlink(join(ROOT, "node_modules"), join(root, "node_modules"));
	// A facet contributes to a registry once.
	const web = await readFile(join(root, "web.tsx"), "utf8");
	await writeFile(
		join(root, "web.tsx"),
		web.replace("(Translations, messages.translations)", "(Translations, [...messages.translations])"),
	);
	for (const [file, after, added] of EDITS) {
		const text = await readFile(join(root, file), "utf8");
		if (text.split(after).length !== 2)
			throw new Error(`${file}: where to connect the owner's chat changed: ${after}`);
		await writeFile(
			join(root, file),
			text.replace(after, () => after + added),
		);
	}
	return { root, clear: () => rm(folder, { recursive: true, force: true }) };
}
