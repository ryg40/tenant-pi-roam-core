// The part of the inbox for the texts of ended chats: what was not sent, or is not known as sent. The owner copies a text
// or drops it, one at a time. Nothing goes by itself, and nothing goes to another chat.

import { useHost, useMessages } from "@earendil-works/pi-roam/v1/web";
import { useEffect, useId, useRef, useState } from "react";
import { type Chat, type ChatStore, chatStore, isOpen, type Sent } from "./chat-store.ts";
import { isBlank, partsOf } from "./draft.ts";
import { useEnded } from "./ended.ts";
import styles from "./ended-view.module.css";
import look from "./look.module.css";
import { messages } from "./messages.ts";

/** How long a button says that it copied. */
const COPIED_MS = 2_000;

/** One text of an ended chat. */
type EndedText = {
	readonly key: string;
	/** The agent with its space and address, as far as they are known. */
	readonly who: string;
	/** `""`: only a picture. */
	readonly text: string;
	readonly hasPicture: boolean;
	/** Whether it can have gone in. */
	readonly isUnsure: boolean;
	readonly drop: () => void;
};

/** The last copy. `refused`: the browser gives a clipboard only on https and on this computer itself. */
type Copied = { readonly key: string; readonly kind: "done" | "refused" };

/** The part, or nothing when no ended chat has a text. `listAt`: the time of the list above it. */
export function EndedTexts({ person, listAt }: { readonly person: string; readonly listAt: number }) {
	const host = useHost();
	const { t } = useMessages(messages);
	const texts = useEnded(person, listAt).flatMap(({ place, address }) =>
		textsOf(chatStore(host, person, place), place, address),
	);
	const [copied, setCopied] = useState<Copied>();
	/** Counts the presses: a late refusal takes no focus from what the owner did since. */
	const presses = useRef(0);
	useEffect(() => {
		if (copied?.kind !== "done") return;
		const timer = setTimeout(() => setCopied(undefined), COPIED_MS);
		return () => clearTimeout(timer);
	}, [copied]);
	const copy = async ({ key, text }: EndedText) => {
		presses.current += 1;
		const mine = presses.current;
		// Not there on a page without TLS.
		const { clipboard } = navigator as Partial<Navigator>;
		const isDone = await (clipboard?.writeText(text) ?? Promise.reject(new Error("no clipboard"))).then(
			() => true,
			() => false,
		);
		if (isDone || presses.current === mine) setCopied({ key, kind: isDone ? "done" : "refused" });
	};
	if (texts.length === 0) return null;
	return (
		<section className={styles.ended} data-hc-ended="" tabIndex={-1}>
			<h2 className={styles.name}>{t("endedTexts")}</h2>
			<ul className={styles.texts}>
				{texts.map((one) => (
					<TextRow
						copied={copied?.key === one.key ? copied : undefined}
						key={one.key}
						of={one}
						onCopy={() => void copy(one)}
						onDrop={(button) => {
							presses.current += 1;
							// The button goes with its text: the keyboard goes on from the part, or from the inbox after the last one.
							button
								.closest<HTMLElement>(
									texts.length > 1 ? "[data-hc-ended]" : "[data-hc-inbox-stage], [data-hc-inbox]",
								)
								?.focus();
							one.drop();
						}}
					/>
				))}
			</ul>
		</section>
	);
}

/** The texts in `store`: the draft, then each message. */
function textsOf(store: ChatStore, place: string, address: string): readonly EndedText[] {
	const { draft, sends } = store.read();
	const home = store.home();
	const who = [home?.name, home?.space, address].filter(Boolean).join(" · ");
	const none: Chat = { draft: { text: "" }, sends: [] };
	const textOf = (chat: Chat, sent: Sent | undefined, remove: () => void): EndedText => {
		const { texts, pictures } = partsOf(chat);
		return {
			key: `${place} ${sent?.id ?? ""}`,
			who,
			text: texts[0] ?? "",
			hasPicture: pictures > 0,
			isUnsure: sent !== undefined && isOpen(sent),
			drop: () => {
				remove();
				if (isBlank(store.read())) store.setHome(undefined);
			},
		};
	};
	const dropDraft = () => {
		// Another tab can have changed it since the page drew it.
		const now = store.read().draft;
		if (now.text === draft.text && now.image === draft.image) store.setDraft({ text: "" });
	};
	return [
		textOf({ ...none, draft }, undefined, dropDraft),
		...sends.map((sent) => textOf({ ...none, sends: [sent] }, sent, () => store.remove(sent))),
	].filter(({ text, hasPicture }) => text !== "" || hasPicture);
}

function TextRow({
	of: { who, text, hasPicture, isUnsure },
	copied,
	onCopy,
	onDrop,
}: {
	readonly of: EndedText;
	readonly copied: Copied | undefined;
	readonly onCopy: () => void;
	readonly onDrop: (button: HTMLElement) => void;
}) {
	const { t } = useMessages(messages);
	const whoId = useId();
	const field = useRef<HTMLTextAreaElement>(null);
	const isRefused = copied?.kind === "refused";
	// The line says that the text is selected. Each refusal is another `copied`.
	useEffect(() => {
		if (copied?.kind !== "refused") return;
		field.current?.focus();
		field.current?.select();
	}, [copied]);
	return (
		<li className={styles.text} data-hc-ended-text="">
			<p className={styles.who} id={whoId}>
				{who}
			</p>
			{text === "" ? (
				<p className={styles.note}>{t("endedPicture")}</p>
			) : (
				<textarea aria-label={t("endedText", who)} readOnly ref={field} rows={1} value={text} />
			)}
			{isUnsure ? <p className={styles.note}>{t("endedUnsure")}</p> : null}
			{hasPicture && text !== "" ? (
				<p className={styles.note} data-hc-ended-picture="">
					{t("dropsPictures", 1)}
				</p>
			) : null}
			{isRefused ? (
				<p className={styles.note} role="alert">
					{t("noClipboard")}
				</p>
			) : null}
			<div className={styles.acts}>
				{text === "" ? null : (
					<button
						aria-describedby={whoId}
						className={look.button}
						data-hc-ended-copy=""
						onClick={onCopy}
						type="button"
					>
						<span aria-live="polite">{t(copied?.kind === "done" ? "copied" : "copyText")}</span>
					</button>
				)}
				<button
					aria-describedby={whoId}
					className={look.button}
					data-hc-ended-drop=""
					onClick={({ currentTarget }) => onDrop(currentTarget)}
					type="button"
				>
					{t("drop")}
				</button>
			</div>
		</li>
	);
}
