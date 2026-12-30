// The chat under the columns: one line to ask in, folded with a few examples, open with the last question and its
// answer above it. The columns get smaller for it; it covers nothing.

import { Button, Input } from "@earendil-works/elanor-react";
import { uuidv7 } from "@earendil-works/pi-roam/v1";
import { useMessages } from "@earendil-works/pi-roam/v1/web";
import { type FormEvent, useCallback, useRef, useState } from "react";
import styles from "./chat.module.css";
import { AnswerView } from "./chat-answer.tsx";
import type { PressOf } from "./chat-press.ts";
import { useChatView } from "./chat-view.ts";
import { localTime } from "./entered.ts";
import { type BoardViewPrefs, viewOf } from "./filter.ts";
import { type HeldChat, useChat } from "./hold.ts";
import { messages } from "./messages.ts";
import { TICKETS_MAX } from "./own-chat.ts";
import { PromptNames } from "./prompt-buttons.tsx";
import { commandIn, type OpenPrompt } from "./prompts.ts";
import { siteSeen, useWrite } from "./use-write.ts";

/** What the chat gets of the board around it. */
export type ChatLineProps = Omit<PressOf, "stateAt" | "mark"> & {
	/** The ticket beside the board. */
	readonly open: string | null;
	readonly onOpen: (key: string) => void;
	readonly prefs: BoardViewPrefs;
	readonly setPrefs: (next: BoardViewPrefs) => void;
	/** The keys of the cards that show, for a board with more tickets than go along. */
	readonly shownKeys: () => string[];
	readonly onSettings: () => void;
	/** Opens the sheet of a prompt. */
	readonly onPrompt: (prompt: OpenPrompt) => void;
};

/** The chat, once the server has it. */
export function ChatLine(props: ChatLineProps) {
	const { t } = useMessages(messages);
	const hold = useChat(props.board.id);
	switch (hold.kind) {
		case "loading":
			return <section aria-busy="true" aria-label={t("chatLabel")} className={styles.chat} />;
		case "ready":
			return <Line {...props} chat={hold.held} />;
		// The board goes on without it.
		case "failed":
		case "unavailable":
			return null;
	}
}

function Line({
	chat,
	open,
	prefs,
	setPrefs,
	shownKeys,
	onSettings,
	onPrompt,
	...around
}: ChatLineProps & { readonly chat: HeldChat }) {
	const { t } = useMessages(messages);
	const { board, held } = around;
	const write = useWrite(chat);
	const input = useRef<HTMLInputElement>(null);
	const [text, setText] = useState("");
	const [why, setWhy] = useState<string>();
	const { model, last } = chat.data;
	const view = useChatView(board.id, last, prefs, setPrefs);
	const isWorking = last?.state.kind === "working";
	const onEnd = useCallback(() => {
		// On a phone the focus would bring the keyboard over the board.
		if (!window.matchMedia("(pointer: coarse)").matches) input.current?.focus();
	}, []);

	const ask = async (words: string) => {
		const command = commandIn(words, open);
		if (command !== undefined) {
			setWhy(
				command.kind === "open" ? undefined : t(command.kind === "unknown" ? "promptUnknown" : "promptNoTicket"),
			);
			if (command.kind !== "open") return;
			setText("");
			return onPrompt(command.prompt);
		}
		if (words === "" || isWorking || write.pending || model.kind !== "model") return;
		const id = uuidv7();
		const shown = board.tickets.length > TICKETS_MAX ? shownKeys() : [];
		const today = localTime(new Date().toISOString()).slice(0, "2026-12-31".length);
		const asked = { id, site: siteSeen(held), text: words, open, shown, view: viewOf(prefs), today };
		setWhy(undefined);
		const ended = await write.send((ctx) => chat.plain.ask(asked, ctx));
		// Also after a lost link: the server can be at work on it.
		if (ended.kind === "done" || ended.kind === "lost") view.asked(id);
		if (ended.kind === "done") setText((now) => (now.trim() === words ? "" : now));
		else setWhy(ended.kind === "failed" ? ended.error : t(ended.kind === "lost" ? "writeLost" : "writeOffline"));
	};
	const examples = [
		t("chatExampleLate"),
		...board.columns
			.filter(({ stage }) => stage === "done")
			.slice(0, 1)
			.map(({ name }) => t("chatExampleLanes", name)),
		t("chatExampleNobody"),
		t("chatExampleWhat"),
	];

	return (
		<section aria-label={t("chatLabel")} className={styles.chat} data-jb-chat={last === null ? "folded" : "open"}>
			{last === null ? (
				model.kind === "model" ? (
					<div className={styles.examples}>
						<span>{t("chatTry")}</span>
						{examples.map((words) => (
							<Button
								className={styles.example}
								data-jb-chat-example=""
								density="compact"
								hierarchy="secondary"
								key={words}
								onClick={() => void ask(words)}
							>
								{words}
							</Button>
						))}
					</div>
				) : null
			) : (
				<div className={styles.answer} data-jb-answer={last.state.kind}>
					<header className={styles.answerHead}>
						<p className={styles.question}>{last.text}</p>
						<Button
							data-jb-chat-close=""
							density="compact"
							disabled={isWorking}
							hierarchy="tertiary"
							onClick={() => {
								void write
									.send((ctx) => chat.plain.close({ id: last.id }, ctx))
									.then((ended) => setWhy(ended.kind === "failed" ? ended.error : undefined));
								onEnd();
							}}
						>
							{t("chatClose")}
						</Button>
					</header>
					<div className={styles.answerBody}>
						{last.state.kind === "done" ? (
							<AnswerView
								{...around}
								answer={last.state.answer}
								chat={chat}
								id={last.id}
								key={last.id}
								onEnd={onEnd}
								view={view}
							/>
						) : (
							<>
								<output className={last.state.kind === "failed" ? styles.failed : styles.quiet}>
									{last.state.kind === "failed"
										? t("chatWhy", last.state.why)
										: t(last.state.kind === "working" ? "chatWorking" : "chatStopped")}
								</output>
								{last.state.kind === "working" ? (
									<span aria-hidden="true" className={styles.working} />
								) : (
									<Button
										className={styles.back}
										data-jb-chat-again=""
										hierarchy="secondary"
										onClick={() => void ask(last.text)}
									>
										{t("chatAskAgain")}
									</Button>
								)}
							</>
						)}
					</div>
				</div>
			)}
			{why === undefined ? null : (
				<p className={styles.failed} role="alert">
					{why}
				</p>
			)}
			{model.kind === "model" && model.from === "sessions" ? (
				<p className={styles.quiet} data-jb-chat-model="">
					{t("chatOtherModel", model.name)}
				</p>
			) : null}
			{model.kind === "none" ? (
				<div className={styles.off} data-jb-chat-off="">
					<p>{t("chatNoModel")}</p>
					<Button hierarchy="secondary" onClick={onSettings}>
						{t("chatSignIn")}
					</Button>
				</div>
			) : (
				<>
					<PromptNames
						onPick={(name) => {
							setText(open === null ? `/${name} ` : `/${name} ${open}`);
							input.current?.focus();
						}}
						typed={text}
					/>
					<form
						className={styles.line}
						onSubmit={(event: FormEvent) => {
							event.preventDefault();
							void ask(text.trim());
						}}
					>
						<Input
							aria-label={open === null ? t("chatPlaceholder") : t("chatPlaceholderTicket", open)}
							autoComplete="off"
							className={styles.input}
							data-jb-chat-input=""
							disabled={model.kind === "reading"}
							enterKeyHint="send"
							maxLength={4_000}
							onValueChange={setText}
							placeholder={
								model.kind === "reading"
									? t("chatReadingModel")
									: open === null
										? t("chatPlaceholder")
										: t("chatPlaceholderTicket", open)
							}
							ref={input}
							value={text}
						/>
						{isWorking ? (
							<Button
								data-jb-chat-stop=""
								hierarchy="secondary"
								key="stop"
								onClick={() => void write.send((ctx) => chat.plain.stop({ id: last.id }, ctx))}
								type="button"
							>
								{t("chatStop")}
							</Button>
						) : (
							<Button
								data-jb-chat-ask=""
								disabled={text.trim() === "" || model.kind !== "model"}
								hierarchy="primary"
								key="ask"
								pending={write.pending}
								type="submit"
							>
								{t("chatAsk")}
							</Button>
						)}
					</form>
				</>
			)}
		</section>
	);
}
