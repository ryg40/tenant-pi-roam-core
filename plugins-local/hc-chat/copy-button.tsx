// ServR's bevel copy button (`Copy.svelte`): copies text to the clipboard and reports the result briefly.

import { useMessages } from "@earendil-works/pi-roam/v1/web";
import { useEffect, useState } from "react";
import look from "./look.module.css";
import { messages } from "./messages.ts";
import { Icon } from "./sprite.tsx";

const COPIED_MS = 2_000;

/** A bevel button that copies `value`. `compact` shows the icon only (for rail row actions). */
export function CopyButton({
	value,
	label,
	compact = false,
	className,
	dataCopy,
}: {
	readonly value: string;
	readonly label: string;
	readonly compact?: boolean;
	readonly className?: string;
	readonly dataCopy?: boolean;
}) {
	const { t } = useMessages(messages);
	const [note, setNote] = useState<"done" | "failed">();
	useEffect(() => {
		if (note !== "done") return;
		const timer = setTimeout(() => setNote(undefined), COPIED_MS);
		return () => clearTimeout(timer);
	}, [note]);
	const copy = async () => {
		const { clipboard } = navigator as Partial<Navigator>;
		const ok = await (clipboard?.writeText(value) ?? Promise.reject(new Error("no clipboard"))).then(
			() => true,
			() => false,
		);
		setNote(ok ? "done" : "failed");
	};
	return (
		<>
			<button
				aria-label={label}
				className={className ? `${look.bevel} ${className}` : look.bevel}
				data-hc-copy={dataCopy ? "" : undefined}
				onClick={() => void copy()}
				title={label}
				type="button"
			>
				<Icon name="copy" size="small" />
				{compact ? null : label}
			</button>
			{note === undefined ? null : (
				<output className={look.copyNote}>{t(note === "done" ? "copied" : "copyFailed")}</output>
			)}
		</>
	);
}
