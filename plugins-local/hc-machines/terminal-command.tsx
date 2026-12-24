// A command that the owner runs in a terminal, because it can ask for a password, a code or a host key.

import { ButtonLink, CopyButton, InlineCode } from "@earendil-works/elanor-react";
import { useLinkHref, useMessages } from "@earendil-works/pi-roam/v1/web";
import { useStartPath } from "./hold.ts";
import styles from "./machines-view.module.css";
import { messages } from "./messages.ts";

/** The command, and the way to a terminal when `tenant.hc-start` is there. */
export function TerminalCommand({ command }: { readonly command: string }) {
	const start = useStartPath();
	const linkHref = useLinkHref();
	const { t } = useMessages(messages);
	return (
		<div className={styles.command} data-hc-machines-command="">
			<span>{t("run")}</span>
			<InlineCode className={styles.code}>{command}</InlineCode>
			<CopyButton aria-label={t("copy")} value={command} />
			{start === undefined ? null : (
				<ButtonLink data-hc-machines-start="" density="compact" hierarchy="tertiary" href={linkHref(start)}>
					{t("openTerminal")}
				</ButtonLink>
			)}
		</div>
	);
}
