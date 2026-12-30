// What people opened, with its way back: the same rows in Pi's Settings and in a session's.

import { Button } from "@earendil-works/elanor-react";
import { ConfirmSheet, RowList, RowNote, useMessages, ValueRow } from "@earendil-works/pi-roam/v1/web";
import { type ReactNode, useState } from "react";
import type { Grant } from "./contract.ts";
import { messages } from "./messages.ts";
import { grantNote, grantTitle } from "./words.ts";

/** Text that may hold a long path: it breaks anywhere rather than going under what is beside it. */
export const Wrapped = ({ children }: { readonly children: ReactNode }) => (
	<span style={{ overflowWrap: "anywhere" }}>{children}</span>
);

/** A name in a row's title, which would be cut short: whole, on as many lines as it takes. */
export const Whole = ({ children }: { readonly children: ReactNode }) => (
	<span style={{ display: "block", overflowWrap: "anywhere", whiteSpace: "normal" }}>{children}</span>
);

export function Opened({
	grants,
	machineOf,
	takeBack,
	children,
}: {
	readonly grants: readonly Grant[];
	readonly machineOf: (grant: Grant) => string;
	/** Missing: whoever looks may not. */
	readonly takeBack:
		| ((grant: Grant, ctx: Parameters<Parameters<typeof ConfirmSheet>[0]["onConfirm"]>[0]) => unknown)
		| undefined;
	readonly children?: ReactNode;
}) {
	const { t } = useMessages(messages);
	const [chosen, setChosen] = useState<Grant>();
	const named = ({ mode, what }: Grant) => (mode === "port" ? `${t("addPort")} ${what}` : what);
	return (
		<>
			{grants.length === 0 ? <RowNote>{t("openedNone")}</RowNote> : null}
			<RowList>
				{grants.map((grant) => (
					<ValueRow
						control={
							takeBack === undefined ? undefined : (
								<Button
									aria-label={t("takeBackThis", named(grant))}
									data-jaula-take-back={grant.id}
									hierarchy="secondary"
									onClick={() => setChosen(grant)}
								>
									{t("takeBack")}
								</Button>
							)
						}
						description={<Wrapped>{grantNote(grant, machineOf(grant), t)}</Wrapped>}
						key={grant.id}
						label={grantTitle(grant, t)}
					/>
				))}
				{children}
			</RowList>
			{chosen === undefined || takeBack === undefined ? null : (
				<ConfirmSheet
					act={t("takeBack")}
					data={{ "data-jaula-confirm-back": "" }}
					onClose={() => setChosen(undefined)}
					onConfirm={async (ctx) => void (await takeBack(chosen, ctx))}
					text={t(chosen.session === "" ? "takeBackAll" : "takeBackNote")}
					title={t("takeBackSure", named(chosen))}
				/>
			)}
		</>
	);
}
