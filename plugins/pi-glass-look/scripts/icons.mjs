// Writes icons.module.css: Pi's icons as Lucide draws them, one set and one weight of line for all of Pi and its plugins.
// Pi draws its icons as an `<svg>` of one path, without a name: each is known by that path, read here from the installed
// icons. The drawings are the ones Collies already carries. Run after updating Pi: node scripts/icons.mjs
import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { LUCIDE } from "../../pi-captains/lucide/icons.ts";

/** Lucide's grid is 24: at the 20 px Pi draws an icon, this is a line of 1.5 px, the weight of the text beside it. */
const LINE = 1.8;

/** Pi's name of an icon, and Lucide's. */
const DRAWINGS = {
	add: "plus",
	apps: "layout-grid",
	archive: "archive",
	"arrow-back": "arrow-left",
	"arrow-downward": "arrow-down",
	"arrow-upward": "arrow-up",
	"auto-awesome": "sparkles",
	bolt: "zap",
	build: "wrench",
	"broken-image": "image-off",
	"calendar-month": "calendar-days",
	"call-split": "git-pull-request",
	"chat-bubble": "message-square",
	check: "check",
	"chevron-left": "chevron-left",
	"chevron-right": "chevron-right",
	close: "x",
	"close-small": "x",
	cloud: "cloud",
	"cloud-off": "cloud-off",
	"cloud-sync": "cloud-cog",
	code: "code-xml",
	compress: "arrows-to-axis-horizontal",
	computer: "laptop",
	"content-copy": "copy",
	"data-object": "braces",
	delete: "trash",
	description: "file-text",
	"dock-to-left": "panel-right",
	"dock-to-right": "panel-left",
	download: "download",
	draft: "file",
	draw: "palette",
	edit: "pencil",
	"edit-square": "square-pen",
	error: "circle-exclamation-point",
	"expand-less": "chevron-up",
	"expand-more": "chevron-down",
	"filter-list": "list-filter",
	"fit-screen": "scan",
	folder: "folder",
	"folder-open": "folder-open",
	forum: "messages-square",
	group: "users",
	history: "rotate-ccw-clock",
	home: "house",
	"how-to-vote": "vote",
	image: "image",
	inbox: "inbox",
	info: "info",
	"ink-eraser": "eraser",
	keep: "pin",
	"keep-off": "pin-off",
	key: "key-round",
	keyboard: "keyboard",
	"keyboard-arrow-down": "chevron-down",
	"keyboard-arrow-left": "chevron-left",
	"keyboard-arrow-right": "chevron-right",
	"keyboard-arrow-up": "chevron-up",
	"keyboard-command-key": "command",
	lan: "network",
	layers: "layers",
	link: "link",
	lock: "lock",
	logout: "log-out",
	memory: "cpu",
	menu: "menu",
	"menu-book": "book-open",
	monitoring: "chart-no-axes-column",
	"more-horiz": "ellipsis",
	"move-up": "corner-left-up",
	neurology: "brain",
	"open-in-full": "maximize-2",
	"open-in-new": "external-link",
	person: "user",
	"person-add": "user-plus",
	"person-remove": "user-minus",
	"plug-connect": "plug",
	policy: "shield-check",
	public: "globe",
	"published-with-changes": "refresh-cw",
	redo: "redo-2",
	undo: "undo-2",
	refresh: "rotate-cw",
	"restart-alt": "rotate-ccw",
	reply: "reply",
	search: "search",
	settings: "settings",
	"settings-ethernet": "code-xml",
	shapes: "blocks",
	"smart-toy": "bot",
	star: "star",
	steps: "list-checks",
	stop: "stop",
	"stop-circle": "circle-stop",
	"subdirectory-arrow-right": "corner-down-right",
	"task-alt": "circle-check",
	terminal: "square-terminal",
	title: "type",
	unarchive: "archive-arrow-up",
	"upload-file": "file-up",
	"view-agenda": "rows-2",
	"view-column-2": "columns-2",
	visibility: "eye",
	"visibility-off": "eye-off",
	warning: "triangle-exclamation-point",
	"zoom-in": "zoom-in",
	"zoom-out": "zoom-out",
	mail: "mail",
	"drive-file-move": "folder-input",
	label: "tag",
	"mark-email-unread": "mail-open",
	report: "octagon-exclamation-point",
	send: "send",
	schedule: "clock",
	"attach-file": "paperclip",
	"attach-file-add": "paperclip",
};

/** Icons drawn in Pi's and the plugins' own code, not from the library: how each is known, and its drawing. */
const OWN = [
	// The things switch of the rail: one layer, two, three (coding/rail-things-icons.tsx).
	['svg:has(> path[d^="M480 -216L144 -480"])', "layer"],
	['svg:has(> path[d^="M480 -312L144 -576"])', "layers-2"],
	['svg:has(> path[d^="M480 -394L180 -630"])', "layers"],
	// The Share chip's person with a plus (coding/share-glyph.tsx).
	['svg[viewBox="63 -876 834 897"]', "user-plus"],
	// The captain without an icon of its own: a ship's wheel (pi-captains/icon.tsx).
	['svg[data-captain-icon]:has(> circle[r="6.5"])', "ship-wheel"],
	// The plugins beside this one.
	["svg[data-lobby-icon]", "fence"],
	['svg:has(> path[d^="M528-192v-576h240"])', "columns-2"],
	['svg:has(> path[d^="M336-216v-528l408 264-408 264Z"])', "play"],
	["svg[data-battle-icon]", "swords"],
	['svg:has(> path[d^="M6 7h2.500v2.500H6z"])', "newspaper"],
	['svg:has(> path[d^="M480-384q-50 0-85-35t-35-85v-240"])', "mic"],
	['svg:has(> path[d^="M22 8l-10-6L2 8v12h20V8z"])', "mail-check"],
	['svg:has(> path[d^="M10 18h4v-2h-4v2z"])', "list-filter"],
	['svg:has(> path[d^="M480-120q-33 0-56.5-23.5T400-200q0-33 23"])', "exclamation-mark"],
	['svg:has(> path[d^="M16.5 12c0-1.77-1.02-3.29"])', "volume-x"],
];

/** What only a filled shape says. */
const FILLED = new Set(["ellipsis", "stop"]);

const lucide = new Map(JSON.parse(LUCIDE).map(([name, , nodes]) => [name, nodes]));
// Two that Lucide lacks, on its grid: one layer of its `layers`, and a Stop that fits in a round button.
lucide.set("layer", [["path", { d: "M12 5.5 2.6 10.8a1 1 0 0 0 0 1.8L12 18l9.4-5.4a1 1 0 0 0 0-1.8Z" }]]);
lucide.set("stop", [["rect", { x: "7", y: "7", width: "10", height: "10", rx: "1.5" }]]);
const drawing = (name) => {
	const nodes = lucide.get(name);
	if (nodes === undefined) throw new Error(`no icon ${name} in Lucide`);
	const marks = nodes
		.map(([tag, given]) => {
			const { key: _, ...own } = given;
			return `<${tag}${Object.entries(own)
				.map(([each, value]) => ` ${each}="${value}"`)
				.join("")}/>`;
		})
		.join("");
	return FILLED.has(name) ? `<g fill="#000">${marks}</g>` : marks;
};

const FOLDERS = new URL("../node_modules/@earendil-works/elanor-icons-react/dist/", import.meta.url);
const pathOf = (name) => /", "([^"]+)"\)/.exec(readFileSync(new URL(`${name}.js`, FOLDERS), "utf8"))?.[1];
const all = readdirSync(FOLDERS)
	.filter((file) => file.endsWith(".js") && file !== "index.js" && file !== "create-icon.js")
	.map((file) => [file.slice(0, -3), pathOf(file.slice(0, -3))]);
/** The shortest start of an icon's path no icon of another drawing shares. */
const startOf = (path) => {
	for (let length = 12; length < path.length; length++) {
		const start = path.slice(0, length);
		if (!all.some(([, other]) => other !== path && other?.startsWith(start))) return start;
	}
	return path;
};
const write = (name, text) => writeFileSync(new URL(`../${name}`, import.meta.url), text);

const names = Object.keys(DRAWINGS);
const icons = [
	...names.map((name) => {
		const path = pathOf(name);
		if (path === undefined) throw new Error(`no icon ${name} in Pi`);
		return { selector: `svg:has(> path[d^="${startOf(path)}"])`, drawn: DRAWINGS[name] };
	}),
	...OWN.map(([selector, drawn]) => ({ selector, drawn })),
];
// One sheet, a row of drawings: one request, and Pi refuses a stylesheet with `data:` addresses.
write(
	"assets/icons.svg",
	`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${icons.length * 24} 24" preserveAspectRatio="none" fill="none" stroke="#000" stroke-width="${LINE}" stroke-linecap="round" stroke-linejoin="round">
${icons.map(({ drawn }, at) => `<g transform="translate(${at * 24})">${drawing(drawn)}</g>`).join("\n")}
</svg>
`,
);
const every = icons.map(({ selector }) => selector).join(", ");
write(
	"icons.module.css",
	`/*
 * Written by scripts/icons.mjs: Pi's icons, drawn by Lucide (ISC, assets/LICENSE-Lucide). The sheet is a mask, so each keeps its place's color.
 * Each one's place in it outweighs the rule they share, which has the weight of its heaviest selector.
 */
@media not (forced-colors: active) {
	:is(${every}) {
		background: currentColor;
		mask: url("./assets/icons.svg") 0 0 / ${icons.length * 100}% 100% no-repeat;
	}

	:is(${every}) > * {
		display: none;
	}

${icons.map(({ selector }, at) => `	:root:root ${selector} {\n		mask-position: ${+((at / (icons.length - 1)) * 100).toFixed(5)}% 0;\n	}`).join("\n\n")}
}
`,
);
console.log(`${icons.length} icons`);
