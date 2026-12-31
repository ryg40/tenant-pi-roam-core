// The note rendered as Markdown to read, and the menu that switches between its source and this. The menu and its words
// are those of Pi's Files for a Markdown file.

import {
	imageLinks,
	Markdown,
	type MarkdownComponents,
	type MarkdownListItemProps,
	markdownComponents,
} from "@earendil-works/elanor-markdown/react";
import { Button, Field } from "@earendil-works/elanor-react";
import { CheckIcon, ExpandMoreIcon, Menu, useMessages, usePopup } from "@earendil-works/pi-roam/v1/web";
import { messages } from "./messages.ts";
import styles from "./notes.module.css";

/** `text` rendered, in a scroller of its own that takes the keyboard. It changes nothing in the note. */
export function NoteReader({ text, label }: { readonly text: string; readonly label: string }) {
	const { t } = useMessages(messages);
	return (
		// biome-ignore lint/a11y/noNoninteractiveTabindex: a scroller must take the keyboard
		<section aria-label={label} className={styles.reader} tabIndex={0}>
			<div className={styles.rendered}>
				{text.trim() === "" ? (
					<p className={styles.quiet}>{t("emptyNote")}</p>
				) : (
					// Agents write notes too: HTML that loads or runs something is text, and a picture is a link.
					<Markdown components={READING} text={text} />
				)}
			</div>
		</section>
	);
}

/** Elanor's list item with its task box disabled: a tick made here would not be saved. The field adds no element. */
function ReadingListItem(props: MarkdownListItemProps) {
	return <Field.Root disabled render={() => <markdownComponents.listItem {...props} />} />;
}

const READING: Partial<MarkdownComponents> = { ...imageLinks, listItem: ReadingListItem };

/** The menu "Show as": the note's source, or the note rendered. Back closes it (`usePopup`). */
export function ShowAsMenu({
	rendered,
	onChoose,
}: {
	readonly rendered: boolean;
	readonly onChoose: (rendered: boolean) => void;
}) {
	const { t } = useMessages(messages);
	const popup = usePopup();
	const shown = t(rendered ? "rendered" : "source");
	return (
		<Menu.Root popup={popup}>
			<Menu.Trigger
				render={
					<Button
						aria-label={t("showAsNow", shown)}
						density="compact"
						hierarchy="tertiary"
						iconEnd={<ExpandMoreIcon />}
					/>
				}
			>
				{shown}
			</Menu.Trigger>
			<Menu.Portal>
				<Menu.Positioner align="end" sideOffset={4}>
					<Menu.Popup>
						<Menu.Group>
							<Menu.GroupLabel>{t("showAs")}</Menu.GroupLabel>
							{([false, true] as const).map((each) => (
								<Menu.Item
									aria-checked={each === rendered}
									icon={each === rendered ? <CheckIcon /> : <span />}
									key={String(each)}
									onClick={() => onChoose(each)}
									role="menuitemradio"
								>
									{t(each ? "rendered" : "source")}
								</Menu.Item>
							))}
						</Menu.Group>
					</Menu.Popup>
				</Menu.Positioner>
			</Menu.Portal>
		</Menu.Root>
	);
}
