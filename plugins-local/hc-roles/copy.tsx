// The two texts of a preview for the clipboard, as in Herdr: "Copy All" and "Copy Subagents". `paste.ts` reads both.

import { Button } from "@earendil-works/elanor-react";
import { TextRow, useMessages } from "@earendil-works/pi-roam/v1/web";
import { useEffect, useState } from "react";
import { messages } from "./messages.ts";
import type { Preview } from "./own.ts";
import styles from "./roles.module.css";

/** How long a button says "Copied". */
const COPIED_MS = 2_000;

type CopyProps = { readonly preview: Preview | undefined };

/** The handoff command. An agent takes the words after it as a note, so the owner can write on after the space. */
export function CopyAll({ preview }: CopyProps) {
	const { t } = useMessages(messages);
	const command = preview?.handoffCommand;
	return <Copy hook="all" label={t("copyAll")} text={command ? `${command} ` : undefined} />;
}

/** The line with the models of the other roles. */
export function CopySubagents({ preview }: CopyProps) {
	const { t } = useMessages(messages);
	return <Copy hook="subagents" label={t("copySubagents")} text={preview?.roleModelsText ?? undefined} />;
}

/** A button that copies `text`; off without one. A page without TLS has no clipboard and shows the text instead. */
function Copy({
	hook,
	label,
	text,
}: {
	readonly hook: string;
	readonly label: string;
	readonly text: string | undefined;
}) {
	const { t } = useMessages(messages);
	const [copied, setCopied] = useState<{ readonly text: string; readonly done: boolean }>();
	const now = copied?.text === text ? copied : undefined;
	useEffect(() => {
		if (!copied?.done) return;
		const timer = setTimeout(() => setCopied(undefined), COPIED_MS);
		return () => clearTimeout(timer);
	}, [copied]);
	const copy = async () => {
		if (text === undefined) return;
		const done = await (navigator.clipboard?.writeText(text) ?? Promise.reject(new Error("no clipboard"))).then(
			() => true,
			() => false,
		);
		setCopied({ text, done });
	};
	return (
		<>
			<Button data-hc-roles-copy={hook} disabled={text === undefined} hierarchy="secondary" onClick={copy}>
				{now?.done ? t("copied") : label}
			</Button>
			{now === undefined || now.done ? null : (
				<div className={styles.uncopied}>
					<p className={styles.quiet}>{t("noClipboard")}</p>
					<TextRow empty="" text={now.text} whole />
				</div>
			)}
		</>
	);
}
