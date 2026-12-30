// The button "Mark up" beside the picture of a message, its key, and the editor that it opens.

import { Button } from "@earendil-works/elanor-react";
import {
	type Command,
	DrawIcon,
	useCommand,
	useCommandKeys,
	useMessages,
	useSheet,
} from "@earendil-works/pi-roam/v1/web";
import type { ComponentProps } from "react";
import type { PictureTool } from "./contract.ts";
import styles from "./editor.module.css";
import { Editor } from "./editor.tsx";
import { messages } from "./messages.ts";
import { markUpPlugin } from "./plugin.ts";
import { useShown } from "./source.ts";

/** Opens the editor for the picture of the message box that has the focus. */
export const MarkUp: Command = {
	id: markUpPlugin.id("open"),
	title: messages.message("openWhat"),
	keys: ["ctrl+m"],
};

const EDITOR = "editor";

/** The tool for `picture`. Back closes the editor, as it closes each sheet. */
export function PictureToolView({ picture, onDone, onOpen, onClose }: ComponentProps<typeof PictureTool>) {
	const { t } = useMessages(messages);
	const keys = useCommandKeys(MarkUp);
	const shown = useShown(picture);
	const sheet = useSheet();
	const open = () => {
		onOpen();
		sheet.open(EDITOR, { ended: onClose });
	};
	useCommand(MarkUp, open);
	return (
		<>
			<Button
				aria-description={t("openWhat")}
				aria-haspopup="dialog"
				className={styles.open}
				data-mark-up-open=""
				density="compact"
				hierarchy="secondary"
				iconStart={<DrawIcon />}
				onClick={open}
			>
				{t("open")}
				{keys === null ? null : (
					<span aria-hidden="true" className={styles.key}>
						{keys}
					</span>
				)}
			</Button>
			{sheet.isOpen(EDITOR) ? (
				<Editor
					onClose={sheet.close}
					onDone={(marked, note) => {
						onDone(marked, note);
						sheet.close();
					}}
					picture={picture}
					shown={shown}
				/>
			) : null}
		</>
	);
}
