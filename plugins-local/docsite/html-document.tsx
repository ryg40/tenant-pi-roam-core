// An HTML document in its closed frame. It opens without its scripts, and they run after a press.

import { Button } from "@earendil-works/elanor-react";
import { useAction, useMessages } from "@earendil-works/pi-roam/v1/web";
import { type ReactNode, useEffect, useEffectEvent, useRef, useState } from "react";
import styles from "./docsite.module.css";
import type { HeldDocs } from "./hold.ts";
import { messages } from "./messages.ts";
import type { ContentRead, Scripts } from "./own.ts";
import type { DocumentAt } from "./route.ts";
import { Empty } from "./states.tsx";

type Loaded = { readonly url: string; readonly scripts: Scripts };

/** The document `shown`, mounted anew for each version of its file: a new version starts without its scripts. */
export function HtmlDocument({
	held,
	shown: { repository, path },
	read: { beside, scripts: hasScripts },
}: {
	readonly held: HeldDocs;
	readonly shown: DocumentAt;
	readonly read: Extract<ContentRead, { kind: "html" }>;
}) {
	const { t } = useMessages(messages);
	const { overlap } = useAction(held);
	const [loaded, setLoaded] = useState<Loaded>();
	const [problem, setProblem] = useState<string>();
	const last = useRef(0);
	const load = useEffectEvent(async (scripts: Scripts) => {
		const mine = ++last.current;
		const result = await overlap((ctx) => held.plain.frame({ repository, path, scripts }, ctx));
		if (mine !== last.current) return;
		const answer = result.kind === "done" ? result.value : undefined;
		setProblem(result.kind === "done" ? (answer?.kind === "not" ? t("why", answer.why) : undefined) : result.error);
		setLoaded(answer?.kind === "frame" ? { url: answer.url, scripts } : undefined);
	});
	const [wanted, setWanted] = useState<{ readonly scripts: Scripts }>({ scripts: "off" });
	useEffect(() => {
		void load(wanted.scripts);
		return () => {
			last.current++;
		};
	}, [wanted]);
	const again = (
		<Button data-docsite-again="" onClick={() => setWanted({ scripts: "off" })}>
			{t("again")}
		</Button>
	);
	return (
		<>
			{beside ? <p className={styles.note}>{t("beside")}</p> : null}
			{hasScripts && loaded?.scripts === "off" ? (
				<div className={styles.scripts}>
					<span>{t("scriptsOff")}</span>
					<Button data-docsite-scripts="" hierarchy="secondary" onClick={() => setWanted({ scripts: "on" })}>
						{t("runScripts")}
					</Button>
				</div>
			) : null}
			{problem === undefined ? null : (
				<Empty action={again} title={t("notRead")}>
					{problem}
				</Empty>
			)}
			{loaded === undefined ? null : <Frame again={again} key={loaded.url} loaded={loaded} />}
		</>
	);
}

/**
 * The frame at an address that is good for one load. A second load is a document that left itself, or a frame that
 * moved, and neither has content: only the reader asks again, as one that always leaves would else be read without end.
 */
function Frame({ loaded: { url, scripts }, again }: { readonly loaded: Loaded; readonly again: ReactNode }) {
	const { t } = useMessages(messages);
	const once = useRef(false);
	const [left, setLeft] = useState(false);
	if (left) return <Empty action={again} title={t("left")} />;
	return (
		<iframe
			className={styles.frame}
			data-docsite-frame={scripts}
			onLoad={() => {
				if (once.current) setLeft(true);
				once.current = true;
			}}
			referrerPolicy="no-referrer"
			// The route's policy closes it too; the attribute keeps it so should a proxy drop the header.
			sandbox={scripts === "on" ? "allow-scripts" : "allow-popups allow-popups-to-escape-sandbox"}
			src={url}
			title={t("frame")}
		/>
	);
}
