// Holds the memories for what the page or the panel shows, with the states in which there is nothing to show.

import { ErrorLine, type Held, NotAvailable, useHeld, useMe, useMessages } from "@earendil-works/pi-roam/v1/web";
import type { ReactNode } from "react";
import { useAsked } from "./ask.ts";
import { useOnline, useOwner } from "./hold.ts";
import styles from "./memory.module.css";
import { messages } from "./messages.ts";
import { Memories } from "./own.ts";
import { Empty } from "./states.tsx";

type Member = "catalogue" | "server";

type Props<R extends readonly Member[]> = {
	/** The members that `children` read. */
	readonly read: R;
	readonly children: (held: Held<typeof Memories, R>) => ReactNode;
};

/** `children` with the memories held, for an owner with a connection to Pi; nothing is asked for anyone else. */
export function WithMemories<const R extends readonly Member[]>({ read, children }: Props<R>) {
	const me = useMe();
	const owner = useOwner();
	if (me === undefined) return null;
	return owner ? <Holding read={read}>{children}</Holding> : <NotAvailable />;
}

function Holding<const R extends readonly Member[]>({ read, children }: Props<R>) {
	const hold = useHeld(Memories, {}, read);
	switch (hold.kind) {
		case "loading":
			return null;
		case "unavailable":
			return <NotAvailable />;
		case "failed":
			return <ErrorLine text={hold.error} />;
		case "ready":
			return <Opened held={hold.held}>{children}</Opened>;
	}
}

/**
 * `children` after the reads of a page that opens began. A lost connection hides them and keeps them mounted: what they
 * asked for stays, and nothing is asked again when it returns.
 */
function Opened<const R extends readonly Member[]>({
	held,
	children,
}: {
	readonly held: Held<typeof Memories, R>;
	readonly children: Props<R>["children"];
}) {
	const online = useOnline();
	const { t } = useMessages(messages);
	const { asked } = useAsked(held, (ctx) => held.plain.begin(ctx));
	return (
		<>
			{online ? null : <Empty title={t("offline")} />}
			{asked.kind === "asking" ? null : (
				<div className={online ? styles.held : undefined} hidden={!online}>
					{children(held)}
				</div>
			)}
		</>
	);
}
