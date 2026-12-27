// Which place and session are whose (engine.ts): one that is written down nowhere is nobody's, and taken away.

import {
	arr,
	type FacetHost,
	method,
	obj,
	opt,
	PersonId,
	type PiRoamPrincipal,
	query,
	WorkspaceId,
} from "@earendil-works/pi-roam/v1";
import { ENGINE, Engine, EngineOrNone } from "./engine.ts";
import { feedPlugin } from "./plugin.ts";

const Engines = feedPlugin.table("engine", { version: 1, columns: { person: PersonId, ...ENGINE }, key: ["person"] });
export const EngineStore = feedPlugin.local("engine-store", {
	version: 1,
	params: {},
	members: {
		engine: method(obj({ person: PersonId }), EngineOrNone),
		setEngine: method(obj({ person: PersonId, engine: opt(Engine) })),
		engines: method(obj({}), obj({ places: arr(WorkspaceId), people: arr(PersonId) })),
	},
});
export function serveEngineStore(host: FacetHost<PiRoamPrincipal>): void {
	host.serve(EngineStore, (_params, self) => {
		const engines = self.table(Engines);
		return {
			engine: ({ person }, ctx) =>
				self.tx(async (tx) => {
					const row = await tx.get(engines, { person });
					if (row === undefined) return {};
					const { person: _, ...engine } = row;
					return { engine };
				}, ctx),
			engines: (_args, ctx) =>
				self.tx(async (tx) => {
					const places: WorkspaceId[] = [];
					const people: PersonId[] = [];
					for await (const { place, person } of tx.rows(engines, query(Engines))) {
						places.push(place);
						people.push(person);
					}
					return { places, people };
				}, ctx),
			setEngine: async ({ person, engine }, ctx) => {
				await self.tx(async (tx) => {
					if (engine === undefined) tx.delete(engines, { person });
					else tx.put(engines, { person, ...engine });
				}, ctx);
				return null;
			},
		};
	});
}
