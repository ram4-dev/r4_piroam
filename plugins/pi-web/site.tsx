// A site in its panel. The frame has an origin of its own (the site's, or its bridge's) and a sandbox: it reads nothing
// of Pi and can't move its window.
import { Button, Text } from "@earendil-works/elanor-react";
import { type ThingViewProps, useAction, useMessages } from "@earendil-works/pi-roam/v1/web";
import { useEffect, useEffectEvent, useRef, useState } from "react";
import { Bridged } from "./bridged.tsx";
import type { SiteId, SiteKind } from "./contract.ts";
import { messages } from "./messages.ts";
import { Blocked, Frame, openOutside, Panel, type SITE_READ, type SiteProps } from "./panel.tsx";
import styles from "./web.module.css";

type Props = ThingViewProps<typeof SiteKind, typeof SITE_READ>;
export function SiteScreen({ held, workspace, thing }: Props) {
	const { t } = useMessages(messages);
	const { site } = held.data;
	const read = held.can.read;
	const action = useAction(held);
	const check = useEffectEvent(() => {
		if (read !== undefined) void action.overlap((ctx) => read.check(ctx));
	});
	useEffect(() => check(), []);
	const [isPhone] = useState(() => matchMedia("(pointer: coarse) and (width < 48rem)").matches);
	if (isPhone) return <Outside address={site.address} why={t("phone")} />;
	// Pi's own address in a frame of Pi's would be Pi itself, with the person signed in.
	if (site.way === "outside" || new URL(site.address).origin === location.origin)
		return <Outside address={site.address} why={t("signIn")} />;
	return site.way === "direct" ? (
		<Direct held={held} thing={thing as SiteId} workspace={workspace} />
	) : (
		<Bridged held={held} thing={thing as SiteId} workspace={workspace} />
	);
}

function Outside({ address, why }: { readonly address: string; readonly why: string }) {
	const { t } = useMessages(messages);
	return (
		<div className={styles.note} data-web-outside="">
			<Text>{why}</Text>
			<Button onClick={() => openOutside(address)}>{t("outside")}</Button>
		</div>
	);
}

function Direct({ held, workspace, thing }: SiteProps) {
	const frame = useRef<HTMLIFrameElement>(null);
	const [isBlocked, setBlocked] = useState(false);
	const [round, setRound] = useState(0);
	return (
		<Panel held={held} onReload={() => setRound((now) => now + 1)} page={frame}>
			{isBlocked ? (
				<Blocked />
			) : (
				<Frame
					frame={frame}
					key={round}
					onBlocked={() => setBlocked(true)}
					src={held.data.site.address}
					thing={thing}
					workspace={workspace}
				/>
			)}
		</Panel>
	);
}
