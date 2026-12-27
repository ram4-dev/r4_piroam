// The hours of the day a person asked for, by the clock of their zone.

const MINUTE = 60_000;
const minutesOf = (time: string): number => Number(time.slice(0, 2)) * 60 + Number(time.slice(3, 5));
export function wall(at: number, zone: string): { readonly day: string; readonly minutes: number } {
	const parts = Object.fromEntries(
		new Intl.DateTimeFormat("en-CA", {
			...{ timeZone: zone, year: "numeric", month: "2-digit", day: "2-digit" },
			...{ hour: "2-digit", minute: "2-digit", hourCycle: "h23" },
		})
			.formatToParts(at)
			.map(({ type, value }) => [type, value]),
	);
	return { day: `${parts.year}-${parts.month}-${parts.day}`, minutes: Number(parts.hour) * 60 + Number(parts.minute) };
}
export function zoneKnown(zone: string): boolean {
	try {
		new Intl.DateTimeFormat("en", { timeZone: zone });
		return true;
	} catch {
		return false;
	}
}
const near = (times: readonly string[], zone: string, at: number, way: 1 | -1): number | undefined => {
	const { minutes } = wall(at, zone);
	const away = times.map((time) => (way * (minutesOf(time) - minutes) + 1_440) % 1_440);
	if (away.length === 0) return undefined;
	const start = Math.floor(at / MINUTE) * MINUTE;
	// Right now is the last one, and not the next.
	return way === -1
		? start - Math.min(...away) * MINUTE
		: start + Math.min(...away.map((each) => each || 1_440)) * MINUTE;
};
/** The last of those hours there was, and the next one; `undefined`: there are none. */
export const lastHour = (times: readonly string[], zone: string, at: number) => near(times, zone, at, -1);
export const nextHour = (times: readonly string[], zone: string, at: number) => near(times, zone, at, 1);
