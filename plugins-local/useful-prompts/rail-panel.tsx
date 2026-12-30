// The block "Useful prompts" in the left rail of `tenant.hc-window`, which draws it by its name: the search and its list.
// Its heading folds it.

import {
	ExpandLessIcon,
	ExpandMoreIcon,
	useCommand,
	useCommandKeys,
	useMessages,
	usePageSlot,
} from "@earendil-works/pi-roam/v1/web";
import { useState } from "react";
import { FindPrompt } from "./commands.ts";
import { Finder } from "./finder.tsx";
import { BlockFold, useOwner } from "./hold.ts";
import { messages } from "./messages.ts";
import styles from "./rail-panel.module.css";

/** The block; nothing for a person who is not an owner. */
export function RailPanelView() {
	return useOwner() ? <Panel /> : null;
}

function Panel() {
	const [fold, setFold] = usePageSlot(BlockFold);
	const [focusAt, setFocusAt] = useState(0);
	const keys = useCommandKeys(FindPrompt);
	const { t } = useMessages(messages);
	const isOpen = fold === "open";
	useCommand(FindPrompt, () => {
		setFold("open");
		setFocusAt((now) => now + 1);
	});
	return (
		<section aria-label={t("title")} className={styles.panel} data-prompts-rail="">
			<h2 className={styles.title}>
				<button
					aria-expanded={isOpen}
					className={styles.fold}
					onClick={() => {
						setFocusAt(0);
						setFold(isOpen ? "folded" : "open");
					}}
					type="button"
				>
					<span>{t("title")}</span>
					{keys === null ? null : <kbd className={styles.keys}>{keys}</kbd>}
					{isOpen ? <ExpandMoreIcon /> : <ExpandLessIcon />}
				</button>
			</h2>
			{isOpen ? <Finder focusAt={focusAt} place="rail" /> : null}
		</section>
	);
}
