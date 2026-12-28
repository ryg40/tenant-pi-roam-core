// The actions of one machine: another name, and forget. Each sends the machine as it was when the sheet opened, and the
// server does nothing when it is no longer so.

import {
	ActionRow,
	ConfirmSheet,
	ErrorLine,
	InputRow,
	LanIcon,
	RowList,
	RowSheet,
	useAction,
	useMessages,
} from "@earendil-works/pi-roam/v1/web";
import { useState } from "react";
import type { HeldMachines } from "./hold.ts";
import { reachOf } from "./machines-view.tsx";
import { messages } from "./messages.ts";
import type { Changed, Machine } from "./own.ts";

/** The sheet of a machine's actions. */
export function MachineSheet({
	held,
	machine,
	onClose,
}: {
	readonly held: HeldMachines;
	readonly machine: Machine;
	readonly onClose: () => void;
}) {
	const { t } = useMessages(messages);
	const action = useAction(held);
	const { id, name, target } = machine;
	const shown = { id, name, target };
	const [newName, setNewName] = useState(name);
	const [refusal, setRefusal] = useState<string>();
	const [asked, setAsked] = useState(false);
	const wordsOf = (result: Changed) => (result.kind === "refused" ? t("refusal", result.why) : undefined);
	const rename = async (close: () => void) => {
		if (newName.trim() === name || action.pending) return;
		setRefusal(undefined);
		const result = await action.run((ctx) => held.plain.rename({ ...shown, newName: newName.trim() }, ctx));
		if (result.kind !== "done") return;
		const words = wordsOf(result.value);
		if (words === undefined) close();
		else setRefusal(words);
	};
	return (
		<>
			<RowSheet
				data={{ "data-hc-machine-actions": name, "data-tenant-page": "" }}
				Icon={LanIcon}
				line={reachOf(machine, t)}
				onClose={onClose}
				title={name}
			>
				{({ close }) => (
					<>
						<RowList data={{ "data-tenant-list": "" }}>
							<InputRow
								data={{ "data-hc-machine-rename": "" }}
								label={t("name")}
								onChange={(value) => setNewName(value.slice(0, 64))}
								onSubmit={() => void rename(close)}
								value={newName}
							/>
							{newName.trim() === name ? null : (
								<ActionRow
									data={{ "data-hc-machine-save": "" }}
									disabled={action.pending}
									label={t("save")}
									onChoose={() => void rename(close)}
								/>
							)}
							<ActionRow
								danger
								data={{ "data-hc-machine-forget": "" }}
								disabled={action.pending}
								label={t("forget")}
								onChoose={() => setAsked(true)}
							/>
						</RowList>
						<ErrorLine text={refusal ?? action.error} />
					</>
				)}
			</RowSheet>
			{asked ? (
				<ConfirmSheet
					act={t("forgetAct")}
					data={{ "data-hc-machine-confirm": name, "data-tenant-page": "" }}
					onClose={() => setAsked(false)}
					onConfirm={async (ctx) => {
						const words = wordsOf(await held.plain.forget(shown, ctx));
						// A throw keeps the question open, with the reason.
						if (words !== undefined) throw new Error(words);
						onClose();
					}}
					text={t("forgetText", name)}
					title={t("forgetTitle", name)}
				/>
			) : null}
		</>
	);
}
