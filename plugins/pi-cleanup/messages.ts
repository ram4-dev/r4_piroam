import { formatBytes, formatTime, type Messages, type Translator } from "@earendil-works/pi-roam/v1";
import { cleanupPlugin } from "./plugin.ts";
import type { ReasonKey } from "./rules.ts";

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
	placesUnknown: "Couldn't check where projects and other sessions work",
	deleted: "The session was deleted from Pi",
	machine: "The machine didn't answer",
	slow: "The machine took too long",
	cut: "The machine's answer came incomplete",
	unlooked: "Part of it couldn't be checked",
	github: "GitHub couldn't be asked",
	mounted: "Another disk or folder is mounted there",
	programs: "Programs are using it",
	unseen: "Programs that can't be checked are running",
	unreadable: "Git can't read this repo",
	changes: "Unsaved changes or new files",
	hidden: "Git was told to ignore changes in some files",
	ignored: "Ignored files that may be the only copy",
	rebase: "A rebase is half done",
	modules: "It has submodules, which aren't checked",
	stash: "It has stashes",
	commits: "Commits that aren't on GitHub",
	noRemote: "Commits in a repo that isn't on GitHub",
	other: "Commits only in a tag or another ref",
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
	placesUnknown: "No se pudo comprobar dónde trabajan los proyectos y las otras sesiones",
	deleted: "La sesión se borró de Pi",
	machine: "La máquina no respondió",
	slow: "La máquina tardó demasiado",
	cut: "La respuesta de la máquina llegó incompleta",
	unlooked: "Una parte no se pudo comprobar",
	github: "No se pudo consultar a GitHub",
	mounted: "Hay otro disco o carpeta montado ahí",
	programs: "La están usando estos programas",
	unseen: "Hay programas en marcha que no se pueden comprobar",
	unreadable: "Git no puede leer este repo",
	changes: "Cambios sin guardar o archivos nuevos",
	hidden: "Git tiene orden de no mostrar cambios en algunos archivos",
	ignored: "Archivos ignorados que pueden ser la única copia",
	rebase: "Hay un rebase a medias",
	modules: "Tiene submódulos, que no se comprueban",
	stash: "Tiene stashes",
	commits: "Commits que no están en GitHub",
	noRemote: "Commits en un repo que no está en GitHub",
	other: "Commits que solo están en un tag u otra referencia",
	worktrees: "Hay worktrees en otro lado que dependen de ella",
	loose: "Archivos fuera de los repos",
};

export const messages = cleanupPlugin.messages({
	en: {
		title: "Cleanup",
		tickRead: "See",
		loading: "Asking Pi for its sessions…",
		notYours: "Only an owner of this Pi sees this.",
		mode: "Preview only: nothing is deleted.",
		intro: "Folders of sessions that finished over 24 hours ago, and what Pi would do with each.",
		sum: (count: number, kb: number) =>
			count === 0
				? "No folder could go now."
				: `${count === 1 ? "1 folder" : `${count} folders`} could go: ${formatBytes(kb * 1024)}.`,
		again: "Check again",
		looking: (folder: string) => `Checking ${folder}`,
		go: (count: number) => `Would delete (${count})`,
		keep: (count: number) => `Would keep (${count})`,
		wait: (count: number) => `Waiting (${count})`,
		goText: "Nothing in it would be lost.",
		soon: "Not checked yet.",
		due: (at: number) => `Waits until ${when(at)}, in case you go back to it.`,
		archived: (at: number) => `Archived ${when(at)}`,
		merged: (at: number) => `Its PR was merged, idle since ${when(at)}`,
		closed: (at: number) => `Its PR was closed, idle since ${when(at)}`,
		deleted: (_at: number) => "Deleted from Pi",
		notArchived: "Not archived",
		size: (kb: number) => formatBytes(kb * 1024),
		lookedAt: (at: number) => `Checked ${when(at)}`,
		reason: (key: ReasonKey, names: Names) => about(REASONS_EN[key], names),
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
		intro: "Carpetas de sesiones que terminaron hace más de 24 horas, y qué haría Pi con cada una.",
		sum: (count: number, kb: number) =>
			count === 0
				? "Ahora no se podría borrar ninguna."
				: `Se ${count === 1 ? "podría borrar 1 carpeta" : `podrían borrar ${count} carpetas`}: ${formatBytes(kb * 1024)}.`,
		again: "Comprobar de nuevo",
		looking: (folder: string) => `Comprobando ${folder}`,
		go: (count: number) => `Se borrarían (${count})`,
		keep: (count: number) => `Se conservarían (${count})`,
		wait: (count: number) => `En espera (${count})`,
		goText: "No se perdería nada de lo que tiene.",
		soon: "Todavía no se comprobó.",
		due: (at: number) => `Espera hasta el ${when(at)}, por si volvés a usarla.`,
		archived: (at: number) => `Archivada el ${when(at)}`,
		merged: (at: number) => `Su PR se mergeó, quieta desde el ${when(at)}`,
		closed: (at: number) => `Su PR se cerró, quieta desde el ${when(at)}`,
		deleted: (_at: number) => "Borrada de Pi",
		notArchived: "Sin archivar",
		size: (kb: number) => formatBytes(kb * 1024),
		lookedAt: (at: number) => `Comprobada el ${when(at)}`,
		reason: (key: ReasonKey, names: Names) => about(REASONS_ES[key], names),
		empty: (live: number) =>
			`Todavía no hay sesiones terminadas. Se ${live === 1 ? "sigue 1 sesión abierta" : `siguen ${live} sesiones abiertas`}. Las archivadas antes de encender esto no aparecen.`,
		limits: "Desde acá no se ven los programas de otros usuarios de la máquina.",
		showAll: (count: number) => `Ver las ${count}`,
	},
});
export type T = typeof messages extends Messages<infer N, infer M> ? Translator<N, M> : never;
