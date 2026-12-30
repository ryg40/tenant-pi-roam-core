// An HTML document in its closed frame, with its scripts.

import { Button } from "@earendil-works/elanor-react";
import { useAction, useMessages } from "@earendil-works/pi-roam/v1/web";
import { type ReactNode, useEffect, useEffectEvent, useRef, useState } from "react";
import styles from "./docsite.module.css";
import type { HeldDocs } from "./hold.ts";
import { messages } from "./messages.ts";
import type { ContentRead } from "./own.ts";
import type { DocumentAt } from "./route.ts";
import { Empty } from "./states.tsx";

/** The document `shown`, mounted anew for each version of its file. */
export function HtmlDocument({
	held,
	shown: { repository, path },
	read: { beside },
}: {
	readonly held: HeldDocs;
	readonly shown: DocumentAt;
	readonly read: Extract<ContentRead, { kind: "html" }>;
}) {
	const { t } = useMessages(messages);
	const { overlap } = useAction(held);
	const [url, setUrl] = useState<string>();
	const [problem, setProblem] = useState<string>();
	const last = useRef(0);
	const load = useEffectEvent(async () => {
		const mine = ++last.current;
		const result = await overlap((ctx) => held.plain.frame({ repository, path }, ctx));
		if (mine !== last.current) return;
		const answer = result.kind === "done" ? result.value : undefined;
		setProblem(result.kind === "done" ? (answer?.kind === "not" ? t("why", answer.why) : undefined) : result.error);
		setUrl(answer?.kind === "frame" ? answer.url : undefined);
	});
	useEffect(() => {
		void load();
		return () => {
			last.current++;
		};
	}, []);
	const again = (
		<Button data-docsite-again="" onClick={() => void load()}>
			{t("again")}
		</Button>
	);
	return (
		<>
			{beside ? <p className={styles.note}>{t("beside")}</p> : null}
			{problem === undefined ? null : (
				<Empty action={again} title={t("notRead")}>
					{problem}
				</Empty>
			)}
			{url === undefined ? null : <Frame again={again} key={url} url={url} />}
		</>
	);
}

/**
 * The frame at an address that is good for one load. A second load is a document that left itself, or a frame that
 * moved, and neither has content: only the reader asks again, as one that always leaves would else be read without end.
 */
function Frame({ url, again }: { readonly url: string; readonly again: ReactNode }) {
	const { t } = useMessages(messages);
	const once = useRef(false);
	const [left, setLeft] = useState(false);
	if (left) return <Empty action={again} title={t("left")} />;
	return (
		<iframe
			className={styles.frame}
			data-docsite-frame=""
			onLoad={() => {
				if (once.current) setLeft(true);
				once.current = true;
			}}
			referrerPolicy="no-referrer"
			// The route's policy closes it too; the attribute keeps it so should a proxy drop the header.
			sandbox="allow-scripts allow-popups allow-popups-to-escape-sandbox"
			src={url}
			title={t("frame")}
		/>
	);
}
