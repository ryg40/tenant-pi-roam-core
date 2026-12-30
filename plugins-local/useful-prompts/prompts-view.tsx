// The page of the prompts: the same search and list as in the rail, with more room.

import { Container, Heading } from "@earendil-works/elanor-react";
import {
	type AppProps,
	NotAvailable,
	useCommand,
	useLinks,
	useMe,
	useMessages,
	useNarrowViewport,
} from "@earendil-works/pi-roam/v1/web";
import { useLayoutEffect, useState } from "react";
import { FindPrompt } from "./commands.ts";
import { Finder } from "./finder.tsx";
import { messages } from "./messages.ts";
import styles from "./prompts-view.module.css";

/** Where a thing that is opened inside this app goes: to its own page. */
const DEFAULTS = { kind: "default" } as const;

/** The page. */
export function PromptsView({ focus }: AppProps) {
	const links = useLinks();
	const me = useMe();
	// On a phone the keyboard would cover the list.
	const [focusAt, setFocusAt] = useState(useNarrowViewport() ? 0 : 1);
	const { t } = useMessages(messages);
	useCommand(FindPrompt, () => setFocusAt((now) => now + 1));
	useLayoutEffect(() => {
		if (focus !== null) links.replace(focus, DEFAULTS);
	}, [focus, links]);
	if (focus !== null) return null;
	if (me?.kind === "person" && !me.owner) return <NotAvailable />;
	return (
		<Container className={styles.page} data-prompts-page="" data-tenant-page="">
			<header className={styles.head} data-tenant-head="">
				<Heading level={1} size={3}>
					{t("title")}
				</Heading>
				<p className={styles.intro}>{t("intro")}</p>
			</header>
			<Finder focusAt={focusAt} place="page" />
		</Container>
	);
}
