// The button that puts a text into the message box of a chat: in a row, and in the bar of the selected entries.

import { Button, IconButton } from "@earendil-works/elanor-react";
import { ForumIcon, useMessages, useNarrowViewport } from "@earendil-works/pi-roam/v1/web";
import styles from "./finder.module.css";
import { messages } from "./messages.ts";

/** The button: with its words where there is room, else its icon. Its tooltip has the name of the chat. */
export function PutButton({
	name,
	chat,
	marker,
	place,
	isPutting,
	onPut,
}: {
	/** What it says to a screen reader. */
	readonly name: string;
	readonly chat: string | undefined;
	/** The value of its `data-prompts-put`. */
	readonly marker: string;
	readonly place: "page" | "rail";
	/** Whether the chat did not answer yet to the last text: no button takes a press until then. */
	readonly isPutting: boolean;
	readonly onPut: () => void;
}) {
	const { t } = useMessages(messages);
	const narrow = useNarrowViewport();
	const button = {
		"aria-label": name,
		className: styles.put,
		"data-prompts-put": marker,
		density: "compact",
		disabled: isPutting,
		// The focus stays here meanwhile.
		focusableWhenDisabled: true,
		hierarchy: "secondary",
		onClick: onPut,
		title: t("putIn", chat),
	} as const;
	return place === "rail" || narrow ? (
		<IconButton {...button}>
			<ForumIcon />
		</IconButton>
	) : (
		<Button {...button}>{t("put")}</Button>
	);
}
