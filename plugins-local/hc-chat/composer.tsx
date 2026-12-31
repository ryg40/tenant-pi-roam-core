// The box below a chat, in the form of T3 Code's: messages that wait and notices, then one card with the picture, the
// text and a row of controls, then a quiet line that names the program and its terminal. Keeps all draft, send-once,
// upload, and paste safety rules.

import {
	type Command,
	CommandScope,
	ImageIcon,
	useAction,
	useComponent,
	useKeyMatch,
	useLinkHref,
	useMessages,
	usePageSlot,
} from "@earendil-works/pi-roam/v1/web";
import {
	type ClipboardEvent,
	type KeyboardEvent,
	memo,
	useEffect,
	useEffectEvent,
	useId,
	useLayoutEffect,
	useRef,
	useState,
	useSyncExternalStore,
} from "react";
import { isOpen, type Sent } from "./chat-store.ts";
import styles from "./composer.module.css";
import {
	InToolSlot,
	type LeftSend,
	type MessageBox,
	newFor,
	outcomeOf,
	type Said,
	useMessageBox,
	usePictureInWork,
} from "./draft.ts";
import { isAgentAway, isTerminalGone } from "./ended.ts";
import notice from "./foot.module.css";
import look from "./look.module.css";
import { messages, type Words } from "./messages.ts";
import { type Head, IMAGE_TYPES, type Outcome } from "./own.ts";
import { Picture, PictureNote } from "./picture.tsx";
import { PictureTool } from "./picture-tool.ts";
import { hcChatPlugin } from "./plugin.ts";
import { useTerminalPath } from "./route.ts";
import type { HeldThread } from "./row-view.tsx";
import { Icon } from "./sprite.tsx";
import { ModelChoice } from "./start.ts";
import { outcomeText } from "./words.ts";

/** Sends the message: Enter, as in Pi Roam's own composer. The person can change it in the keys editor. */
export const Send: Command = {
	id: hcChatPlugin.id("send"),
	title: messages.message("sendCommand"),
	keys: ["enter"],
};

/**
 * The box of the chat of `address`. `live`: what the page shows is current. `hidden`: it does not show for a moment, but a
 * tool that is open over the page stays.
 */
export const Composer = memo(function Composer({
	address,
	head,
	hidden,
	plain,
	live,
	person,
}: {
	readonly address: string;
	readonly hidden: boolean;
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
	const field = useRef<HTMLTextAreaElement>(null);
	const Tool = useComponent(PictureTool);
	/**
	 * The picture that is open in the tool: it stays there, whatever comes of the message meanwhile. `over`: the path of the
	 * one beside the text at that moment.
	 */
	const [inTool, setInTool] = useState<{ readonly picture: File; readonly over: string | undefined }>();
	const [, setIsInTool] = usePageSlot(InToolSlot, address);
	useLayoutEffect(() => {
		if (inTool === undefined) return;
		setIsInTool(true);
		return () => setIsInTool(false);
	}, [inTool, setIsInTool]);
	const inWork = usePictureInWork(address);
	const noteId = useId();
	/** The picture that the owner sees in the tray. */
	const [seen, setSeen] = useState<string>();
	// An agent on another machine cannot read a file of this one.
	const local = !address.includes("/");
	const { text, image, note, file, said, left, unsure, tooLong, offered, adding, notAdded, imageAgain, changeWaits } =
		box;
	const written = text.trim() !== "" || image !== undefined;
	// The box stays below a picture in work, as on a lost line: it says what comes of it.
	if (!inWork) {
		const holds = written || left.length > 0;
		if (isTerminalGone(head) && holds) return <p className={notice.status}>{t("keptInList")}</p>;
		if (head.link === "ended" || head.link === "refused" || head.write === "unknown") return null;
		// With a session, the chat is of the agent before: which program is in front now is not known here.
		const unnamed = head.session === "" && (head.write === "guessed" || head.write === "no_record");
		// A text stays in the box, for the next agent in this terminal or for the person to take.
		if (isAgentAway(head) && !holds) return null;
		// The foot leads to the terminal for the answer. Until then the agent takes no prompt there either.
		if (head.write !== "yes" && !isAgentAway(head) && head.state === "blocked") return null;
		if (head.write !== "yes" && !isAgentAway(head))
			return (
				<div className={styles.composer} data-hc-read-only={head.write} style={hidden ? HIDDEN : undefined}>
					<div className={`${styles.card} ${styles.readOnly}`}>
						<p>{t(unnamed && head.program === "pi" ? "write.unnamed_pi" : `write.${head.write}`)}</p>
						{terminalPath === undefined ? null : (
							<a className={look.button} href={linkHref(terminalPath(address))}>
								{t("openTerminal")}
							</a>
						)}
					</div>
					<div className={styles.context}>
						{head.model === "" ? null : (
							<span>
								{head.model}
								<Level level={head.level} />
							</span>
						)}
						<Source address={address} program={head.program} />
					</div>
				</div>
			);
	}
	const current = live && head.confirmed && head.write === "yes" && !head.guessed;
	const takesText = live && head.write === "yes";
	const idle = current && !head.commandWaits && (head.state === "idle" || head.state === "done");
	const picture = inTool?.picture ?? file;
	const sending = said.kind === "sending";
	const blocked = head.state === "blocked";
	// The answer comes first: with nothing written, the box makes room for the question. A picture that is on its way or did
	// not come can still be taken away, and the work in an open tool stays.
	const isEmpty = text === "" && image === undefined && !adding && notAdded === undefined;
	const isUnused = isEmpty && left.length === 0 && inTool === undefined;
	if (live && blocked && isUnused) return null;
	// A picture goes only when its bytes are on the Pi and the owner can see it: its file can be gone after some days.
	const pictured = !adding && !changeWaits && (image === undefined || seen === image);
	const ready = takesText && !head.commandWaits && !sending && !blocked && !tooLong && written && pictured;
	const canHold = current && head.state === "working" && head.terminal !== "" && navigator.locks !== undefined;
	const onPaste = (event: ClipboardEvent) => {
		// A paste with a text stays a text, as in Herdr: a table comes with a picture of itself.
		const file = [...event.clipboardData.files].find(({ type }) => type.startsWith("image/"));
		if (!local || file === undefined || event.clipboardData.types.includes("text/plain")) return;
		event.preventDefault();
		box.setImage(file);
	};
	const toField = () => {
		field.current?.focus();
		field.current?.setSelectionRange(field.current.value.length, field.current.value.length);
	};
	const onKeyDown = (event: KeyboardEvent) => {
		// An input method's keys are its own, and on a touch screen Enter adds a line.
		if (touch || event.nativeEvent.isComposing || !isSend(event.nativeEvent)) return;
		event.preventDefault();
		// A held key sends once, and a message that can have gone in goes again only with its own button.
		if (ready && !unsure && !event.repeat) box.send();
	};
	return (
		// The key of a tool counts only here: a page can show two chats.
		<CommandScope>
			<div className={styles.composer} data-hc-composer="" style={hidden ? HIDDEN : undefined}>
				<div
					aria-live="polite"
					className={styles.said}
					data-hc-said={left.some(({ sent }) => isOpen(sent)) ? "unsure" : said.kind}
				>
					{left.map((one) => (
						<LeftMessage
							box={box}
							head={head}
							idle={idle && !sending}
							key={one.sent.id}
							left={one}
							ready={takesText && !sending && !blocked && (!one.inBox || (pictured && !tooLong))}
						/>
					))}
					<Refused said={said} written={written} />
					{offered ? <p data-hc-offered="">{t("offered")}</p> : null}
					{adding ? <p>{t("imageAdding")}</p> : null}
					{(adding || notAdded !== undefined) && image === undefined ? (
						<div>
							<button
								className={look.button}
								disabled={sending && !box.releasing}
								onClick={() => box.setImage(undefined)}
								type="button"
							>
								{t("takeAway")}
							</button>
						</div>
					) : null}
					{notAdded === undefined ? null : (
						<p className={notice.status} data-tone="bad">
							{t(notAdded === "imageLost" && imageAgain !== undefined ? "imageKept" : notAdded)}
						</p>
					)}
					{changeWaits ? (
						<p className={notice.status} data-tone="bad">
							{t("changeWaits")} {t("sendWithout")}
						</p>
					) : null}
					{imageAgain === undefined ? null : (
						<div>
							<button
								className={look.button}
								data-hc-image-again=""
								disabled={sending && !box.releasing}
								onClick={imageAgain}
								type="button"
							>
								{t("imageAgain")}
							</button>
						</div>
					)}
					{tooLong ? (
						<p className={notice.status} data-tone="bad">
							{t("why.too_long")}
						</p>
					) : null}
					{live && blocked && written ? (
						<p className={notice.status} data-tone="warn">
							{t("answerFirst")}
						</p>
					) : null}
				</div>
				<div className={styles.card}>
					<div className={styles.pictureRow}>
						{image === undefined ? null : (
							<div className={styles.tray} data-hc-tray="">
								<Picture noteId={noteId} onRead={(shown) => setSeen(shown ? image : undefined)} path={image} />
								<button
									aria-label={t("takeAway")}
									className={styles.remove}
									disabled={sending}
									onClick={() => box.setImage(undefined)}
									title={t("takeAway")}
									type="button"
								>
									<Icon name="close" size="small" />
								</button>
							</div>
						)}
						{/* It stays in its place when the picture arrives: the person can be at work in it already. */}
						{Tool === undefined || picture === undefined ? null : (
							<div className={styles.tool}>
								<Tool
									onClose={() => {
										setInTool(undefined);
										toField();
									}}
									onDone={(changed, says) =>
										box.changeImage(changed, says, inTool === undefined ? image : inTool.over)
									}
									onOpen={() => setInTool({ picture, over: image })}
									picture={picture}
								/>
							</div>
						)}
						<PictureNote id={noteId} note={note} />
					</div>
					<textarea
						aria-description={touch ? undefined : t("sendKeyHint")}
						aria-label={t("message")}
						className={styles.text}
						data-hc-message=""
						onChange={({ currentTarget }) => box.edit(currentTarget.value)}
						onKeyDown={onKeyDown}
						onPaste={onPaste}
						ref={field}
						placeholder={t("messageHint")}
						readOnly={sending && !box.releasing}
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
									className={`${look.button} ${look.quiet} ${styles.add}`}
									disabled={sending || adding}
									onClick={() => picker.current?.click()}
									title={t("addImage")}
									type="button"
								>
									<ImageIcon />
								</button>
							</>
						) : null}
						{head.model === "" ? (
							<span className={styles.model} />
						) : (
							<Model
								head={head}
								idle={idle}
								key={head.session}
								machine={local ? null : address.split("/")[0]!}
								plain={plain}
							/>
						)}
						{canHold && !left.some(({ sent }) => sent.held === head.terminal && sent.session === head.session) ? (
							<button
								className={`${look.button} ${look.quiet} ${styles.after}`}
								disabled={!ready || unsure}
								onClick={box.hold}
								type="button"
							>
								{t("sendAfter")}
							</button>
						) : null}
						<Stop head={head} live={takesText} plain={plain} />
						<button
							aria-label={t("send")}
							className={styles.send}
							data-hc-send=""
							disabled={!ready || unsure}
							onClick={box.send}
							title={touch ? t("send") : t("sendKeyHint")}
							type="button"
						>
							<Icon name="up" size="send" />
						</button>
					</div>
				</div>
				<div className={styles.context}>
					<Source address={address} program={head.program} />
					<Progress said={said} written={written} />
				</div>
			</div>
		</CommandScope>
	);
});

/** Not `hidden`: the style of the box would show it all the same. */
const HIDDEN = { display: "none" } as const;

/** The program of the chat and its terminal. */
function Source({ address, program }: { readonly address: string; readonly program: string }) {
	const { t } = useMessages(messages);
	return (
		<>
			{program === "" ? null : <span>{program}</span>}
			<span>
				{t("paneChip")} {address}
			</span>
		</>
	);
}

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
	head,
	idle,
	ready,
}: {
	readonly left: LeftSend;
	readonly box: MessageBox;
	readonly head: Head;
	readonly idle: boolean;
	/** Whether a message can go now. */
	readonly ready: boolean;
}) {
	const { t } = useMessages(messages);
	/** The picture that the owner sees here. */
	const [seen, setSeen] = useState<string>();
	const noteId = useId();
	const { image, note, outcome } = sent;
	const why = outcome === null ? "" : outcomeText(outcome, t);
	const commandWaits = useNew(sent) || head.commandWaits;
	const open = isOpen(sent);
	const pictured = inBox || image === undefined || seen === image;
	const held = sent.held !== undefined;
	const here = sent.session === head.session && sent.held === head.terminal;
	const release = useEffectEvent(() => box.release(sent));
	// A lock alone is not enough: a tab can wake up after another tab sent it. release reads the record again.
	const due = held && here && idle && pictured;
	const lock = `${hcChatPlugin.id("sent")}:${sent.id}`;
	// biome-ignore lint/correctness/useExhaustiveDependencies: the counter can advance between two idle views
	useEffect(() => {
		if (!due || !navigator.locks) return;
		let open = true;
		void navigator.locks.request(lock, () => {
			if (open) release();
		});
		return () => {
			open = false;
		};
	}, [due, lock, head.coreTurn]);
	const change = (act: (sent: Sent) => void) => {
		if (held && navigator.locks) void navigator.locks.request(lock, () => act(sent));
		else act(sent);
	};
	// The text is in the box, and leaves it by the owner's hand.
	if (!open && inBox)
		return (
			<p className={notice.status} data-tone="bad">
				{t("notSent", why)}
			</p>
		);
	const waits = held && here;
	const state = (
		<output className={waits ? styles.waits : notice.status} data-tone={waits ? undefined : "warn"}>
			<span>
				{waits ? <Icon name="clock" size="small" /> : null}
				{waits
					? t("held")
					: held
						? t("notSent", t("why.other_session"))
						: open
							? t("unsure", commandWaits ? t("commandWaits") : why)
							: t("notSent", why)}
			</span>
			<span className={styles.noticeActions}>
				{open ? (
					<button
						className={look.button}
						data-hc-send-again=""
						disabled={!ready || !pictured || commandWaits}
						onClick={() => box.sendAgain(sent)}
						type="button"
					>
						{t("sendAgain")}
					</button>
				) : (
					<button
						className={look.button}
						data-hc-take-back=""
						disabled={box.said.kind === "sending" || (image !== undefined && !box.takesPicture)}
						onClick={() => change(box.takeBack)}
						type="button"
					>
						{t(held ? "editHeld" : "takeBack")}
					</button>
				)}
				<button className={look.button} onClick={() => change(box.drop)} type="button">
					{t("drop")}
				</button>
			</span>
		</output>
	);
	// A message that waits stands above its state, as the prompt that it will be. The picture keeps its place in the tree.
	return (
		<>
			{waits ? null : state}
			{inBox || sent.text.trim() === "" ? null : (
				// biome-ignore lint/a11y/noNoninteractiveTabindex: a scroller must take the keyboard
				<p className={styles.bubble} data-hc-unsettled="" tabIndex={0}>
					{held ? sent.text : t("unsettled", sent.text)}
				</p>
			)}
			{inBox || image === undefined ? null : (
				<div className={styles.waitingPicture}>
					<Picture noteId={noteId} onRead={(shown) => setSeen(shown ? image : undefined)} path={image} />
					<PictureNote id={noteId} note={note} />
				</div>
			)}
			{waits ? state : null}
		</>
	);
}

/** That the last message is on its way, or went in. "Delivered" goes when the owner writes the next one. */
function Progress({ said, written }: { readonly said: Said; readonly written: boolean }) {
	const { t } = useMessages(messages);
	const isShown = said.kind === "sending" || (said.kind === "delivered" && !written);
	return <output className={styles.progress}>{isShown ? t(said.kind) : null}</output>;
}

/** Why the last message did not go out. */
function Refused({ said, written }: { readonly said: Said; readonly written: boolean }) {
	const { t } = useMessages(messages);
	const why =
		said.kind === "noRoom"
			? t("noRoom")
			: said.kind === "refused" && written
				? outcomeText(said.outcome, t)
				: undefined;
	return why === undefined ? null : (
		<p className={notice.status} data-tone="bad">
			{t("notSent", why)}
		</p>
	);
}

/** The session, not the last click, names the model. Without the start plugin it stays a label. */
function Model({
	head,
	idle,
	machine,
	plain,
}: {
	readonly head: Head;
	readonly idle: boolean;
	readonly machine: string | null;
	readonly plain: HeldThread["plain"];
}) {
	const { t } = useMessages(messages);
	const Choice = useComponent(ModelChoice);
	const change = useAction(plain);
	const [failure, setFailure] = useState<string>();
	const { program, model, level, session } = head;
	if (!Choice || program !== "pi")
		return (
			<span className={styles.model}>
				<span className={styles.name}>{model}</span>
				<Level level={level} />
			</span>
		);
	const choose = (name: string) => {
		void change.run(async (ctx) => {
			setFailure(undefined);
			const result = await outcomeOf(plain.send({ session, text: `/model ${name}`, when: "model" }, ctx));
			if (result.result !== "accepted") setFailure(outcomeText(result, t));
		});
	};
	return (
		<>
			<span className={styles.model}>
				<span className={styles.name}>
					<Choice
						disabled={!idle || change.pending}
						label={t("model")}
						machine={machine}
						onPick={choose}
						program={program}
						value={model}
					/>
				</span>
				<Level level={level} />
			</span>
			{failure ? (
				<output className={`${notice.status} ${styles.barNote}`} data-tone="bad">
					{failure}
				</output>
			) : null}
		</>
	);
}

/** The thinking level beside the model, as the session file names it. */
function Level({ level }: { readonly level: string }) {
	const { t } = useMessages(messages);
	return level === "" ? null : (
		<span className={styles.level}>
			{" · "}
			<span className={notice.srOnly}>{t("level")} </span>
			{level}
		</span>
	);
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
			{outcome === undefined || action.pending ? null : (
				<p className={`${notice.status} ${styles.barNote}`}>{stopText(outcome, t)}</p>
			)}
			{running || action.pending ? (
				<button
					aria-label={t("stop")}
					className={styles.stop}
					data-hc-stop=""
					disabled={!running || action.pending}
					onClick={stop}
					title={t("stop")}
					type="button"
				/>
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
