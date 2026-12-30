// A text that the browser gave no clipboard for, in a field of its own: exactly what the button would have copied.

import { useMessages } from "@earendil-works/pi-roam/v1/web";
import { useEffect, useRef } from "react";
import styles from "./finder.module.css";
import { messages } from "./messages.ts";
import type { Copied } from "./use-copy.ts";

/** The text, selected for the keys of the person. */
export function RefusedText({ refusal }: { readonly refusal: Extract<Copied, { readonly kind: "refused" }> }) {
	const { t } = useMessages(messages);
	const field = useRef<HTMLTextAreaElement>(null);
	// biome-ignore lint/correctness/useExhaustiveDependencies: each refusal selects its text, also the same text again.
	useEffect(() => {
		field.current?.focus();
		field.current?.select();
	}, [refusal]);
	return (
		<>
			<p className={styles.refused} role="alert">
				{t("noClipboard")}
			</p>
			<textarea
				aria-label={t("toCopy")}
				className={styles.text}
				data-kind="concept"
				data-prompts-refused=""
				readOnly
				ref={field}
				value={refusal.text}
			/>
		</>
	);
}
