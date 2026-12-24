// The Markdown of an agent. Its text is untrusted: raw HTML shows as text, a link goes only to a web or mail address,
// and a picture is a link to it, so nothing of another site loads by itself.

import { imageLinks, Markdown } from "@earendil-works/elanor-markdown/react";
import styles from "./answer.module.css";

/** An agent's Markdown. */
export function Answer({ text }: { readonly text: string }) {
	return (
		<div className={styles.answer}>
			<Markdown breaks components={imageLinks} text={text} />
		</div>
	);
}
