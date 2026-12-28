// The box below a chat, styled after servr's `Composer.svelte`: context chips, borderless growing textarea, attach picture,
// stop button, and circular primary send button. Keeps all draft, send-once, upload, and paste safety rules.

import {
	type Command,
	ImageIcon,
	useAction,
	useKeyMatch,
	useLinkHref,
	useMessages,
} from "@earendil-works/pi-roam/v1/web";
import {
	type ClipboardEvent,
	type KeyboardEvent,
	memo,
	useEffect,
	useRef,
	useState,
	useSyncExternalStore,
} from "react";
import type { Sent } from "./chat-store.ts";
import styles from "./composer.module.css";
import { isOpen, type LeftSend, type MessageBox, newFor, outcomeOf, type Said, useMessageBox } from "./draft.ts";
import look from "./look.module.css";
import { messages, type Words } from "./messages.ts";
import { type Head, IMAGE_TYPES, type Outcome } from "./own.ts";
import { Picture } from "./picture.tsx";
import { hcChatPlugin } from "./plugin.ts";
import { useTerminalPath } from "./route.ts";
import type { HeldThread } from "./row-view.tsx";
import { Icon } from "./sprite.tsx";
import { outcomeText } from "./words.ts";

/** Sends the message: Enter, as in Pi Roam's own composer. The person can change it in the keys editor. */
export const Send: Command = {
	id: hcChatPlugin.id("send"),
	title: messages.message("sendCommand"),
	keys: ["enter"],
};

/** The box of the chat of `address`. `live`: what the page shows is current. */
export const Composer = memo(function Composer({
	address,
	head,
	plain,
	live,
	person,
}: {
	readonly address: string;
	readonly head: Head;
	readonly plain: HeldThread["plain"];
	readonly live: boolean;
	readonly person: string;
}) {
	const linkHref = useLinkHref();
	const { t } = useMessages(messages);
	const box = useMessageBox(address, person, head, plain);
	const isSend = useKeyMatch(Send);
	const touch = useTouch();
	const terminalPath = useTerminalPath();
	const picker = useRef<HTMLInputElement>(null);
	/** The picture that the owner sees in the tray. */
	const [seen, setSeen] = useState<string>();
	// An agent on another machine cannot read a file of this one.
	const local = !address.includes("/");
	if (head.link === "ended" || head.link === "refused" || head.write === "unknown") return null;
	const unnamed = head.write === "guessed" || head.write === "no_record";
	if (head.write !== "yes")
		return (
			<div className={styles.readOnly} data-hc-read-only={head.write}>
				<div className={styles.chips}>
					{head.model === "" ? null : (
						<span>
							<b>{head.model}</b>
						</span>
					)}
					{head.program === "" ? null : (
						<span>
							<b>{head.program}</b>
						</span>
					)}
					<span>
						{t("paneChip")} <b>{address}</b>
					</span>
				</div>
				<div className={styles.readOnlyRow}>
					<p>{t(unnamed && head.program === "pi" ? "write.unnamed_pi" : `write.${head.write}`)}</p>
					{terminalPath === undefined ? null : (
						<a className={look.bevel} href={linkHref(terminalPath(address))}>
							{t("openTerminal")}
						</a>
					)}
				</div>
			</div>
		);
	const { text, image, said, left, unsure, tooLong, offered, adding, notAdded } = box;
	const written = text.trim() !== "" || image !== undefined;
	const sending = said.kind === "sending";
	const blocked = head.state === "blocked";
	// The answer comes first: with nothing written, the box makes room for the question. A picture that is on its way or did
	// not come can still be taken away.
	const isUnused = text === "" && image === undefined && left.length === 0 && !adding && notAdded === undefined;
	if (live && blocked && isUnused) return null;
	// A picture goes only when its bytes are on the Pi and the owner can see it: its file can be gone after some days.
	const pictured = !adding && (image === undefined || seen === image);
	const ready = live && !sending && !blocked && !tooLong && written && pictured;
	const onPaste = (event: ClipboardEvent) => {
		// A paste with a text stays a text, as in Herdr: a table comes with a picture of itself.
		const file = [...event.clipboardData.files].find(({ type }) => type.startsWith("image/"));
		if (!local || file === undefined || event.clipboardData.types.includes("text/plain")) return;
		event.preventDefault();
		box.setImage(file);
	};
	const onKeyDown = (event: KeyboardEvent) => {
		// An input method's keys are its own, and on a touch screen Enter adds a line.
		if (touch || event.nativeEvent.isComposing || !isSend(event.nativeEvent)) return;
		event.preventDefault();
		// A held key sends once, and a message that can have gone in goes again only with its own button.
		if (ready && !unsure && !event.repeat) box.send();
	};
	return (
		<div className={styles.composer} data-hc-composer="">
			<div className={styles.chips}>
				{head.model === "" ? null : (
					<span>
						<b>{head.model}</b>
					</span>
				)}
				{head.program === "" ? null : (
					<span>
						<b>{head.program}</b>
					</span>
				)}
				<span>
					{t("paneChip")} <b>{address}</b>
				</span>
			</div>
			<div
				aria-live="polite"
				className={styles.said}
				data-hc-said={left.some(({ sent }) => isOpen(sent)) ? "unsure" : said.kind}
			>
				{left.map((one) => (
					<LeftMessage
						box={box}
						commandWaits={head.commandWaits}
						key={one.sent.id}
						left={one}
						ready={live && !sending && !blocked && (!one.inBox || (pictured && !tooLong))}
					/>
				))}
				<SaidLine said={said} written={written} />
				{offered ? <p data-hc-offered="">{t("offered")}</p> : null}
				{adding ? <p>{t("imageAdding")}</p> : null}
				{(adding || notAdded !== undefined) && image === undefined ? (
					<div>
						<button className={look.bevel} onClick={() => box.setImage(undefined)} type="button">
							{t("takeAway")}
						</button>
					</div>
				) : null}
				{notAdded === undefined ? null : (
					<p className={styles.status} data-tone="bad">
						{t(notAdded)}
					</p>
				)}
				{tooLong ? (
					<p className={styles.status} data-tone="bad">
						{t("why.too_long")}
					</p>
				) : null}
				{live && blocked && written ? (
					<p className={styles.status} data-tone="warn">
						{t("answerFirst")}
					</p>
				) : null}
			</div>
			{image === undefined ? null : (
				<div className={styles.tray} data-hc-tray="">
					<Picture onRead={(shown) => setSeen(shown ? image : undefined)} path={image} />
					<button
						aria-label={t("takeAway")}
						className={`${look.bevel} ${styles.add}`}
						disabled={sending}
						onClick={() => box.setImage(undefined)}
						type="button"
					>
						<Icon name="close" size="small" />
					</button>
				</div>
			)}
			<textarea
				aria-label={t("message")}
				className={styles.text}
				data-hc-message=""
				onChange={(event) => box.edit(event.currentTarget.value)}
				onKeyDown={onKeyDown}
				onPaste={onPaste}
				placeholder={t("messageHint")}
				readOnly={sending}
				rows={2}
				value={text}
			/>
			<div className={styles.bar}>
				{local ? (
					<>
						<input
							accept={IMAGE_TYPES.join()}
							data-hc-picker=""
							hidden
							onChange={({ currentTarget }) => {
								const [file] = currentTarget.files ?? [];
								if (file !== undefined) box.setImage(file);
								// The same file can be chosen again.
								currentTarget.value = "";
							}}
							ref={picker}
							type="file"
						/>
						<button
							aria-label={t("addImage")}
							className={`${look.bevel} ${styles.add}`}
							disabled={sending || adding}
							onClick={() => picker.current?.click()}
							title={t("addImage")}
							type="button"
						>
							<ImageIcon />
						</button>
					</>
				) : null}
				<span className={styles.sendHint}>{touch ? "" : t("sendKeyHint")}</span>
				<Stop head={head} live={live} plain={plain} />
				<button
					aria-label={t("send")}
					className={`${look.bevel} ${look.bevelPrimary} ${styles.send}`}
					data-hc-send=""
					disabled={!ready || unsure}
					onClick={box.send}
					title={t("send")}
					type="button"
				>
					<Icon name="up" size="send" />
				</button>
			</div>
		</div>
	);
});

/** Whether `sent` is new (`newFor`). Draws again when it is not any more. */
function useNew(sent: Sent): boolean {
	const [, again] = useState(0);
	const left = newFor(sent);
	const isPending = left > 0;
	// biome-ignore lint/correctness/useExhaustiveDependencies: schedule once for this send's remaining window
	useEffect(() => {
		if (!isPending) return;
		const timer = setTimeout(() => again((count) => count + 1), left);
		return () => clearTimeout(timer);
	}, [isPending, sent.at, sent.outcome]);
	return isPending;
}

/** A message that is not settled: what came of it, its text and picture when the box has another text, and what to do. */
function LeftMessage({
	left: { sent, inBox },
	box,
	commandWaits: waits,
	ready,
}: {
	readonly left: LeftSend;
	readonly box: MessageBox;
	readonly commandWaits: boolean;
	/** Whether a message can go now. */
	readonly ready: boolean;
}) {
	const { t } = useMessages(messages);
	/** The picture that the owner sees here. */
	const [seen, setSeen] = useState<string>();
	const { image, outcome } = sent;
	const why = outcome === null ? "" : outcomeText(outcome, t);
	const commandWaits = useNew(sent) || waits;
	const open = isOpen(sent);
	// The text is in the box, and leaves it by the owner's hand.
	if (!open && inBox)
		return (
			<p className={styles.status} data-tone="bad">
				{t("notSent", why)}
			</p>
		);
	const pictured = inBox || image === undefined || seen === image;
	return (
		<>
			<output className={styles.status} data-tone="warn">
				{open ? t("unsure", commandWaits ? t("commandWaits") : why) : t("notSent", why)}
				<div className={styles.noticeActions}>
					{open ? (
						<button
							className={look.bevel}
							data-hc-send-again=""
							disabled={!ready || !pictured || commandWaits}
							onClick={() => box.sendAgain(sent)}
							type="button"
						>
							{t("sendAgain")}
						</button>
					) : (
						<button
							className={look.bevel}
							data-hc-take-back=""
							disabled={box.said.kind === "sending" || (image !== undefined && !box.takesPicture)}
							onClick={() => box.takeBack(sent)}
							type="button"
						>
							{t("takeBack")}
						</button>
					)}
					<button className={look.bevel} onClick={() => box.drop(sent)} type="button">
						{t("drop")}
					</button>
				</div>
			</output>
			{inBox || sent.text.trim() === "" ? null : (
				// biome-ignore lint/a11y/noNoninteractiveTabindex: a scroller must take the keyboard
				<p data-hc-unsettled="" tabIndex={0}>
					{t("unsettled", sent.text)}
				</p>
			)}
			{inBox || image === undefined ? null : (
				<Picture onRead={(shown) => setSeen(shown ? image : undefined)} path={image} />
			)}
		</>
	);
}

/** The state of the last message. "Delivered" goes when the owner writes the next one. */
function SaidLine({ said, written }: { readonly said: Said; readonly written: boolean }) {
	const { t } = useMessages(messages);
	switch (said.kind) {
		case "none":
			return null;
		case "sending":
			return <output className={styles.saidLine}>{t("sending")}</output>;
		case "delivered":
			return written ? null : <output className={styles.saidLine}>{t("delivered")}</output>;
		case "refused":
			return written ? (
				<p className={styles.status} data-tone="bad">
					{t("notSent", outcomeText(said.outcome, t))}
				</p>
			) : null;
		case "noRoom":
			return (
				<p className={styles.status} data-tone="bad">
					{t("notSent", t("noRoom"))}
				</p>
			);
	}
}

/** Stops the turn that the owner sees running. What came of it shows while that turn is the newest one. */
function Stop({
	plain,
	live,
	head,
}: {
	readonly plain: HeldThread["plain"];
	readonly live: boolean;
	readonly head: Head;
}) {
	const { session, turn, coreTurn, state } = head;
	const { t } = useMessages(messages);
	const action = useAction(plain);
	const [last, setLast] = useState<{ readonly turn: number; readonly outcome: Outcome }>();
	const running = live && state === "working";
	const stop = () =>
		void action.run(async (ctx) => {
			setLast(undefined);
			setLast({ turn, outcome: await outcomeOf(plain.stop({ session, turn, coreTurn }, ctx)) });
		});
	const outcome = last?.turn === turn ? last.outcome : undefined;
	return (
		<>
			{outcome === undefined || action.pending ? null : <p className={styles.stopSaid}>{stopText(outcome, t)}</p>}
			{running || action.pending ? (
				<button
					className={`${look.bevel} ${look.bevelDanger}`}
					data-hc-stop=""
					disabled={!running || action.pending}
					onClick={stop}
					type="button"
				>
					{t("stop")}
				</button>
			) : null}
		</>
	);
}

/** What came of a stop. An accepted one names what hc saw after the key. */
function stopText(outcome: Outcome, t: Words): string {
	if (outcome.result !== "accepted") return t("notStopped", outcomeText(outcome, t));
	return t(outcome.reason === "stopped" ? "stopped" : "stopUnclear");
}

/** A touch screen has no hardware keyboard. The same query as Pi Roam's composer (`plugins/transcript/touch.ts`). */
const TOUCH = "(pointer: coarse)";

function useTouch(): boolean {
	return useSyncExternalStore(
		(changed) => {
			const query = matchMedia(TOUCH);
			query.addEventListener("change", changed);
			return () => query.removeEventListener("change", changed);
		},
		() => matchMedia(TOUCH).matches,
	);
}
