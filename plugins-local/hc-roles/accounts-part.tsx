// The active account of each family of a machine that has more than one, and the question before another one.

import {
	ConfirmSheet,
	ErrorLine,
	PickRow,
	RowHeading,
	RowList,
	RowNote,
	useAction,
	useMessages,
} from "@earendil-works/pi-roam/v1/web";
import { useState } from "react";
import type { HeldSet } from "./hold.ts";
import { messages } from "./messages.ts";
import type { Account, AccountChange } from "./own.ts";
import styles from "./roles.module.css";

/** The change of an account on `machine`, for the page and for the rail: `question` is to draw in the page. */
export function useAccountChange(held: HeldSet, machine: string) {
	const { t } = useMessages(messages);
	const action = useAction(held);
	const [asking, setAsking] = useState<{ readonly question: string; readonly change: AccountChange }>();
	const [note, setNote] = useState("");
	const ask = async (change: AccountChange) => {
		setNote("");
		if (change.from === change.to) return;
		const result = await action.run((ctx) => held.plain.askAccount(change, ctx));
		if (result.kind === "done") setAsking({ question: result.value, change });
	};
	const change = async (question: string) => {
		const result = await action.run((ctx) => held.plain.changeAccount({ question }, ctx));
		if (result.kind === "failed") return setNote(t("accountUnknown"));
		if (result.kind !== "done") return;
		const { value } = result;
		setNote(
			value.kind === "done"
				? ""
				: value.kind === "unknown"
					? t("accountUnknown")
					: t("accountRefusal", value.why, value.detail),
		);
	};
	return {
		pending: action.pending,
		/** Why the last change did not happen, or `undefined`. */
		note: note || undefined,
		/** Asks whether the account `to` of a family is to be the active one. */
		ask: ({ family, active }: Account, to: string) => void ask({ machine, family, from: active, to }),
		question:
			asking === undefined ? null : (
				<ConfirmSheet
					act={t("accountUse")}
					danger={false}
					data={{ "data-hc-roles-account-confirm": asking.question, "data-tenant-page": "" }}
					onClose={() => setAsking(undefined)}
					onConfirm={() => change(asking.question)}
					text={t("accountText", asking.change.family, asking.change.from, asking.change.machine)}
					title={t("accountTitle", asking.change.family, asking.change.to)}
				/>
			),
	};
}

/** The accounts of `machine`. */
export function AccountsPart({
	accounts,
	held,
	machine,
}: {
	readonly accounts: readonly Account[];
	readonly held: HeldSet;
	readonly machine: string;
}) {
	const { t } = useMessages(messages);
	const change = useAccountChange(held, machine);
	if (accounts.length === 0) return null;
	return (
		<section data-hc-roles-accounts={machine} data-tenant-card="">
			<div className={styles.role}>
				<RowHeading>{machine === "" ? t("accounts") : t("accountsOf", machine)}</RowHeading>
				<RowList data={{ "data-tenant-list": "" }}>
					{accounts.map((one) => (
						<PickRow
							data={{ "data-hc-roles-account": `${one.family}/${one.active}` }}
							key={one.family}
							label={one.family}
							onPick={change.pending ? undefined : (to) => change.ask(one, to)}
							options={one.accounts.map((account) => ({ value: account, label: t("account", account) }))}
							placeholder={t("account", one.active)}
							value={one.active}
						/>
					))}
					<RowNote>{t("accountsWhat")}</RowNote>
				</RowList>
				<ErrorLine text={change.note} />
			</div>
			{change.question}
		</section>
	);
}
