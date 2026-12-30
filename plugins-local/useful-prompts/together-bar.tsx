// The bar below the list of the rail while entries are selected: how many, their texts together, and what goes well with them.

import { Button } from "@earendil-works/elanor-react";
import { useMessages } from "@earendil-works/pi-roam/v1/web";
import { useRef } from "react";
import type { BoxOfChat, PutSaid } from "./chat-contract.ts";
import styles from "./finder.module.css";
import { GoesWell } from "./goes-well.tsx";
import type { Entry } from "./library.ts";
import { messages } from "./messages.ts";
import { PutButton } from "./put-button.tsx";
import { RefusedText } from "./refused-text.tsx";
import type { Copied } from "./use-copy.ts";

/** The bar. `copied`: the last copy, when it was of these entries. `put`: what the chat said to their text. */
export function TogetherBar({
	count,
	box,
	copied,
	put,
	isPutting,
	offered,
	onCopy,
	onPut,
	onClear,
	onAdd,
}: {
	readonly count: number;
	readonly box: BoxOfChat | undefined;
	readonly copied: Copied | undefined;
	readonly put: { readonly said: PutSaid | undefined } | undefined;
	readonly isPutting: boolean;
	readonly offered: readonly Entry[];
	readonly onCopy: () => void;
	readonly onPut: (box: BoxOfChat) => void;
	readonly onClear: () => void;
	readonly onAdd: (name: string) => void;
}) {
	const { t } = useMessages(messages);
	const copy = useRef<HTMLButtonElement>(null);
	return (
		<section aria-label={t("together")} className={styles.bar} data-prompts-bar={count}>
			{copied?.kind === "refused" ? <RefusedText refusal={copied} /> : null}
			<div className={styles.acts}>
				<output className={styles.count}>{t("selected", count)}</output>
				<Button data-prompts-copy-together="" density="compact" onClick={onCopy} ref={copy}>
					{copied?.kind === "done" ? t("copied") : t("copyTogether")}
				</Button>
				{box === undefined ? null : (
					<PutButton
						chat={box.chat}
						isPutting={isPutting}
						marker="together"
						name={t("putTogether", box.chat)}
						onPut={() => onPut(box)}
						place="rail"
					/>
				)}
				<Button
					aria-label={t("clearSelectionName")}
					data-prompts-clear-selection=""
					density="compact"
					hierarchy="tertiary"
					onClick={onClear}
				>
					{t("clearSelection")}
				</Button>
			</div>
			{put === undefined ? null : (
				<p className={styles.said} data-prompts-said={put.said?.isIn}>
					{put.said?.words ?? t("asking")}
				</p>
			)}
			<GoesWell
				offered={offered}
				onAdd={(name) => {
					onAdd(name);
					copy.current?.focus();
				}}
			/>
		</section>
	);
}
