// One group of pages, "Live" or "Preview": its heading and its entries, in the bar, in ⋯ and in "Pages". The entries are
// the plugins' own; they show their name inside `[data-tenant-bar-group]`, and the look of it is here.

import { useMessages } from "@earendil-works/pi-roam/v1/web";
import type { TitleBarEntry } from "@earendil-works/pi-roam/v1/web/chrome";
import { Fragment } from "react";
import type { GroupName } from "./entries.ts";
import styles from "./group.module.css";
import { messages } from "./messages.ts";

/** One group and the entries that are there for it. */
export type EntryGroup = { readonly name: GroupName; readonly entries: readonly TitleBarEntry[] };

/** The group's heading, then its entries in their order. */
export function Group({ name, entries }: EntryGroup) {
	const { t } = useMessages(messages);
	return (
		// biome-ignore lint/a11y/useSemanticElements: a fieldset is for the controls of a form, and these are links.
		<div aria-label={t(name)} className={styles.group} data-tenant-bar-group={name} role="group">
			<span aria-hidden="true" className={styles.heading}>
				{t(name)}
			</span>
			{entries.map(({ id, node }) => (
				<Fragment key={id}>{node}</Fragment>
			))}
		</div>
	);
}
