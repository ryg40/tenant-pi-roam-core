// Floating status over a terminal screen for clipboard writes: a brief "Copied" sign with no layout shift, or a short
// notice with retry and close buttons when the browser refuses the clipboard. Twin of the copy overlay in
// plugins-local/hc-terminal/terminal-view.tsx.

import { Button } from "@earendil-works/elanor-react";
import { useMessages } from "@earendil-works/pi-roam/v1/web";
import { messages } from "./messages.ts";
import type { CopyStatus } from "./selection-copy.ts";
import overlays from "./terminal-overlays.module.css";

/** Shows transient "Copied" feedback or a clipboard-refusal notice over the terminal screen. */
export function CopyStrip({
	status,
	avoidTop,
	onRetry,
	onDismiss,
}: {
	readonly status: CopyStatus;
	readonly avoidTop: boolean;
	readonly onRetry: () => void;
	readonly onDismiss: () => void;
}) {
	const { t } = useMessages(messages);
	if (status.kind === "none") return null;
	if (status.kind === "copied") {
		return (
			<output className={overlays.strip} data-copy="" data-top={avoidTop ? undefined : ""}>
				<span className={overlays.copied} data-terminal-copied="">
					{t("copied")}
				</span>
			</output>
		);
	}
	return (
		<output className={overlays.strip} data-terminal-copy-note="refused">
			<span className={overlays.stripWords}>{t("copyRefused")}</span>
			<span className={overlays.stripKeys}>
				<Button
					data-terminal-copy-retry=""
					density="compact"
					hierarchy="secondary"
					onClick={onRetry}
					onPointerDown={(event) => event.preventDefault()}
				>
					{t("copy")}
				</Button>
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
