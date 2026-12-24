// One row of a thread: a prompt, an answer, or a tool call or a thought folded to one line. Its long text comes from
// the server when it is unfolded.

import { Collapsible, CopyButton, Message } from "@earendil-works/elanor-react";
import {
	BuildIcon,
	ChevronRightIcon,
	ErrorIcon,
	ErrorLine,
	type Held,
	NeurologyIcon,
	useAction,
	useMessages,
} from "@earendil-works/pi-roam/v1/web";
import { memo, type ReactNode, useEffect, useEffectEvent, useRef, useState } from "react";
import { Answer } from "./answer.tsx";
import { splitImages } from "./image-lines.ts";
import { messages } from "./messages.ts";
import type { HcThread, Question, Row } from "./own.ts";
import { Picture } from "./picture.tsx";
import styles from "./row-view.module.css";

/** The page's hold of a thread. */
export type HeldThread = Held<typeof HcThread, readonly ["head", "list"]>;

type RowProps = {
	readonly row: Row;
	readonly held: HeldThread;
	/** `false` for a call that ran or a question that waited when the link was lost. */
	readonly current: boolean;
	/** Whether the agent runs on the Pi's machine: a path in a chat of another one names a file there. */
	readonly local: boolean;
	/** Whether it is one of the steps under the line of a run (`StepsLine`). */
	readonly step: boolean;
	/** Whether a step or a thought is unfolded. */
	readonly open: boolean;
	/** Whether folding it takes it off the page, behind the line of its run. */
	readonly leaves: boolean;
	readonly onFold: (key: string, open: boolean) => void;
};

/** One row. Drawn again only when its row changes. */
export const RowView = memo(function RowView(props: RowProps) {
	const { row, step } = props;
	const { t } = useMessages(messages);
	return (
		<div className={styles.row} data-hc-row={row.item.kind} data-key={row.key} data-step={step ? "" : undefined}>
			<ItemView {...props} />
			{row.cut ? <p className={styles.cut}>{t("cut")}</p> : null}
		</div>
	);
});

function ItemView(props: RowProps) {
	const { row, current, local } = props;
	const { t } = useMessages(messages);
	const { item } = row;
	switch (item.kind) {
		case "prompt": {
			const { text, images } = local ? splitImages(item.text) : { text: item.text, images: [] };
			return (
				<Message.Root align="end">
					<Message.Bubble className={styles.pill}>
						<Message.Sender className={item.from === "" ? styles.own : undefined}>
							{item.from || t("you")}
						</Message.Sender>
						{text === "" ? null : <div className={styles.prompt}>{text}</div>}
						{images.length === 0 ? null : (
							<div className={styles.pictures}>
								{images.map((path, index) => (
									// biome-ignore lint/suspicious/noArrayIndexKey: a message can name one picture twice
									<Picture key={index} path={path} />
								))}
							</div>
						)}
					</Message.Bubble>
					<Message.Footer>
						<Written at={row.at} />
					</Message.Footer>
				</Message.Root>
			);
		}
		case "notice":
			return <p className={styles.notice}>{item.text}</p>;
		case "message":
			return (
				<div className={styles.answer}>
					<Answer text={item.text} />
					<div className={styles.written}>
						<CopyButton
							aria-label={t("copy")}
							copiedLabel={t("copied")}
							data-hc-copy=""
							errorLabel={t("notCopied")}
							value={item.text}
						/>
						<Written at={row.at} />
					</div>
				</div>
			);
		case "thinking":
			return (
				<Fold {...props} icon={<NeurologyIcon />} size={item.size}>
					<span className={styles.verb}>{t("thinking")}</span>
				</Fold>
			);
		case "tool": {
			const status = current ? item.status : "unknown";
			return (
				<Fold
					{...props}
					head={item.header}
					icon={item.status === "error" ? <ErrorIcon /> : <BuildIcon />}
					size={item.size}
				>
					<span className={styles.verb}>{item.tool}</span>
					<span className={styles.arg}>{item.arg || item.header}</span>
					{item.status === "ok" ? null : (
						<span className={styles.status} data-status={status}>
							{t(item.status === "error" ? "failed" : status === "running" ? "running" : "noResult")}
						</span>
					)}
				</Fold>
			);
		}
		case "question":
			return (
				<div className={styles.question} data-state={item.state}>
					<Questions questions={item.questions} />
					{item.state === "open" && current ? <p className={styles.hint}>{t("inTerminal")}</p> : null}
					{item.state === "cancelled" ? <p className={styles.hint}>{t("cancelled")}</p> : null}
				</div>
			);
	}
}

/** The line of a run of steps: how many they are. A press shows or hides them below it. */
export function StepsLine({
	count,
	ms,
	open,
	onOpen,
}: {
	readonly count: number;
	readonly ms: number | null;
	readonly open: boolean;
	readonly onOpen: (open: boolean) => void;
}) {
	const { t } = useMessages(messages);
	return (
		<button
			aria-expanded={open}
			className={`${styles.line} ${styles.steps}`}
			data-hc-fold=""
			data-hc-steps=""
			onClick={() => onOpen(!open)}
			type="button"
		>
			{ms === null ? t("steps", count) : t("stepsTook", count, ms)}
			<span aria-hidden="true" className={styles.chevron}>
				<ChevronRightIcon />
			</span>
		</button>
	);
}

/** Questions as text: nothing here can be pressed. */
export function Questions({ questions }: { readonly questions: readonly Question[] }) {
	const { t } = useMessages(messages);
	return questions.map((question, index) => (
		// The questions of one request never change their order.
		// biome-ignore lint/suspicious/noArrayIndexKey: two questions can have the same text
		<div className={styles.asked} key={index}>
			<p className={styles.questionHead}>{question.header || t("question")}</p>
			<div className={styles.prompt}>{question.text}</div>
			{question.options.length === 0 ? null : (
				<ul className={styles.options}>
					{question.options.map((option, at) => (
						// biome-ignore lint/suspicious/noArrayIndexKey: two options can have the same label
						<li key={at}>
							{option.label}
							{option.description === "" ? null : (
								<span className={styles.description}> {option.description}</span>
							)}
						</li>
					))}
				</ul>
			)}
			{question.answer === "" ? null : <p className={styles.prompt}>{t("answer", question.answer)}</p>}
		</div>
	));
}

/** When a row was written; nothing when the bridge gave no time. */
function Written({ at }: { readonly at: number | null }) {
	const { t } = useMessages(messages);
	if (at === null) return null;
	const date = new Date(at);
	const today = date.toDateString() === new Date().toDateString();
	return <time dateTime={date.toISOString()}>{t(today ? "today" : "dated", at)}</time>;
}

/** One line that unfolds to `head` and the row's long text. */
function Fold({
	row: { key },
	open,
	leaves,
	onFold,
	size,
	held,
	icon,
	head = "",
	children,
}: RowProps & {
	readonly size: number;
	readonly icon: ReactNode;
	readonly head?: string;
	readonly children: ReactNode;
}) {
	const trigger = useRef<HTMLButtonElement>(null);
	const [body, setBody] = useState<string | null>();
	const action = useAction(held);
	const { t } = useMessages(messages);
	const read = useEffectEvent(() => action.run(async (ctx) => setBody(await held.plain.body({ key }, ctx))));
	// The text of a call that runs or of a thought that goes on changes: `size` tells it.
	useEffect(() => {
		if (open && size > 0) void read();
	}, [open, size]);
	const onOpenChange = (next: boolean) => {
		// The focus would go with the row, and the next Tab would start at the top of the page.
		if (!next && leaves) focusRunOf(trigger.current);
		onFold(key, next);
	};
	return (
		<Collapsible.Root data-hc-fold="" onOpenChange={onOpenChange} open={open}>
			<Collapsible.Trigger className={styles.line} ref={trigger}>
				<span aria-hidden="true" className={styles.icon}>
					{icon}
				</span>
				{children}
				<span aria-hidden="true" className={styles.chevron}>
					<ChevronRightIcon />
				</span>
			</Collapsible.Trigger>
			<Collapsible.Panel className={styles.panel}>
				{head === "" ? null : <pre className={styles.code}>{head}</pre>}
				{size === 0 ? <p className={styles.hint}>{t("noOutput")}</p> : null}
				{body === null ? <p className={styles.hint}>{t("gone")}</p> : null}
				{body ? (
					// Can scroll, so it takes the keyboard.
					// biome-ignore lint/a11y/noNoninteractiveTabindex: a scroller must take the keyboard
					<pre className={styles.code} tabIndex={0}>
						{body}
					</pre>
				) : null}
				<ErrorLine text={action.error} />
			</Collapsible.Panel>
		</Collapsible.Root>
	);
}

/** Gives the focus to the line of the run that the step of `trigger` belongs to. */
function focusRunOf(trigger: Element | null) {
	let above = trigger?.closest("[data-hc-row]")?.previousElementSibling;
	while (above && !above.matches("[data-hc-steps]")) above = above.previousElementSibling;
	if (above instanceof HTMLElement) above.focus();
}
