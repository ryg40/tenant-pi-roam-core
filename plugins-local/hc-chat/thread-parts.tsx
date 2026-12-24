// Two parts that the rows and the foot of a chat share: a warning, and the button that reads again.

import { Button, Notice } from "@earendil-works/elanor-react";
import { ErrorLine, useAction, useMessages } from "@earendil-works/pi-roam/v1/web";
import { messages } from "./messages.ts";
import type { HeldThread } from "./row-view.tsx";
import styles from "./thread-view.module.css";

/** Reads the chat or the screen again. It asks the bridge, never the agent. */
export function Again({ held }: { readonly held: HeldThread }) {
	const action = useAction(held);
	const { t } = useMessages(messages);
	return (
		<div className={styles.again}>
			<Button
				data-hc-again=""
				hierarchy="secondary"
				onClick={() => action.run((ctx) => held.plain.again(ctx))}
				pending={action.pending}
			>
				{t("again")}
			</Button>
			<ErrorLine text={action.error} />
		</div>
	);
}

/** A warning in one line. */
export function Warning({ title }: { readonly title: string }) {
	return (
		<Notice.Root semantic="warning">
			<Notice.Icon />
			<Notice.Title>{title}</Notice.Title>
		</Notice.Root>
	);
}
