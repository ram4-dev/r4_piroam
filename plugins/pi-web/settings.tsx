// What a person fills in to add a site, and what may be changed of it later.
import { Button, Input } from "@earendil-works/elanor-react";
import {
	ConfirmPopover,
	ErrorLine,
	InputRow,
	type MakeProps,
	RowList,
	type ThingSettingsProps,
	useAction,
	useMakeState,
	useMessages,
	ValueRow,
} from "@earendil-works/pi-roam/v1/web";
import { useId, useState } from "react";
import type { SiteKind } from "./contract.ts";
import { iconOf } from "./icon.ts";
import { messages } from "./messages.ts";
import type { SITE_READ } from "./panel.tsx";
import styles from "./web.module.css";

type Added = { readonly address: string; readonly icon: string };
export function SiteMake({ onState, prefill, blocked }: MakeProps<Added>) {
	const { t } = useMessages(messages);
	const field = useId();
	const [address, setAddress] = useState(prefill?.address ?? "");
	const [icon, setIcon] = useState(prefill?.icon ?? "");
	useMakeState(
		onState,
		() =>
			address.trim() === ""
				? { kind: "missing", line: t("addressMissing") }
				: { kind: "ready", input: { address: address.trim(), icon: icon.trim() }, name: nameOf(address) },
		[address, icon, t],
	);
	return (
		<RowList>
			<label className={styles.field} htmlFor={field}>
				{t("address")}
				<Input
					autoFocus
					id={field}
					data-web-address=""
					disabled={blocked}
					inputMode="url"
					onChange={(event) => setAddress(event.currentTarget.value)}
					placeholder={t("addressHint")}
					value={address}
				/>
				<small>{t("about")}</small>
			</label>
			<InputRow
				data={{ "data-web-new-icon": "" }}
				description={t("iconHint")}
				label={t("icon")}
				onChange={(value) => blocked || setIcon(iconOf(value))}
				value={icon}
			/>
		</RowList>
	);
}
/** `www.example.com/x` as "example.com", until the person writes a better one. */
const nameOf = (address: string): string =>
	address
		.trim()
		.replace(/^https?:\/\//i, "")
		.replace(/^www\./i, "")
		.split(/[/?#]/)[0]!;

export function SiteSettings({ held, readOnly }: ThingSettingsProps<typeof SiteKind, typeof SITE_READ>) {
	const { t } = useMessages(messages);
	const { site, mine } = held.data;
	const { read } = held.can;
	const edit = readOnly ? undefined : held.can.edit;
	const [draft, setDraft] = useState<string>();
	const action = useAction(held);
	const save = async () => {
		if (edit === undefined || draft === undefined) return;
		const done = await action.overlap((ctx) => edit.setIcon({ icon: draft }, ctx));
		if (done.kind === "done") setDraft((now) => (now === draft ? undefined : now));
	};
	return (
		<>
			<RowList>
				<ValueRow label={t("address")} value={site.address} />
				{edit === undefined ? null : (
					<InputRow
						data={{ "data-web-icon-field": "" }}
						description={t("iconHint")}
						end={
							draft === undefined || draft.trim() === site.icon ? undefined : (
								<Button
									data-web-icon-save=""
									density="compact"
									hierarchy="secondary"
									onClick={() => void save()}
								>
									{t("saveIcon")}
								</Button>
							)
						}
						label={t("icon")}
						onChange={(value) => setDraft(iconOf(value))}
						onSubmit={() => void save()}
						value={draft ?? site.icon}
					/>
				)}
				{site.way !== "bridge" ? null : (
					<ValueRow
						control={
							mine.copy === null || read === undefined ? undefined : (
								<ConfirmPopover
									act={t("forget")}
									data={{ "data-web-forget-sure": "" }}
									onConfirm={async (ctx) => {
										await read.forget(ctx);
									}}
									text={t("forgetSure")}
									title={t("forget")}
									trigger={
										<Button data-web-forget="" density="compact" hierarchy="secondary">
											{t("forget")}
										</Button>
									}
								/>
							)
						}
						label={t("copy")}
						value={mine.copy === null ? t("noCopy") : t("copyOf", mine.copy.at, mine.copy.size)}
					/>
				)}
			</RowList>
			<ErrorLine text={action.error} />
		</>
	);
}
