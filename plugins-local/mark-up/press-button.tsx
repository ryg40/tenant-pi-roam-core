// A button of the editor: its shape, its word and its key.

import { Button, type ButtonProps } from "@earendil-works/elanor-react";
import { useMessages } from "@earendil-works/pi-roam/v1/web";
import styles from "./editor.module.css";
import { PressIcon } from "./icons.tsx";
import { keyOf, type Press } from "./keys.ts";
import { messages } from "./messages.ts";

/** The presses that have a button. */
export type ButtonPress = Exclude<Press, "rectangle" | "next">;

export function PressButton({
	press,
	onPress,
	...props
}: { readonly press: ButtonPress; readonly onPress: (press: ButtonPress) => void } & Omit<ButtonProps, "onClick">) {
	const { t } = useMessages(messages);
	const { text, aria } = keyOf(press);
	return (
		<Button
			aria-keyshortcuts={aria}
			className={styles.button}
			data-press={press}
			density="compact"
			hierarchy="secondary"
			iconStart={<PressIcon press={press} />}
			{...props}
			onClick={() => onPress(press)}
		>
			{t(press)}
			<span aria-hidden="true" className={styles.key}>
				{text}
			</span>
		</Button>
	);
}
