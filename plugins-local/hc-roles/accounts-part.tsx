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
import type { HeldModels } from "./hold.ts";
import { messages } from "./messages.ts";
import type { Account, AccountChange } from "./own.ts";
import styles from "./roles.module.css";

/** The accounts of `machine`. */
export function AccountsPart({
	accounts,
	held,
	machine,
}: {
	readonly accounts: readonly Account[];
	readonly held: HeldModels;
	readonly machine: string;
}) {
	const { t } = useMessages(messages);
	const action = useAction(held);
	const [asking, setAsking] = useState<{ readonly question: string; readonly change: AccountChange }>();
	const [note, setNote] = useState("");
	if (accounts.length === 0) return null;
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
	return (
		<section className={styles.role} data-hc-roles-accounts={machine}>
			<RowHeading>{machine === "" ? t("accounts") : t("accountsOf", machine)}</RowHeading>
			<RowList>
				{accounts.map(({ family, active, accounts: known }) => (
					<PickRow
						data={{ "data-hc-roles-account": `${family}/${active}` }}
						key={family}
						label={family}
						onPick={action.pending ? undefined : (to) => ask({ machine, family, from: active, to })}
						options={known.map((account) => ({ value: account, label: t("account", account) }))}
						placeholder={t("account", active)}
						value={active}
					/>
				))}
				<RowNote>{t("accountsWhat")}</RowNote>
			</RowList>
			<ErrorLine text={note || undefined} />
			{asking === undefined ? null : (
				<ConfirmSheet
					act={t("accountUse")}
					danger={false}
					data={{ "data-hc-roles-account-confirm": asking.question }}
					onClose={() => setAsking(undefined)}
					onConfirm={() => change(asking.question)}
					text={t("accountText", asking.change.family, asking.change.from, asking.change.machine)}
					title={t("accountTitle", asking.change.family, asking.change.to)}
				/>
			)}
		</section>
	);
}
