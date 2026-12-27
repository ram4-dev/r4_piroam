// The section's own icons, drawn for it: lines of one weight on a grid of 24.
import type { ReactNode } from "react";
import styles from "./feed.module.css";

const icon = (paths: readonly string[], more?: ReactNode, className?: string) =>
	function Icon() {
		return (
			<svg aria-hidden="true" className={className ?? styles.icon} viewBox="0 0 24 24">
				{paths.map((path) => (
					<path d={path} key={path} />
				))}
				{more}
			</svg>
		);
	};

export const ReplyIcon = icon(["M10 3.6h4.2a7.2 7.2 0 0 1 3.7 13.4L10.9 21v-3.700H10a6.85 6.85 0 0 1 0-13.700z"]);
export const RepostIcon = icon([
	"M1.9 8.1 5 5l3.1 3.100M5 5.400V16a2.4 2.4 0 0 0 2.4 2.400H13",
	"M22.1 15.9 19 19l-3.1-3.100M19 18.600V8a2.4 2.4 0 0 0-2.4-2.400H11",
]);
export const LikeIcon = icon([
	"M12 20.600C6.7 17.3 3 13.6 3 9.2 3 6.2 5.2 4.2 7.7 4.200c1.8 0 3.3.9 4.3 2.6 1-1.7 2.5-2.6 4.3-2.6 2.5 0 4.7 2 4.7 5 0 4.4-3.7 8.1-9 11.400z",
]);
export const SaveIcon = icon(["M5 4.600c0-.6.5-1.1 1.1-1.100h11.800c.6 0 1.1.5 1.1 1.100v16L12 15.700l-7 4.900z"]);
export const SendIcon = icon([
	"M12 15.400V3.600M7.4 8.2 12 3.600l4.6 4.600M3.9 14.600v4c0 1 .8 1.8 1.8 1.800h12.600c1 0 1.8-.8 1.8-1.800v-4",
]);
export const DogIcon = icon([
	"M5.2 10.6 4.9 4.200l4.6 2.900h5l4.6-2.9-.3 6.400c.9 5.6-2.4 9.7-6.8 9.700s-7.7-4.1-6.8-9.700z",
	"M9.4 12.400v.100M14.6 12.400v.100M11 16h2",
]);
export const BackIcon = icon(["M20.5 12h-16M11 5l-7 7 7 7"]);
export const CloseIcon = icon(["M5 5l14 14M19 5 5 19"]);
export const PlusIcon = icon(["M12 5v14M5 12h14"]);
export const UpIcon = icon(["M12 19V5M6 11l6-6 6 6"]);
export const NextIcon = icon(["M9 6l6 6-6 6"]);
export const PersonIcon = icon(
	["M4.4 20.400c.5-4 3.6-6.4 7.6-6.400s7.1 2.4 7.6 6.400z"],
	<circle cx="12" cy="7.5" r="3.9" />,
);
export const PageIcon = icon(["M5 6h14v12H5zM8 10h8M8 14h5"]);
export const TongueIcon = icon([
	"M3.5 5.500h9M7.5 3v2.500M10.2 5.500c-.8 3.8-3.2 6.3-6.7 7.700M5 8.200c1.2 2.3 3 3.9 5.5 5M11.5 21l4.2-10.500L20 21M13 17.600h5.5",
]);
export const NoIcon = icon(
	["M8.6 9.600v.400M15.4 9.600v.400M8.4 16c2-2.2 5.2-2.2 7.2 0"],
	<circle cx="12" cy="12" r="8.6" />,
);
export const FollowIcon = icon(
	["M3.4 19.600c.4-3.8 3-5.8 6.6-5.8 1.4 0 2.6.3 3.7.900M15.6 18l2 2 3.6-4"],
	<circle cx="10" cy="7.6" r="3.6" />,
);
export const LinkIcon = icon([
	"M10 14a4.5 4.5 0 0 0 6.4 0l3-3A4.5 4.5 0 0 0 13 4.600l-1.2 1.200M14 10a4.5 4.5 0 0 0-6.4 0l-3 3A4.5 4.5 0 0 0 11 19.400l1.2-1.2",
]);
export const RobotIcon = icon(
	["M12 8V4.500M9.3 12.600v2M14.7 12.600v2"],
	<rect height="11" rx="2.5" width="15" x="4.5" y="8" />,
);
export const SearchIcon = icon(["m15.8 15.8 5 5"], <circle cx="10.6" cy="10.6" r="7" />);
export const HomeIcon = icon(
	["M3.5 10.2 12 3.600l8.5 6.600v9.200c0 .7-.6 1.2-1.2 1.200H4.700c-.7 0-1.2-.5-1.2-1.200z"],
	<path className={styles.door} d="M9.6 20.400v-4.200a2.4 2.4 0 0 1 4.8 0v4.200z" />,
);
export const BellIcon = icon([
	"M4.2 17.600h15.600L18.3 9.900a6.4 6.4 0 0 0-12.6 0z",
	"M8.6 17.800a3.4 3.4 0 0 0 6.8 0",
]);
export const TalkIcon = icon([
	"M12 3.700c5 0 8.9 3.5 8.9 8s-3.9 8-8.9 8c-1.2 0-2.3-.2-3.4-.600l-4.8 1.5 1.4-4.200a7.4 7.4 0 0 1-2.1-4.700c0-4.5 3.9-8 8.9-8z",
]);
export const GearIcon = icon(
	[
		"M12 3v2.600M12 18.400V21M3 12h2.600M18.4 12H21M5.6 5.600l1.9 1.900M16.5 16.500l1.9 1.900M5.6 18.400l1.9-1.900M16.5 7.500l1.9-1.9",
	],
	<circle cx="12" cy="12" r="4.6" />,
);
const solid = (children: ReactNode) =>
	function Icon() {
		return (
			<svg aria-hidden="true" className={`${styles.icon} ${styles.solid}`} viewBox="0 0 24 24">
				{children}
			</svg>
		);
	};
export const MoreIcon = solid(
	<>
		<circle cx="5" cy="12" r="2" />
		<circle cx="12" cy="12" r="2" />
		<circle cx="19" cy="12" r="2" />
	</>,
);
export const PlayIcon = solid(<path d="M7 4.500v15l12.5-7.500z" />);
const LOBES = Array.from({ length: 8 }, (_, at) => {
	const turn = (at * Math.PI) / 4 + 0.39;
	return { x: 11 + 6.5 * Math.cos(turn), y: 11 + 6.5 * Math.sin(turn) };
});
/** Its source says that the account is who it says. */
export function VerifiedIcon({ label }: { readonly label: string }) {
	return (
		<svg aria-label={label} className={styles.verified} role="img" viewBox="0 0 22 22">
			<g fill="currentColor">
				<circle cx="11" cy="11" r="7.4" />
				{LOBES.map(({ x, y }) => (
					<circle cx={x} cy={y} key={x} r="3.1" />
				))}
			</g>
			<path d="m7.2 11.3 2.7 2.7 5-5.6" fill="none" stroke="#fff" strokeLinecap="round" strokeWidth="2" />
		</svg>
	);
}
