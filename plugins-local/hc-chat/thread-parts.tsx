// Two parts that the rows and the foot of a chat share: a warning, and the button that reads again.

import { ErrorLine, useAction, useMessages } from "@earendil-works/pi-roam/v1/web";
import footStyles from "./foot.module.css";
import look from "./look.module.css";
import { messages } from "./messages.ts";
import type { HeldThread } from "./row-view.tsx";
import styles from "./thread-view.module.css";

/** Reads the chat or the screen again. It asks the bridge, never the agent. */
export function Again({ plain }: { readonly plain: HeldThread["plain"] }) {
	const action = useAction(plain);
	const { t } = useMessages(messages);
	return (
		<div className={styles.again}>
			<button
				className={look.button}
				data-hc-again=""
				disabled={action.pending}
				onClick={() => void action.run((ctx) => plain.again(ctx))}
				type="button"
			>
				{t("again")}
			</button>
			<ErrorLine text={action.error} />
		</div>
	);
}

/** A warning line styled as servr's `.q-status[data-tone="warn"]`. */
export function Warning({ title }: { readonly title: string }) {
	return (
		<output className={footStyles.status} data-tone="warn">
			{title}
		</output>
	);
}
