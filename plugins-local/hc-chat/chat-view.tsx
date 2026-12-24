// The Chat page: the inbox beside the open thread, or one of the two on a narrow page.

import {
	type AppProps,
	NotAvailable,
	useLinks,
	useMe,
	useMessages,
	useNarrowViewport,
} from "@earendil-works/pi-roam/v1/web";
import { useLayoutEffect } from "react";
import styles from "./chat-view.module.css";
import { Empty } from "./empty.tsx";
import { useOwner } from "./hold.ts";
import { InboxView } from "./inbox-view.tsx";
import look from "./look.module.css";
import { messages } from "./messages.ts";
import { ThreadView } from "./thread-view.tsx";

/** Where a thing that is opened inside this app goes: to its own page. */
const DEFAULTS = { kind: "default" } as const;

/** The page. */
export function ChatView({ focus, route }: AppProps<string | null>) {
	const links = useLinks();
	const known = useMe() !== undefined;
	const owner = useOwner();
	const narrow = useNarrowViewport();
	const { t } = useMessages(messages);
	useLayoutEffect(() => {
		if (focus !== null) links.replace(focus, DEFAULTS);
	}, [focus, links]);
	if (focus !== null || !known) return null;
	if (!owner) return <NotAvailable />;
	const address = route.value;
	return (
		<div className={`${look.look} ${styles.page}`} data-hc-chat="">
			{narrow && address !== null ? null : <InboxView open={address} />}
			{address !== null ? (
				// A thread of its own for each address: nothing of one shows in another.
				<ThreadView address={address} key={address} narrow={narrow} />
			) : narrow ? null : (
				<div className={styles.nothing}>
					<Empty title={t("choose")}>{t("chooseWhat")}</Empty>
				</div>
			)}
		</div>
	);
}
