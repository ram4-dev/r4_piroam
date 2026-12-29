import { jaulaPlugin } from "./plugin.ts";

export const messages = jaulaPlugin.messages({
	en: {
		title: "Cage",
		cageTitle: "Cage",
		tickRead: "See the cages",
		tickEdit: "Turn cages on and off",
		tickSee: "See the session's cage",
		tickOpen: "Open things to it, or let the session out",
		tickReach: "Work in it",
		askTitle: "Open something to a session",
		note: "On a machine that is on, each session writes only in its own folder. It reads the rest, but not keys or other sessions. A mistake can't reach your home folder. It is no defence against someone who attacks on purpose.",
		machines: "Machines",
		noMachines: "No machines here.",
		onNote: (a: string) =>
			`Sessions shut in: ${a}`,
		offNote: "Its sessions work with all of your account's rights",
		accounts: (a: string) =>
			`What sessions may use on ${a}`,
		github: "GitHub",
		githubNote: "gh, and git over https. Sessions can read the sign-in.",
		agents: "Claude Code, Codex and OpenCode",
		agentsNote: "Their sign-ins, which sessions can read and renew.",
		accountsWhen: "This counts for cages made from now on.",
		turnOn: "Turn on",
		confirmOn: (a: string) =>
			`Shut in the sessions of ${a}?`,
		confirmOnNote: "Sessions at work move in now, the others with their next message. A command that is running finishes outside. From then on they have no other machine, and sudo, Docker and ssh keys don't work for them.",
		confirmOff: (a: string) =>
			`Let out the sessions of ${a}?`,
		confirmOffNote: "They go on in the same folders, with all of your account's rights. What they left running in their cages ends.",
		turnOff: "Turn off",
		cancel: "Cancel",
		opened: "Opened by people",
		openedNone: "Nothing: sessions have only their own folders.",
		everySession: (a: string) =>
			`every session of ${a}`,
		oneSession: (a: string) =>
			`only ${a}`,
		until: (a: string) =>
			`until ${a}`,
		always: "until you take it back",
		takeBack: "Take back",
		loose: "Let out by a person",
		looseNote: (a: string) =>
			`Let out by ${a}`,
		shut: "Shut in",
		holes: "What a cage doesn't stop",
		holesNote: "Know these before you trust it.",
		holePorts: "Services on localhost",
		holePortsNote: "Those that listened before the cage opened are closed. One that starts later can be reached, and does what it is asked outside the cage.",
		holePortsOpen: (a: string) =>
			`Without python3 they can't be closed on: ${a}`,
		holeGit: "Traps in its own folder",
		holeGitNote: "It can leave a git hook or setting there. It runs outside if you use git in that folder from a terminal of yours. Look at the changes in Pi instead.",
		holeOwn: "Its own folder and its accounts",
		holeOwnNote: "It can delete its folder, and do on GitHub whatever the sign-in allows. Push often.",
		holeKeys: "Keys in the folders that are seen",
		holeKeysNote: ".env files and keys are hidden up to four folders deep. Deeper ones, or with other names, can be read.",
		holeOthers: "Other sessions",
		holeOthersNote: "It can write to other sessions' agents, and one without a cage may do what it asks. A collie in a cage can open sessions on machines that are off.",
		holeAdmin: "Agents that administer a place",
		holeAdminNote: "No role closes a machine to them. They are told below as “can get out”.",
		holeKernel: "A fault in Linux",
		holeKernelNote: "For code you don't trust, use a virtual machine.",
		unknown: "Plugins nobody checked",
		unknownNote: (a: string) =>
			`Any of these may use a machine without going through a cage: ${a}`,
		log: "Log",
		logNone: "Nothing yet.",
		on: (a: string, b: string) =>
			`${b} turned on ${a}`,
		off: (a: string, b: string) =>
			`${b} turned off ${a}`,
		allowed: (a: string, b: string, c: string) =>
			`${b} opened ${c} to ${a}`,
		takenBack: (a: string, b: string, c: string) =>
			`${b} took back ${c} from ${a}`,
		ended: (a: string, _b: string, c: string) =>
			`The time for ${c} ended for ${a}`,
		free: (a: string, b: string) =>
			`${b} let out ${a}`,
		shutLog: (a: string, b: string) =>
			`${b} shut in ${a}`,
		accountsLog: (a: string, b: string, c: string) =>
			`${b} changed the accounts of ${a}: ${c}`,
		read: (a: string) =>
			`read ${a}`,
		write: (a: string) =>
			`write in ${a}`,
		port: (a: string) =>
			`port ${a}`,
		hour: "For an hour",
		session: "For this session",
		machine: (a: string) =>
			`For every session of ${a}`,
		where: "Works in",
		fine: "Shut in",
		canGetOut: "Can get out",
		notMade: "Not made",
		troubleAdmin: (a: string) =>
			`Its agents administer a place above, so they may still work outside, on ${a}. Take that role from them in Share.`,
		troubleSystem: (a: string) =>
			`Cages need Linux, and this machine runs ${a}.`,
		troubleProgram: (a: string) =>
			`The machine lacks ${a}. On Ubuntu: sudo apt install bubblewrap`,
		troubleBwrap: (a: string) =>
			`bubblewrap can't make a cage there. On Ubuntu 24.04 an administrator has to load its AppArmor profile first. It said: ${a}`,
		troubleFolder: (a: string) =>
			`The session's folder isn't there: ${a}`,
		troubleWide: (a: string) =>
			`The session's folder holds the whole home folder: ${a}. Give the session a folder of its own.`,
		troubleTerminals: "Pi reaches that machine without pi-env, so there is nothing to shut in.",
		troubleOffline: (a: string) =>
			`The machine doesn't answer: ${a}`,
		troubleGone: "This machine isn't in Pi any more.",
		troubleOther: (a: string, b: string) =>
			`The cage couldn't be made: ${a} ${b}`,
		stopped: "Nothing runs until this is solved: the session never goes on without its cage by itself.",
		add: "Open something",
		addWhat: "Full path, or port",
		addHow: "To",
		addFor: "For how long",
		addHint: "/home/you/project",
		addRead: "Read",
		addWrite: "Read and write",
		addPort: "Port",
		addWarning: "Opening something makes the cage again. What the session left running in it ends.",
		open: "Open",
		letOut: "Let this session out",
		letOutNote: "It works with all of your account's rights, until you shut it in again.",
		letOutSure: "Let it out?",
		again: "Make the cage again",
		againNote: "Ends what runs in it. Use it if a sign-in changed, or if something got stuck.",
		closedPorts: "Closed ports",
		closedNone: "None",
		cannotClose: "This machine has no python3: its services on localhost can be reached.",
		usedAccounts: "Accounts",
		none: "None",
		askRead: "Wants to read",
		askWrite: "Wants to write in",
		askPort: "Wants to use the service on port",
		askOn: (a: string) =>
			`On ${a}`,
		askSecret: "This looks like a place for keys. The session could read them and send them out.",
		no: "Don't open",
		close: "Close",
		someone: "Someone",
	},
	es: {
		title: "Jaula",
		cageTitle: "Jaula",
		tickRead: "Ver las jaulas",
		tickEdit: "Encender y apagar jaulas",
		tickSee: "Ver la jaula de la sesión",
		tickOpen: "Abrirle cosas, o soltar la sesión",
		tickReach: "Trabajar adentro",
		askTitle: "Abrirle algo a una sesión",
		note: "En una máquina encendida, cada sesión escribe solo en su carpeta. El resto lo lee, menos las claves y las otras sesiones. Un error no llega a tu carpeta personal. No defiende de alguien que ataca a propósito.",
		machines: "Máquinas",
		noMachines: "Acá no hay máquinas.",
		onNote: (a: string) =>
			`Sesiones encerradas: ${a}`,
		offNote: "Sus sesiones trabajan con todos los permisos de tu usuario",
		accounts: (a: string) =>
			`Qué pueden usar las sesiones en ${a}`,
		github: "GitHub",
		githubNote: "gh, y git por https. Las sesiones pueden leer la clave.",
		agents: "Claude Code, Codex y OpenCode",
		agentsNote: "Sus cuentas: las sesiones pueden leerlas y renovarlas.",
		accountsWhen: "Vale para las jaulas que se armen desde ahora.",
		turnOn: "Encender",
		confirmOn: (a: string) =>
			`¿Encerrar las sesiones de ${a}?`,
		confirmOnNote: "Las que están trabajando entran ahora; las demás, con su próximo mensaje. Un comando que ya corre termina afuera. Desde ahí no tienen otra máquina, y no les andan sudo, Docker ni las claves de ssh.",
		confirmOff: (a: string) =>
			`¿Soltar las sesiones de ${a}?`,
		confirmOffNote: "Siguen en las mismas carpetas, con todos los permisos de tu usuario. Lo que dejaron corriendo en sus jaulas se corta.",
		turnOff: "Apagar",
		cancel: "Cancelar",
		opened: "Lo que abrieron personas",
		openedNone: "Nada: las sesiones solo tienen sus carpetas.",
		everySession: (a: string) =>
			`todas las sesiones de ${a}`,
		oneSession: (a: string) =>
			`solo ${a}`,
		until: (a: string) =>
			`hasta las ${a}`,
		always: "hasta que lo quites",
		takeBack: "Quitar",
		loose: "Sueltas porque alguien lo eligió",
		looseNote: (a: string) =>
			`La soltó ${a}`,
		shut: "Encerrar",
		holes: "Lo que la jaula no frena",
		holesNote: "Tenelo en cuenta antes de confiarte.",
		holePorts: "Servicios de localhost",
		holePortsNote: "Los que ya estaban al abrirse la jaula quedan cerrados. A uno que arranque después puede llegar, y ese hace afuera lo que le pidan.",
		holePortsOpen: (a: string) =>
			`Sin python3 no se pueden cerrar en: ${a}`,
		holeGit: "Trampas en su propia carpeta",
		holeGitNote: "Puede dejar ahí un gancho o un ajuste de git. Corre afuera si usás git en esa carpeta desde tu terminal. Mirá los cambios en Pi.",
		holeOwn: "Su carpeta y sus cuentas",
		holeOwnNote: "Puede borrar su carpeta, y hacer en GitHub todo lo que permita la cuenta. Conviene subir seguido.",
		holeKeys: "Claves en las carpetas que se ven",
		holeKeysNote: "Los .env y las claves se tapan hasta cuatro carpetas de profundidad. Más adentro, o con otro nombre, se pueden leer.",
		holeOthers: "Otras sesiones",
		holeOthersNote: "Puede escribirles a los agentes de otras sesiones, y una sin jaula quizás haga lo que pide. Un collie enjaulado puede abrir sesiones en máquinas apagadas.",
		holeAdmin: "Agentes que administran un lugar",
		holeAdminNote: "Ningún permiso les cierra una máquina. Se avisa como «Puede salir».",
		holeKernel: "Una falla de Linux",
		holeKernelNote: "Para código en el que no confiás, usá una máquina virtual.",
		unknown: "Plugins que nadie revisó",
		unknownNote: (a: string) =>
			`Cualquiera de estos podría usar una máquina sin pasar por la jaula: ${a}`,
		log: "Registro",
		logNone: "Todavía nada.",
		on: (a: string, b: string) =>
			`${b} encendió ${a}`,
		off: (a: string, b: string) =>
			`${b} apagó ${a}`,
		allowed: (a: string, b: string, c: string) =>
			`${b} abrió ${c} a ${a}`,
		takenBack: (a: string, b: string, c: string) =>
			`${b} quitó ${c} a ${a}`,
		ended: (a: string, _b: string, c: string) =>
			`Terminó el tiempo de ${c} para ${a}`,
		free: (a: string, b: string) =>
			`${b} soltó ${a}`,
		shutLog: (a: string, b: string) =>
			`${b} encerró ${a}`,
		accountsLog: (a: string, b: string, c: string) =>
			`${b} cambió las cuentas de ${a}: ${c}`,
		read: (a: string) =>
			`leer ${a}`,
		write: (a: string) =>
			`escribir en ${a}`,
		port: (a: string) =>
			`puerto ${a}`,
		hour: "Por una hora",
		session: "Para esta sesión",
		machine: (a: string) =>
			`Para todas las sesiones de ${a}`,
		where: "Trabaja en",
		fine: "Encerrada",
		canGetOut: "Puede salir",
		notMade: "Sin armar",
		troubleAdmin: (a: string) =>
			`Sus agentes administran un lugar de más arriba, así que todavía pueden trabajar afuera, en ${a}. Quitales ese permiso en Compartir.`,
		troubleSystem: (a: string) =>
			`La jaula necesita Linux, y esta máquina tiene ${a}.`,
		troubleProgram: (a: string) =>
			`A la máquina le falta ${a}. En Ubuntu: sudo apt install bubblewrap`,
		troubleBwrap: (a: string) =>
			`bubblewrap no puede armar una jaula ahí. En Ubuntu 24.04 un administrador tiene que cargar antes su perfil de AppArmor. Dijo: ${a}`,
		troubleFolder: (a: string) =>
			`La carpeta de la sesión no está: ${a}`,
		troubleWide: (a: string) =>
			`La carpeta de la sesión contiene toda la carpeta personal: ${a}. Dale a la sesión una carpeta propia.`,
		troubleTerminals: "Pi llega a esa máquina sin pi-env, así que no hay qué encerrar.",
		troubleOffline: (a: string) =>
			`La máquina no responde: ${a}`,
		troubleGone: "Esta máquina ya no está en Pi.",
		troubleOther: (a: string, b: string) =>
			`No se pudo armar la jaula: ${a} ${b}`,
		stopped: "Hasta que se resuelva no corre nada: la sesión nunca sigue sin jaula por su cuenta.",
		add: "Abrir algo",
		addWhat: "Ruta completa, o puerto",
		addHow: "Para",
		addFor: "Por cuánto",
		addHint: "/home/vos/proyecto",
		addRead: "Leer",
		addWrite: "Leer y escribir",
		addPort: "Puerto",
		addWarning: "Al abrir algo se vuelve a armar la jaula. Lo que la sesión dejó corriendo ahí se corta.",
		open: "Abrir",
		letOut: "Soltar esta sesión",
		letOutNote: "Trabaja con todos los permisos de tu usuario, hasta que la vuelvas a encerrar.",
		letOutSure: "¿Soltarla?",
		again: "Volver a armar la jaula",
		againNote: "Corta lo que corre adentro. Sirve si cambió una cuenta o si algo quedó trabado.",
		closedPorts: "Puertos cerrados",
		closedNone: "Ninguno",
		cannotClose: "Esta máquina no tiene python3: se puede llegar a sus servicios de localhost.",
		usedAccounts: "Cuentas",
		none: "Ninguna",
		askRead: "Quiere leer",
		askWrite: "Quiere escribir en",
		askPort: "Quiere usar el servicio del puerto",
		askOn: (a: string) =>
			`En ${a}`,
		askSecret: "Parece un lugar de claves. La sesión podría leerlas y mandarlas afuera.",
		no: "No abrir",
		close: "Cerrar",
		someone: "Alguien",
	},
});
