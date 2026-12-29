// Floating status over a terminal screen for clipboard writes: a brief "Copied" sign with no layout shift, or a short
// notice with retry and close buttons when the browser refuses the clipboard. It has Copy while nothing copied the
// selected output yet: a finger selected it (the browser's own Copy menu goes as the rows under it are drawn anew), or
// copying on select is off.

import { Button } from "@earendil-works/elanor-react";
import { useMessages } from "@earendil-works/pi-roam/v1/web";
import type { CopyStatus } from "./clipboard-write.ts";
import { messages } from "./messages.ts";
import overlays from "./terminal-overlays.module.css";

/** Shows transient "Copied" feedback, a clipboard-refusal notice, or Copy (`offers`) over the terminal screen. */
export function CopyStrip({
	status,
	offers,
	avoidTop,
	onCopy,
	onRetry,
	onDismiss,
}: {
	readonly status: CopyStatus;
	readonly offers: boolean;
	readonly avoidTop: boolean;
	readonly onCopy: () => void;
	readonly onRetry: () => void;
	readonly onDismiss: () => void;
}) {
	const { t } = useMessages(messages);
	const isRefused = status.kind === "refused";
	const copy = (
		<Button
			data-terminal-copy={isRefused ? undefined : ""}
			data-terminal-copy-retry={isRefused ? "" : undefined}
			density="compact"
			hierarchy="secondary"
			onClick={isRefused ? onRetry : onCopy}
			onPointerDown={(event) => event.preventDefault()}
		>
			{t("copy")}
		</Button>
	);
	if (!isRefused) {
		if (status.kind === "none" && !offers) return null;
		return (
			<output className={overlays.strip} data-copy="" data-top={avoidTop ? undefined : ""}>
				{status.kind === "none" ? null : (
					<span className={overlays.copied} data-terminal-copied="">
						{t("copied")}
					</span>
				)}
				{offers ? copy : null}
			</output>
		);
	}
	return (
		<output className={overlays.strip} data-terminal-copy-note="refused">
			<span className={overlays.stripWords}>{t("copyRefused")}</span>
			<span className={overlays.stripKeys}>
				{copy}
				<Button
					density="compact"
					hierarchy="tertiary"
					onClick={onDismiss}
					onPointerDown={(event) => event.preventDefault()}
				>
					{t("linkClose")}
				</Button>
			</span>
		</output>
	);
}
