/** How see-through the glass is while a hand moves its slider, before it is saved: the page wears it at once. */
let moving: number | undefined;
const heard = new Set<() => void>();

export const preview = {
	now: (): number | undefined => moving,
	/** `undefined`: the saved one again. */
	put: (through: number | undefined): void => {
		moving = through;
		for (const each of heard) each();
	},
	listen: (each: () => void): (() => void) => {
		heard.add(each);
		return () => heard.delete(each);
	},
};
