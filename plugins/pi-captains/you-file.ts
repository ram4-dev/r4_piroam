// The files of the pieces, on the page: each address is asked for once and kept while the chat is open, as the same
// picture shows in several places; asked for again where it stopped working, as one lasts a while only.

import { createContext, use, useCallback, useEffect, useState } from "react";
import type { Piece } from "./you-contract.ts";

export type PieceFile = NonNullable<Piece["files"]>[number];
/** `none`: it was not kept, or can't be had. */
export type Address = string | "loading" | "none";

type Ask = (kept: string) => Promise<string>;
export class Addresses {
	readonly #ask: Ask;
	readonly #known = new Map<string, Promise<string>>();
	constructor(ask: Ask) {
		this.#ask = ask;
	}
	of(kept: string): Promise<string> {
		const known = this.#known.get(kept) ?? this.#ask(kept);
		this.#known.set(kept, known);
		known.catch(() => this.forget(kept));
		return known;
	}
	forget(kept: string): void {
		this.#known.delete(kept);
	}
}
export const YouFiles = createContext<Addresses | undefined>(undefined);

/** Where `file` is read from now, and what to call when that failed: it is asked once more, and then given up. */
export function useAddress(file: PieceFile | undefined): readonly [Address, () => void] {
	const addresses = use(YouFiles);
	const kept = file?.kept;
	const [found, setFound] = useState<{ kept: string; address: Address }>();
	const [tries, setTries] = useState(0);
	useEffect(() => {
		if (kept === undefined || addresses === undefined) return;
		let gone = false;
		if (tries > 0) addresses.forget(kept);
		addresses.of(kept).then(
			(address) => !gone && setFound({ kept, address }),
			() => !gone && setFound({ kept, address: "none" }),
		);
		return () => {
			gone = true;
		};
	}, [addresses, kept, tries]);
	const failed = useCallback(() => {
		if (tries === 0) setTries(1);
		else if (kept !== undefined) setFound({ kept, address: "none" });
	}, [tries, kept]);
	if (kept === undefined) return ["none", failed];
	return [found?.kept === kept ? found.address : "loading", failed];
}
