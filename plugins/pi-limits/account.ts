// Whose a provider's limits are: by the ids its own API or CLI tells, never by how alike the figures are. What leaves
// here is a digest of them, by a secret of this Pi's own, and two letters; the ids and the mail are dropped where they are read.
import { createHash, createHmac, type Hash, type Hmac } from "node:crypto";
import { KINDS } from "./contract.ts";

/** `key`: the same wherever the account is signed in. `letters`: to tell two apart, `""` where nothing says who it is. */
export type Account = { readonly key: string; readonly letters: string };
/** Who a provider or a CLI says is signed in. It never leaves the server, nor is it written. */
export type Person = { readonly family: string; readonly ids: readonly string[]; readonly letters: string };

/** Who keeps the accounts of a kind: a harness and Pi's own provider of one company can be of one account. */
const FAMILIES: Readonly<Record<string, string>> = {
	[KINDS.anthropic]: "anthropic",
	[KINDS.claudeCode]: "anthropic",
	[KINDS.openaiCodex]: "chatgpt",
	[KINDS.codex]: "chatgpt",
	[KINDS.radius]: "radius",
	// Asked only how it is signed in: it tells no limit either way.
	[KINDS.openai]: "openai",
};
export const familyOf = (kind: string): string | null => (Object.hasOwn(FAMILIES, kind) ? FAMILIES[kind]! : null);

const text = (value: unknown): string => (typeof value === "string" ? value.trim() : "");

/** The person of all of `ids`, the organization's and their own: a team's members have a limit each. One missing: unknown. */
function personOf(family: string, ids: readonly unknown[], mail: unknown): Person | undefined {
	const all = ids.map(text);
	if (all.includes("")) return undefined;
	const [name = ""] = text(mail).toLowerCase().split("@");
	return { family, ids: all, letters: name === "" ? "" : `${[...name].slice(0, 2).join("")}…` };
}

/** Claude's: the organization's id and the person's mail, which both `claude auth status` and its profile address tell. */
export const claudePerson = (organization: unknown, mail: unknown): Person | undefined =>
	personOf("anthropic", [organization, text(mail).toLowerCase()], mail);
/** ChatGPT's: the workspace's id and the user's, in its token's claims and in `account/read` of `codex app-server`. */
export const chatgptPerson = (workspace: unknown, user: unknown, mail: unknown): Person | undefined =>
	personOf("chatgpt", [workspace, user], mail);
export const radiusPerson = (organization: unknown, principal: unknown): Person | undefined =>
	personOf("radius", [organization, principal], "");

const wordsOf = ({ family, ids }: Person) => ["pi-limits", family, ...ids].join("\n");
const keyBy = (hash: Hash | Hmac, person: Person) =>
	`${person.family}:${hash.update(wordsOf(person)).digest("hex").slice(0, 16)}`;

/** A person as this Pi writes them: by its own `secret`, so nothing the page or the log gets is the same in two Pis. */
export const accountOf = (person: Person, secret: string): Account => ({
	key: keyBy(createHmac("sha256", secret), person),
	letters: person.letters,
});
/** The key an account had before each Pi had its secret: only to find what a person hid then. */
export const formerKey = (person: Person): string => keyBy(createHash("sha256"), person);
