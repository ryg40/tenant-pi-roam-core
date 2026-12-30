// What a text names that is not in it, in a few words: a paste of it alone would send the agent to things that it does
// not have.

import { useMessages, WarningIcon } from "@earendil-works/pi-roam/v1/web";
import styles from "./finder.module.css";
import { type Copyable, shortName } from "./library.ts";
import { messages, type Words } from "./messages.ts";

/** How many names stand in the line. */
const NAMES = 3;

/** The line. The tooltip has all of it. */
export function NeedsLine({ of }: { readonly of: Copyable }) {
	const { t } = useMessages(messages);
	return (
		<span className={styles.needs} data-prompts-needs="" title={wordsOf(of, t, Number.POSITIVE_INFINITY)}>
			<WarningIcon />
			<span>{wordsOf(of, t, NAMES)}</span>
		</span>
	);
}

function wordsOf({ needs, fileCount }: Copyable, t: Words, most: number): string {
	const { prompts, skills, files, programs, cursor, subagents, unknown } = needs;
	const names = [...prompts, ...skills, ...files, ...unknown].map(shortName);
	const words = [
		...(fileCount > 0 ? [t("hasFiles", fileCount)] : []),
		...(names.length > 0
			? [t("names", { names: names.slice(0, most), more: Math.max(0, names.length - most) })]
			: []),
		...(cursor ? [t("cursor")] : []),
		...(subagents ? [t("subagents")] : []),
		...(programs.length > 0 ? [t("uses", programs)] : []),
	];
	return words.join(" · ");
}
