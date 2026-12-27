/** The plugin's icon where Pi's own are: a page of news, drawn for it. */
export const FeedIcon = () => (
	// biome-ignore lint/a11y/noSvgWithoutTitle: what it is beside says it.
	<svg
		aria-hidden
		data-feed-icon=""
		fill="none"
		height={20}
		stroke="currentColor"
		strokeLinecap="round"
		strokeWidth={1.6}
		viewBox="0 0 20 20"
		width={20}
	>
		<rect height="13" rx="2" width="14" x="3" y="3.5" />
		<path d="M6 7h2.500v2.500H6zM11 7h3M11 9.500h3M6 12.800h8" />
	</svg>
);
/** The mark of the place where the model is asked: nobody has anything to do there, and the bar leaves it out. */
export const EngineIcon = () => (
	// biome-ignore lint/a11y/noSvgWithoutTitle: its place has a name.
	<svg aria-hidden data-feed-engine="" height={20} viewBox="0 0 20 20" width={20}>
		<circle cx="10" cy="10" fill="currentColor" r="4" />
	</svg>
);
