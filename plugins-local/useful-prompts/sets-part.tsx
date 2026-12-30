// "Go well together": the sets of entries, each a button that selects exactly its members.

import { useMessages } from "@earendil-works/pi-roam/v1/web";
import { useId, useState } from "react";
import { type PromptSet, shortName } from "./library.ts";
import { messages } from "./messages.ts";
import styles from "./sets-part.module.css";

type SetsProps = {
	readonly sets: readonly PromptSet[];
	readonly titleOf: (name: string) => string;
	readonly onPick: (set: PromptSet) => void;
};

/** All sets, below a heading that folds them. `isHidden`: it does not show, and stays open or folded as the person left it. */
export function AllSets({
	isOpenAtFirst,
	isHidden,
	...props
}: SetsProps & { readonly isOpenAtFirst: boolean; readonly isHidden: boolean }) {
	const { t } = useMessages(messages);
	const [open] = useState(isOpenAtFirst);
	return (
		<details className={styles.part} data-prompts-sets="all" hidden={isHidden} open={open}>
			<summary>{t("goWellTogether")}</summary>
			<SetButtons {...props} />
		</details>
	);
}

/** The sets that fit the words of the search. */
export function FoundSets(props: SetsProps) {
	const { t } = useMessages(messages);
	const heading = useId();
	return (
		<section aria-labelledby={heading} className={styles.part} data-prompts-sets="found">
			<span id={heading}>{t("goWellTogether")}</span>
			<SetButtons {...props} />
		</section>
	);
}

function SetButtons({ sets, titleOf, onPick }: SetsProps) {
	const { t } = useMessages(messages);
	return (
		<div className={styles.sets}>
			{sets.map((set) => (
				<button
					data-prompts-set={set.title}
					key={set.title}
					onClick={() => onPick(set)}
					title={t("setTip", { when: set.when, names: set.names.map((name) => shortName(titleOf(name))) })}
					type="button"
				>
					{set.title}
				</button>
			))}
		</div>
	);
}
