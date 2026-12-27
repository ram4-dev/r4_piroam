// The machines in the title bar: a pair of small columns for each, its CPU and its memory, red where it is short of
// something. What they say in figures, and whose they are, opens under them, by the pointer or a press. A phone has room
// for the button alone, and there the machines are measured only while their list is open.
import { PI_WORKSPACE, type WorkspaceId } from "@earendil-works/pi-roam/v1";
import {
	ErrorIcon,
	ErrorLine,
	MemoryIcon,
	Popover,
	useHeld,
	useMessages,
	useNarrowViewport,
	usePopup,
	useSheet,
	useWorkspace,
} from "@earendil-works/pi-roam/v1/web";
import { TitleBarItem } from "@earendil-works/pi-roam/v1/web/chrome";
import { useMachines } from "@earendil-works/pi-roam/v1/web/environments";
import { useRoute } from "@earendil-works/pi-roam/v1/web/kit";
import { type CSSProperties, useId, useRef } from "react";
import { type MachineUsage, Usage } from "./contract.ts";
import { Detail } from "./detail.tsx";
import { inUse, List, type Name, rowWords, waiting } from "./list.tsx";
import { messages } from "./messages.ts";
import { usagePlugin } from "./plugin.ts";
import styles from "./usage.module.css";
import { usePageVisible } from "./watching.ts";

const INFO = ["info"] as const;
const READ = ["machines"] as const;
/** How long a pointer stays before the list opens under it (ms): one that goes by opens nothing. */
const STAYS = 120;

/** All of the Pi's machines for whoever is let in at its root; for a guest, those of the place shown. */
export function MachinesBar() {
	const pi = useWorkspace(PI_WORKSPACE, INFO);
	const route = useRoute();
	if (pi.kind === "loading") return null;
	const info = pi.kind === "ready" ? pi.held.data.info : undefined;
	const here = route.kind === "target" ? route.path.at(-1) : undefined;
	const root = info?.present === true ? info.workspace : here;
	return root === undefined ? null : <Bar key={root} root={root} />;
}

function Bar({ root }: { readonly root: WorkspaceId }) {
	const { t } = useMessages(messages);
	const phone = useNarrowViewport();
	const sheet = useSheet();
	const popup = usePopup();
	const machines = useMachines(root);
	const names: readonly Name[] =
		machines.kind === "ready" ? machines.rows.filter(({ access }) => access !== "none") : [];
	const one = names.find(({ machine }) => sheet.isOpen(machine));
	const visible = usePageVisible();
	const looking = visible && names.length > 0 && (!phone || popup.open || one !== undefined);
	const hold = useHeld(Usage, looking ? { workspace: root } : undefined, READ);
	const held = hold.kind === "ready" ? hold.held : undefined;
	const rows = held?.data.machines ?? names.map((name) => waiting(name));

	const trigger = useRef<HTMLButtonElement>(null);
	const label = useId();
	if (names.length === 0) return null;
	const detail = one && (rows.find(({ machine }) => machine === one.machine) ?? waiting(one));
	const isShort = rows.some(({ short }) => short.length > 0);
	return (
		<>
			<TitleBarItem id={usagePlugin.id("bar")}>
				<Popover.Root popup={popup}>
					<Popover.Trigger
						aria-label={[t("machines"), ...rows.map((row) => rowWords(row, t))].join(". ")}
						className={styles.bar}
						data-machines-bar={isShort ? "short" : "calm"}
						delay={STAYS}
						openOnHover
						ref={trigger}
					>
						<MemoryIcon aria-hidden="true" />
						{phone ? null : (
							<span className={styles.gauges}>
								{rows.map((row) => (
									<Gauge key={row.machine} row={row} />
								))}
							</span>
						)}
						{isShort ? <ErrorIcon aria-hidden="true" className={styles.alert} /> : null}
					</Popover.Trigger>
					<Popover.Portal>
						<Popover.Positioner align="end" side="bottom" sideOffset={8}>
							<Popover.Popup aria-labelledby={label} className={styles.popup} data-machines-list="">
								<List label={label} onOpen={sheet.open} rows={rows} t={t} />
								{hold.kind === "failed" ? <ErrorLine text={hold.error} /> : null}
							</Popover.Popup>
						</Popover.Positioner>
					</Popover.Portal>
				</Popover.Root>
			</TitleBarItem>
			{detail === undefined ? null : (
				<Detail
					held={held}
					machine={detail}
					onClose={() => {
						sheet.close();
						// The row it was opened from is gone with its list.
						trigger.current?.focus();
					}}
				/>
			)}
		</>
	);
}

/** A machine at a glance. Said in words by the button's own name: here it is only seen. */
function Gauge({ row: { state, now, short } }: { readonly row: MachineUsage }) {
	const part = (value: number | null) => ({ "--part": `${value ?? 0}%` }) as CSSProperties;
	return (
		<span aria-hidden="true" className={styles.gauge} data-state={state}>
			<i data-of="cpu" style={part(now?.cpu ?? null)} />
			<i
				data-of="memory"
				data-short={short.includes("memory") ? "" : undefined}
				style={part(now === null ? null : inUse(now.memoryTotal, now.memoryLeft))}
			/>
		</span>
	);
}
