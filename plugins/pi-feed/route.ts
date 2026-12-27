import type { RouteShape } from "@earendil-works/pi-roam/v1/web";

export const PAGES = ["saved", "liked", "sent", "news", "settings"] as const;
export type FeedRoute =
	| { readonly kind: "home" }
	| { readonly kind: "post"; readonly id: string }
	| { readonly kind: "search"; readonly words: string }
	| { readonly kind: (typeof PAGES)[number] };

export const feedRoute: RouteShape<FeedRoute> = {
	parse: ([first, second, ...more]) => {
		if (first === undefined) return { value: { kind: "home" }, inner: [] };
		if (more.length > 0) return undefined;
		if (first === "post" && second !== undefined && /^[\w-]{1,40}$/.test(second))
			return { value: { kind: "post", id: second }, inner: [] };
		if (first === "search") return { value: { kind: "search", words: second ?? "" }, inner: [] };
		const page = PAGES.find((each) => each === first);
		return page === undefined || second !== undefined ? undefined : { value: { kind: page }, inner: [] };
	},
	format: (value) =>
		value.kind === "home"
			? []
			: value.kind === "post"
				? ["post", value.id]
				: value.kind === "search"
					? value.words === ""
						? ["search"]
						: ["search", value.words]
					: [value.kind],
};
