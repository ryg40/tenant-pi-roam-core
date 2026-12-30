// Holds the desk for what the page or the panel shows, with the states in which there is nothing to show.

import { Notice } from "@earendil-works/elanor-react";
import { ErrorLine, NotAvailable, useMe, useMessages } from "@earendil-works/pi-roam/v1/web";
import type { ReactNode } from "react";
import { type HeldDesk, useDesk, useOnline, useOwner } from "./hold.ts";
import { messages } from "./messages.ts";

/** `children` with the desk held, for an owner. A lost connection says that all is old. */
export function WithDesk({ children }: { readonly children: (held: HeldDesk) => ReactNode }) {
	const me = useMe();
	const owner = useOwner();
	const online = useOnline();
	const hold = useDesk();
	const { t } = useMessages(messages);
	if (me === undefined) return null;
	if (!owner || hold.kind === "unavailable") return <NotAvailable />;
	if (hold.kind === "failed") return <ErrorLine text={hold.error} />;
	if (hold.kind === "loading") return null;
	return (
		<>
			{online ? null : (
				<Notice.Root data-jira-offline="" semantic="warning">
					<Notice.Icon />
					<Notice.Title>{t("offlineOld")}</Notice.Title>
				</Notice.Root>
			)}
			{children(hold.held)}
		</>
	);
}
