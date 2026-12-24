// What an agent wrote, as an owner sees it. HTML shows only in a frame of the frame route, without scripts and without a
// network. Text and Markdown are text: nothing in them becomes a link, a picture or a heading.

import { Button, SegmentedControl } from "@earendil-works/elanor-react";
import { type Held, useAction, useMessages, usePageSlot } from "@earendil-works/pi-roam/v1/web";
import { type CSSProperties, useEffect, useEffectEvent, useRef, useState } from "react";
import { messages } from "./messages.ts";
import { Zoom } from "./slots.ts";
import styles from "./walkr.module.css";
import type { Content, WalkrSession } from "./walkr-own.ts";

/** The session that a page shows, held. */
export type HeldSession = Held<typeof WalkrSession, readonly ["read", "session", "later"]>;

/** The heights in pixels of a page that asks for none, by what it is. Nothing can measure a page of another origin. */
const HEIGHTS = { option: 520, preview: 320, overview: 220 } as const;

/** One text or page of an agent. `use`: what it is in its session. `title`: what a screen reader calls it. */
export function ContentView({
	held,
	content,
	use,
	title,
}: {
	readonly held: HeldSession;
	readonly content: Content;
	readonly use: keyof typeof HEIGHTS;
	readonly title: string;
}) {
	const { t } = useMessages(messages);
	if (content.kind === "html")
		return (
			<Page
				height={content.height ?? HEIGHTS[use]}
				held={held}
				key={content.page}
				page={content.page}
				title={title}
			/>
		);
	return (
		<>
			{/* Can scroll, so it takes the keyboard. */}
			{/* biome-ignore lint/a11y/noNoninteractiveTabindex: a scroller must take the keyboard */}
			<pre className={styles.text} data-walkr-text="" tabIndex={0}>
				{content.text}
			</pre>
			{content.cut ? <p className={styles.label}>{t("cut")}</p> : null}
		</>
	);
}

/** What asking for the frame's address gave. */
type Asked = { readonly kind: "url"; readonly url: string } | { readonly kind: "failed"; readonly error: string };

/** A page of HTML by its name. Its address is good for one load, so each showing asks for a new one. */
function Page({
	held,
	page,
	height,
	title,
}: {
	readonly held: HeldSession;
	readonly page: string;
	readonly height: number;
	readonly title: string;
}) {
	const { t } = useMessages(messages);
	const action = useAction(held);
	const [zoom] = usePageSlot(Zoom);
	const [asked, setAsked] = useState<Asked>();
	const [nth, setNth] = useState(0);
	const loads = useRef(0);
	const open = useEffectEvent(() => action.overlap((ctx) => held.plain.frame(page, ctx)));
	// biome-ignore lint/correctness/useExhaustiveDependencies: each new `nth` asks again
	useEffect(() => {
		let current = true;
		void open().then((result) => {
			if (!current) return;
			loads.current = 0;
			setAsked(result.kind === "done" ? { kind: "url", url: result.value } : result);
		});
		return () => {
			current = false;
		};
	}, [nth]);
	const again = () => {
		setAsked(undefined);
		setNth(nth + 1);
	};
	const size = { "--height": `${height}px`, "--zoom": Number(zoom) / 100 } as CSSProperties;
	return (
		<div className={styles.frame} data-walkr-page={page} style={size}>
			{asked === undefined ? <p className={styles.label}>{t("opening")}</p> : null}
			{asked?.kind === "failed" ? (
				<>
					<p className={styles.label}>{asked.error}</p>
					<Button data-walkr-reload="" hierarchy="secondary" onClick={again}>
						{t("retry")}
					</Button>
				</>
			) : null}
			{asked?.kind === "url" ? (
				<iframe
					key={asked.url}
					onLoad={() => {
						loads.current += 1;
						// A second load is a page that left itself, or a frame that moved: its content is gone.
						if (loads.current > 1) setAsked({ kind: "failed", error: t("left") });
					}}
					referrerPolicy="no-referrer"
					// The route's policy sandboxes it too; the attribute keeps it so should a proxy drop the header.
					sandbox=""
					src={asked.url}
					title={title}
				/>
			) : null}
		</div>
	);
}

/** How large the pages of HTML show. */
export function ZoomControl() {
	const { t } = useMessages(messages);
	const [zoom, setZoom] = usePageSlot(Zoom);
	return (
		<SegmentedControl.Root
			aria-label={t("zoom")}
			density="compact"
			onValueChange={([next]) => {
				if (next !== undefined) setZoom(next);
			}}
			value={[zoom]}
		>
			{(["100", "75", "50"] as const).map((size) => (
				<SegmentedControl.Item data-walkr-zoom={size} key={size} value={size}>
					{size}%
				</SegmentedControl.Item>
			))}
		</SegmentedControl.Root>
	);
}
