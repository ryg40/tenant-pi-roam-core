// The box below a chat: the owner's message to the agent with what came of it, and the stop of a running turn. An agent
// that takes no text here has no box, only the reason.

import { Button, ButtonLink, IconButton, Notice, TextArea } from "@earendil-works/elanor-react";
import {
	ArrowUpwardIcon,
	CloseIcon,
	type Command,
	ImageIcon,
	StopCircleIcon,
	useAction,
	useKeyMatch,
	useLinkHref,
	useMessages,
} from "@earendil-works/pi-roam/v1/web";
import { type ClipboardEvent, type KeyboardEvent, useEffect, useRef, useState, useSyncExternalStore } from "react";
import type { Sent } from "./chat-store.ts";
import styles from "./composer.module.css";
import { isOpen, type LeftSend, type MessageBox, newFor, outcomeOf, type Said, useMessageBox } from "./draft.ts";
import look from "./look.module.css";
import { messages, type Words } from "./messages.ts";
import { IMAGE_TYPES, type Outcome } from "./own.ts";
import { Picture } from "./picture.tsx";
import { hcChatPlugin } from "./plugin.ts";
import { useTerminalPath } from "./route.ts";
import type { HeldThread } from "./row-view.tsx";
import { outcomeText } from "./words.ts";

/** Sends the message: Enter, as in Pi Roam's own composer. The person can change it in the keys editor. */
export const Send: Command = {
	id: hcChatPlugin.id("send"),
	title: messages.message("sendCommand"),
	keys: ["enter"],
};

/** The box of the chat of `address`. `live`: what the page shows is current. */
export function Composer({
	address,
	held,
	live,
	person,
}: {
	readonly address: string;
	readonly held: HeldThread;
	readonly live: boolean;
	readonly person: string;
}) {
	const linkHref = useLinkHref();
	const { t } = useMessages(messages);
	const box = useMessageBox(address, person, held);
	const isSend = useKeyMatch(Send);
	const touch = useTouch();
	const terminalPath = useTerminalPath();
	const picker = useRef<HTMLInputElement>(null);
	/** The picture that the owner sees in the tray. */
	const [seen, setSeen] = useState<string>();
	const { head } = held.data;
	// An agent on another machine cannot read a file of this one.
	const local = !address.includes("/");
	if (head.link === "ended" || head.link === "refused" || head.write === "unknown") return null;
	const unnamed = head.write === "guessed" || head.write === "no_record";
	if (head.write !== "yes")
		return (
			<div className={`${look.glass} ${styles.readOnly}`} data-hc-read-only={head.write}>
				<p>{t(unnamed && head.program === "pi" ? "write.unnamed_pi" : `write.${head.write}`)}</p>
				{terminalPath === undefined ? null : (
					<ButtonLink hierarchy="tertiary" href={linkHref(terminalPath(address))}>
						{t("terminal")}
					</ButtonLink>
				)}
			</div>
		);
	const { text, image, said, left, unsure, tooLong, offered, adding, notAdded } = box;
	const written = text.trim() !== "" || image !== undefined;
	const sending = said.kind === "sending";
	const blocked = head.state === "blocked";
	// The answer comes first: with nothing written, the box makes room for the question.
	if (live && blocked && text === "" && image === undefined && left.length === 0) return null;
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
		<div className={`${look.glass} ${styles.composer}`} data-hc-composer="">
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
					<Button density="compact" hierarchy="tertiary" onClick={() => box.setImage(undefined)}>
						{t("takeAway")}
					</Button>
				) : null}
				{notAdded === undefined ? null : <p className={styles.refused}>{t(notAdded)}</p>}
				{tooLong ? <p>{t("why.too_long")}</p> : null}
				{live && blocked && written ? <p>{t("answerFirst")}</p> : null}
			</div>
			{image === undefined ? null : (
				<div className={styles.tray} data-hc-tray="">
					<Picture onRead={(shown) => setSeen(shown ? image : undefined)} path={image} />
					<IconButton aria-label={t("takeAway")} disabled={sending} onClick={() => box.setImage(undefined)}>
						<CloseIcon />
					</IconButton>
				</div>
			)}
			<TextArea
				aria-label={t("message")}
				className={styles.text}
				data-hc-message=""
				onKeyDown={onKeyDown}
				onPaste={onPaste}
				onValueChange={box.edit}
				placeholder={t(touch ? "message" : "messageHint")}
				readOnly={sending}
				rows={1}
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
						<IconButton
							aria-label={t("addImage")}
							className={styles.add}
							density="default"
							disabled={sending || adding}
							onClick={() => picker.current?.click()}
						>
							<ImageIcon />
						</IconButton>
					</>
				) : null}
				<Stop held={held} live={live} />
				<IconButton
					aria-label={t("send")}
					className={styles.send}
					data-hc-send=""
					density="default"
					disabled={!ready || unsure}
					hierarchy="primary"
					onClick={box.send}
				>
					<ArrowUpwardIcon />
				</IconButton>
			</div>
		</div>
	);
}

/** Whether `sent` is new (`newFor`). Draws again when it is not any more. */
function useNew(sent: Sent): boolean {
	const [, again] = useState(0);
	const left = newFor(sent);
	useEffect(() => {
		if (left === 0) return;
		const timer = setTimeout(() => again((count) => count + 1), left);
		return () => clearTimeout(timer);
	});
	return left > 0;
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
	if (!open && inBox) return <p className={styles.refused}>{t("notSent", why)}</p>;
	const pictured = inBox || image === undefined || seen === image;
	return (
		<>
			<Notice.Root semantic="warning">
				<Notice.Icon />
				<Notice.Title>
					{open ? t("unsure", commandWaits ? t("commandWaits") : why) : t("notSent", why)}
				</Notice.Title>
				<Notice.Actions>
					{open ? (
						<Button
							data-hc-send-again=""
							density="compact"
							disabled={!ready || !pictured || commandWaits}
							onClick={() => box.sendAgain(sent)}
						>
							{t("sendAgain")}
						</Button>
					) : (
						<Button
							data-hc-take-back=""
							density="compact"
							disabled={box.said.kind === "sending" || (image !== undefined && !box.takesPicture)}
							onClick={() => box.takeBack(sent)}
						>
							{t("takeBack")}
						</Button>
					)}
					<Button density="compact" hierarchy="tertiary" onClick={() => box.drop(sent)}>
						{t("drop")}
					</Button>
				</Notice.Actions>
			</Notice.Root>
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
			return <p>{t("sending")}</p>;
		case "delivered":
			return written ? null : <p>{t("delivered")}</p>;
		case "refused":
			return written ? <p className={styles.refused}>{t("notSent", outcomeText(said.outcome, t))}</p> : null;
		case "noRoom":
			return <p className={styles.refused}>{t("notSent", t("noRoom"))}</p>;
	}
}

/** Stops the turn that the owner sees running. What came of it shows while that turn is the newest one. */
function Stop({ held, live }: { readonly held: HeldThread; readonly live: boolean }) {
	const { t } = useMessages(messages);
	const action = useAction(held);
	const [last, setLast] = useState<{ readonly turn: number; readonly outcome: Outcome }>();
	const { session, turn, coreTurn, state } = held.data.head;
	const running = live && state === "working";
	const stop = () =>
		void action.run(async (ctx) => {
			setLast(undefined);
			setLast({ turn, outcome: await outcomeOf(held.plain.stop({ session, turn, coreTurn }, ctx)) });
		});
	const outcome = last?.turn === turn ? last.outcome : undefined;
	return (
		<>
			{outcome === undefined || action.pending ? null : <p className={styles.stopSaid}>{stopText(outcome, t)}</p>}
			{running || action.pending ? (
				<Button
					data-hc-stop=""
					disabled={!running}
					hierarchy="secondary"
					iconStart={<StopCircleIcon />}
					onClick={stop}
					pending={action.pending}
				>
					{t("stop")}
				</Button>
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
