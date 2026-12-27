// This Pi's own secret for the keys of accounts (`account.ts`): made once, kept in the server's store, told to no page.
import { randomBytes } from "node:crypto";
import { type FacetHost, method, obj, type PiRoamPrincipal, str } from "@earendil-works/pi-roam/v1";
import { limitsPlugin } from "./plugin.ts";

const SecretTable = limitsPlugin.table("secret", { version: 1, columns: { id: str(), secret: str() }, key: ["id"] });
const ONE = { id: "accounts" } as const;

export const Secret = limitsPlugin.local("secret", {
	version: 1,
	params: {},
	members: { read: method(obj({}), str()) },
});

export function serveSecret(host: FacetHost<PiRoamPrincipal>): void {
	host.serve(Secret, (_params, self) => {
		const rows = self.table(SecretTable);
		return {
			read: (_args, ctx) =>
				self.tx(async (tx) => {
					const row = await tx.get(rows, ONE);
					if (row !== undefined) return row.secret;
					const secret = randomBytes(32).toString("hex");
					tx.put(rows, { ...ONE, secret });
					return secret;
				}, ctx),
		};
	});
}
