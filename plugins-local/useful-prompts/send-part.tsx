// "Send to <space>": the text as one message to a coordinator, with the plugin `tenant.hc-chat`.

import { Button } from "@earendil-works/elanor-react";
import { useComponent, useMessages, usePageSlot } from "@earendil-works/pi-roam/v1/web";
import styles from "./builder.module.css";
import { ToCoordinator, type ToCoordinators } from "./coordinator-contract.ts";
import { type LastSend, LastSendSlot, SendTo } from "./hold.ts";
import { messages } from "./messages.ts";

/** The button, and with more than one coordinator the choice beside it; nothing without one. */
export function SendPart({ text }: { readonly text: string }) {
	const To = useComponent(ToCoordinator);
	if (To === undefined) return null;
	return <To>{(to) => (to === undefined || to.all.length === 0 ? null : <Send text={text} to={to} />)}</To>;
}

function Send({ text, to: { all, usual, send } }: { readonly text: string; readonly to: ToCoordinators }) {
	const { t } = useMessages(messages);
	const [chosen, setChosen] = usePageSlot(SendTo);
	const [last, setLast] = usePageSlot(LastSendSlot);
	const target =
		all.find(({ address }) => address === chosen) ??
		all.find(({ address }) => address === usual) ??
		(all.length === 1 ? all[0] : undefined);
	/** One at a time, and a text that went there does not go there again. */
	const isResting =
		last !== null &&
		(last.said === null || (last.said.kind === "sent" && last.address === target?.address && last.text === text));
	return (
		<>
			<Button
				data-prompts-send=""
				density="compact"
				disabled={target === undefined || target.shut !== undefined || isResting}
				focusableWhenDisabled
				hierarchy="primary"
				onClick={() => {
					if (target === undefined) return;
					const message = { address: target.address, text };
					setLast({ ...message, said: null });
					send(target.address, text, (its) => setLast({ ...message, said: its }));
				}}
			>
				{target === undefined ? t("send") : t("sendTo", target.space)}
			</Button>
			{all.length < 2 ? null : (
				<select
					aria-label={t("sendWhere")}
					className={styles.where}
					data-prompts-send-where=""
					onChange={({ currentTarget }) => setChosen(currentTarget.value)}
					value={target?.address ?? ""}
				>
					{target === undefined ? <option value="">{t("sendChoose")}</option> : null}
					{all.map(({ address, space, name }) => (
						<option key={address} value={address}>
							{`${space} (${name})`}
						</option>
					))}
				</select>
			)}
			{target?.shut === undefined || last?.said === null ? null : <p className={styles.shut}>{target.shut}</p>}
		</>
	);
}

/** What came of the last press on the button: until the next one, also while there is no button. `text`: what stands there now. */
export function SentLine({ text }: { readonly text: string }) {
	const { t } = useMessages(messages);
	const [last] = usePageSlot(LastSendSlot);
	return (
		<output className={styles.sent} data-prompts-sent={last?.said?.kind}>
			{last === null ? null : wordsOf(last)}
		</output>
	);

	function wordsOf({ said, text: its }: LastSend): string {
		if (said === null) return t("sending");
		return its === text ? said.words : t("saidBefore", said.words);
	}
}
