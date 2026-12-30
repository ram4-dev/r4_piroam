import { formatBytes, formatTime, type Messages, type Translator } from "@earendil-works/pi-roam/v1";
import { cleanupPlugin } from "./plugin.ts";
import type { ReasonKey } from "./rules.ts";
import type { Source } from "./sources.ts";

const when = (at: number) =>
	formatTime(at, { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
type Names = readonly string[];
const list = (names: Names) => names.join(", ");
/** `Title: a, b`, or the title alone. */
const about = (title: string, names: Names) => (names.length === 0 ? `${title}.` : `${title}: ${list(names)}.`);

const REASONS_EN: Record<ReasonKey, string> = {
	noPath: "Its path isn't known",
	root: "It is the root of the machine",
	home: "It is the home folder, or holds it",
	project: "It is a project's folder, or holds one",
	otherSession: "Another session works there",
	notMade: "Pi didn't make this folder for this session alone",
	moved: "The path leads somewhere else",
	placesUnknown: "Couldn't check where the home folder is",
	deleted: "The session was deleted from Pi",
	machine: "The machine didn't answer",
	system: "Machines with Windows can't be checked",
	failed: "The check didn't finish on that machine",
	slow: "The machine took too long",
	cut: "The machine's answer came incomplete",
	unlooked: "Part of it couldn't be checked",
	github: "GitHub didn't answer",
	ghMissing: "GitHub can't be asked: gh isn't installed on the machine Pi runs on",
	ghAccount: "GitHub can't be asked: gh isn't signed in on the machine Pi runs on",
	ghRepo: "gh's account can't see this repo",
	mounted: "Another disk or folder is mounted there",
	programs: "Programs are using it",
	unseen: "Programs that can't be checked are running",
	unreadable: "This repo couldn't be read with git",
	filters: "Git would run filters of this repo, so its changes weren't checked",
	changes: "Unsaved changes or new files",
	hidden: "Git was told to ignore changes in some files",
	ignored: "Ignored files that may be the only copy",
	rebase: "A rebase is half done",
	modules: "It has submodules, which aren't checked",
	stash: "It has stashes",
	strange: "Git keeps something there that can't be checked",
	hooks: "It has git hooks of its own",
	lfs: "It has Git LFS files, which may not be uploaded",
	commits: "Commits that weren't found in a branch on GitHub",
	many: "It has too many branches to check them all",
	noRemote: "Commits in a repo with no remote on GitHub",
	other: "Commits only in a tag",
	worktrees: "Worktrees elsewhere depend on it",
	loose: "Files outside any repo",
};
const REASONS_ES: Record<ReasonKey, string> = {
	noPath: "No se sabe cuál es su ruta",
	root: "Es la raíz de la máquina",
	home: "Es la carpeta personal, o la contiene",
	project: "Es la carpeta de un proyecto, o contiene una",
	otherSession: "Ahí trabaja otra sesión",
	notMade: "Pi no creó esta carpeta solo para esta sesión",
	moved: "La ruta lleva a otro lugar",
	placesUnknown: "No se pudo comprobar dónde está la carpeta personal",
	deleted: "La sesión se borró de Pi",
	machine: "La máquina no respondió",
	system: "En las máquinas con Windows no se puede comprobar",
	failed: "La comprobación falló en esa máquina",
	slow: "La máquina tardó demasiado",
	cut: "La respuesta de la máquina llegó incompleta",
	unlooked: "Una parte no se pudo comprobar",
	github: "GitHub no respondió",
	ghMissing: "No se puede consultar a GitHub: falta gh en la máquina donde corre Pi",
	ghAccount: "No se puede consultar a GitHub: gh no tiene una cuenta en la máquina donde corre Pi",
	ghRepo: "La cuenta de gh no ve este repo",
	mounted: "Hay otro disco o carpeta montado ahí",
	programs: "La están usando estos programas",
	unseen: "Hay programas en marcha que no se pueden comprobar",
	unreadable: "No se pudo leer este repo con git",
	filters: "Git ejecutaría filtros de este repo, así que no se miraron sus cambios",
	changes: "Cambios sin guardar o archivos nuevos",
	hidden: "Git tiene orden de no mostrar cambios en algunos archivos",
	ignored: "Archivos ignorados que pueden ser la única copia",
	rebase: "Hay un rebase a medias",
	modules: "Tiene submódulos, que no se comprueban",
	stash: "Tiene stashes",
	strange: "Git guarda ahí algo que no se sabe comprobar",
	hooks: "Tiene hooks de git propios",
	lfs: "Tiene archivos de Git LFS, que pueden no estar subidos",
	commits: "Commits que no se encontraron en una rama de GitHub",
	many: "Tiene demasiadas ramas para comprobarlas todas",
	noRemote: "Commits en un repo sin un remoto en GitHub",
	other: "Commits que solo están en un tag",
	worktrees: "Hay worktrees en otro lado que dependen de ella",
	loose: "Archivos fuera de los repos",
};

/** The parts of a look that can fail by themselves, as the script names them. */
const PARTS_EN: Record<string, string> = {
	...{
		programs: "programs in use",
		mounts: "what is mounted",
		size: "its size",
		repos: "repos",
		loose: "loose files",
	},
};
const PARTS_ES: Record<string, string> = {
	...{ programs: "programas en uso", mounts: "qué hay montado", size: "cuánto ocupa", repos: "repos" },
	loose: "archivos sueltos",
};
const inWords = (key: ReasonKey, names: Names, parts: Record<string, string>) =>
	key === "unlooked" ? names.map((name) => parts[name] ?? name) : names;

const SOURCES_EN: Record<Source | "checks", string> = {
	...{ sessions: "Pi's sessions", places: "where each session works", projects: "projects' folders" },
	...{ archive: "the archive", machines: "the machines", notes: "this plugin's notes", checks: "the folders" },
};
const SOURCES_ES: Record<Source | "checks", string> = {
	...{
		sessions: "las sesiones de Pi",
		places: "dónde trabaja cada sesión",
		projects: "las carpetas de los proyectos",
	},
	...{ archive: "el archivo de sesiones", machines: "las máquinas", notes: "lo que anotó este plugin" },
	checks: "las carpetas",
};

export const messages = cleanupPlugin.messages({
	en: {
		title: "Cleanup",
		tickRead: "See",
		loading: "Asking Pi for its sessions…",
		notYours: "Only an owner of this Pi sees this.",
		mode: "Preview only: nothing is deleted.",
		intro: "Folders of finished sessions, and what Pi would do with each. It waits 24 hours, in case you go back to one.",
		sum: (count: number, kb: number) =>
			count === 0
				? "Nothing would be deleted now."
				: `${count === 1 ? "1 folder" : `${count} folders`} would be deleted: ${formatBytes(kb * 1024)}.`,
		failing: (what: readonly (Source | "checks")[]) =>
			`Couldn't read ${list(what.map((each) => SOURCES_EN[each]))}. Until it can, no folder is said to be deleted. It tries again by itself.`,
		unchecked: (names: Names) =>
			`Couldn't check ${names.length === 1 ? "this machine" : "these machines"}: ${list(names)}. None of ${names.length === 1 ? "its" : "their"} folders is said to be deleted meanwhile; the others stand. It tries again by itself.`,
		stuck: "Couldn't go on checking folders. It tries again by itself.",
		again: "Check again",
		looking: (folder: string) => `Checking ${folder}`,
		go: (count: number) => `Would delete (${count})`,
		keep: (count: number) => `Would keep (${count})`,
		wait: (count: number) => `Waiting (${count})`,
		goText: (at: number) => `Checked ${when(at)}: nothing that would be lost was found.`,
		soon: "It still has to be checked.",
		due: (at: number) => `Waits until ${when(at)}, in case you go back to it.`,
		archived: (at: number) => `Archived ${when(at)}`,
		merged: (at: number) => `All its PRs merged, unchanged since ${when(at)}`,
		closed: (at: number) => `All its PRs closed, unchanged since ${when(at)}`,
		deleted: (_at: number) => "Deleted from Pi",
		notArchived: "Not archived",
		size: (kb: number) => formatBytes(kb * 1024),
		lookedAt: (at: number) => `Checked ${when(at)}`,
		reason: (key: ReasonKey, names: Names) => about(REASONS_EN[key], inWords(key, names, PARTS_EN)),
		empty: (live: number) =>
			`No finished sessions yet. ${live === 1 ? "1 open session is" : `${live} open sessions are`} being tracked. Those archived before this was turned on don't show.`,
		limits: "Programs of other users of the machine can't be seen from here.",
		showAll: (count: number) => `Show all ${count}`,
	},
	es: {
		title: "Limpieza",
		tickRead: "Ver",
		loading: "Pidiéndole a Pi sus sesiones…",
		notYours: "Esto lo ve solo un dueño de este Pi.",
		mode: "Modo muestra: no se borra nada.",
		intro: "Carpetas de sesiones terminadas, y qué haría Pi con cada una. Espera 24 horas, por si volvés a usar alguna.",
		sum: (count: number, kb: number) =>
			count === 0
				? "Ahora no se borraría ninguna."
				: `Se ${count === 1 ? "borraría 1 carpeta" : `borrarían ${count} carpetas`}: ${formatBytes(kb * 1024)}.`,
		failing: (what: readonly (Source | "checks")[]) =>
			`No se pudo leer: ${list(what.map((each) => SOURCES_ES[each]))}. Mientras tanto, no se dice que ninguna carpeta se borraría. Se reintenta sola.`,
		unchecked: (names: Names) =>
			`No se ${names.length === 1 ? "pudo comprobar esta máquina" : "pudieron comprobar estas máquinas"}: ${list(names)}. Mientras tanto, no se dice que ninguna de sus carpetas se borraría; las demás siguen igual. Se reintenta sola.`,
		stuck: "No se pudo seguir comprobando carpetas. Se reintenta sola.",
		again: "Comprobar de nuevo",
		looking: (folder: string) => `Comprobando ${folder}`,
		go: (count: number) => `Se borrarían (${count})`,
		keep: (count: number) => `Se conservarían (${count})`,
		wait: (count: number) => `En espera (${count})`,
		goText: (at: number) => `Comprobada el ${when(at)}: no se encontró nada que se perdería.`,
		soon: "Falta comprobarla.",
		due: (at: number) => `Espera hasta el ${when(at)}, por si volvés a usarla.`,
		archived: (at: number) => `Archivada el ${when(at)}`,
		merged: (at: number) => `Todas sus PRs mergeadas, sin cambios desde el ${when(at)}`,
		closed: (at: number) => `Todas sus PRs cerradas, sin cambios desde el ${when(at)}`,
		deleted: (_at: number) => "Borrada de Pi",
		notArchived: "Sin archivar",
		size: (kb: number) => formatBytes(kb * 1024),
		lookedAt: (at: number) => `Comprobada el ${when(at)}`,
		reason: (key: ReasonKey, names: Names) => about(REASONS_ES[key], inWords(key, names, PARTS_ES)),
		empty: (live: number) =>
			`Todavía no hay sesiones terminadas. Se ${live === 1 ? "sigue 1 sesión abierta" : `siguen ${live} sesiones abiertas`}. Las archivadas antes de encender esto no aparecen.`,
		limits: "Desde acá no se ven los programas de otros usuarios de la máquina.",
		showAll: (count: number) => `Ver las ${count}`,
	},
});
export type T = typeof messages extends Messages<infer N, infer M> ? Translator<N, M> : never;
