// One row of a thread: a prompt bubble, an answer in Markdown, a tool call or thought step, or a read-only question card.
// Built from `topic/gui-chatpage`'s version to preserve `memo`, `plain`, and `action.overlap`.

import { Collapsible } from "@earendil-works/elanor-react";
import { ErrorLine, type Held, useAction, useMessages } from "@earendil-works/pi-roam/v1/web";
import { memo, type ReactNode, useEffect, useEffectEvent, useRef, useState } from "react";
import { Answer } from "./answer.tsx";
import { CopyButton } from "./copy-button.tsx";
import { splitImages } from "./image-lines.ts";
import look from "./look.module.css";
import { messages } from "./messages.ts";
import type { HcThread, Question, Row } from "./own.ts";
import { Picture } from "./picture.tsx";
import styles from "./row-view.module.css";
import { Icon } from "./sprite.tsx";

/** The page's hold of a thread. */
export type HeldThread = Held<typeof HcThread, readonly ["head", "list"]>;

type RowProps = {
	readonly row: Row;
	/** What calls the thread. The same object while the page holds it; the hold itself is a new one at each change. */
	readonly plain: HeldThread["plain"];
	/** `false` for a call that ran or a question that waited when the link was lost. */
	readonly current: boolean;
	/** Whether the agent runs on the Pi's machine: a path in a chat of another one names a file there. */
	readonly local: boolean;
	/** The terminal page address for this agent when `tenant.hc-terminal` is installed. */
	readonly screenHref: string | undefined;
	/** Whether it is one of the steps under the line of a run (`StepsLine`). */
	readonly step: boolean;
	/** Whether a step or a thought is unfolded. */
	readonly open: boolean;
	/** Whether folding it takes it off the page, behind the line of its run. */
	readonly leaves: boolean;
	readonly onFold: (key: string, open: boolean) => void;
	/** The local day now (`Date.toDateString`): a time of another day shows its date. */
	readonly day: string;
	/** Takes the row's element when it mounts, and gives back what lets go of it. The same function for the life of the view. */
	readonly mounted: (element: HTMLElement | null) => (() => void) | undefined;
};

/** One row. Drawn again only when its row or the day changes. */
export const RowView = memo(function RowView(props: RowProps) {
	const { row, step, mounted } = props;
	const { t } = useMessages(messages);
	return (
		<div
			className={styles.row}
			data-hc-row={row.item.kind}
			data-key={row.key}
			data-step={step ? "" : undefined}
			ref={mounted}
		>
			<ItemView {...props} />
			{row.cut ? <p className={styles.cut}>{t("cut")}</p> : null}
		</div>
	);
});

function ItemView(props: RowProps) {
	const { row, current, local, day } = props;
	const { t } = useMessages(messages);
	const { item } = row;
	switch (item.kind) {
		case "prompt": {
			const { text, images } = local ? splitImages(item.text) : { text: item.text, images: [] };
			return (
				<div className={styles.owner}>
					<span className={item.from === "" ? styles.own : styles.fromMeta}>
						{item.from === "" ? t("you") : t("fromHc", item.from)}
					</span>
					<div className={styles.pill}>
						{text === "" ? null : <div className={styles.prompt}>{text}</div>}
						{images.length === 0 ? null : (
							<div className={styles.pictures}>
								{images.map((path, index) => (
									// biome-ignore lint/suspicious/noArrayIndexKey: a message can name one picture twice
									<Picture key={index} path={path} />
								))}
							</div>
						)}
					</div>
					<span className={styles.fromMeta}>
						<Written at={row.at} day={day} />
					</span>
				</div>
			);
		}
		case "notice":
			return <p className={styles.notice}>{item.text}</p>;
		case "message":
			return (
				<div className={styles.answer}>
					<Answer text={item.text} />
					<div className={styles.replyActions}>
						<CopyButton dataCopy label={t("copyMarkdown")} value={item.text} />
						{props.screenHref === undefined ? null : (
							<a
								aria-label={t("openTerminal")}
								className={look.bevel}
								href={props.screenHref}
								title={t("openTerminal")}
							>
								<Icon name="term" size="small" />
								{t("terminal")}
							</a>
						)}
						<Written at={row.at} day={day} />
					</div>
				</div>
			);
		case "thinking":
			return (
				<Fold {...props} icon={<Icon name="think" size="step" />} size={item.size}>
					<span className={styles.verb}>{t("thinking")}</span>
				</Fold>
			);
		case "tool": {
			const status = current ? item.status : "unknown";
			const iconName = item.status === "error" ? "err" : item.tool === "Read" ? "file" : "term";
			return (
				<Fold {...props} head={item.header} icon={<Icon name={iconName} size="step" />} size={item.size}>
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
					<div className={styles.qHead}>
						<p className={styles.qEyebrow}>
							<span aria-hidden="true" className={styles.qLamp}>
								<Icon name="q" />
							</span>
							<b>{t("asksYou")}</b>
						</p>
						{item.questions.length > 0 ? <QuestionHeading question={item.questions[0]!} /> : null}
					</div>
					<Questions questions={item.questions} skipFirstHead />
					{item.state === "open" && current ? (
						<div className={styles.questionFoot}>
							<p className={styles.hint}>{t("inTerminal")}</p>
						</div>
					) : null}
					{item.state === "cancelled" ? (
						<div className={styles.questionFoot}>
							<p className={styles.hint}>{t("cancelled")}</p>
						</div>
					) : null}
				</div>
			);
	}
}

/** The line of the run of steps `run`: how many they are. A press shows or hides them below it. */
export const StepsLine = memo(function StepsLine({
	run,
	count,
	ms,
	open,
	onOpen,
}: {
	readonly run: string;
	readonly count: number;
	readonly ms: number | null;
	readonly open: boolean;
	readonly onOpen: (run: string, open: boolean) => void;
}) {
	const { t } = useMessages(messages);
	return (
		<button
			aria-expanded={open}
			className={`${look.bevel} ${styles.steps}`}
			data-hc-fold=""
			data-hc-steps=""
			onClick={() => onOpen(run, !open)}
			type="button"
		>
			<span aria-hidden="true" className={styles.chevron}>
				<Icon name="chev" size="small" />
			</span>
			{ms === null ? t("steps", count) : t("stepsTook", count, ms)}
		</button>
	);
});

function QuestionHeading({ question }: { readonly question: Question }) {
	const { t } = useMessages(messages);
	return (
		<h4 className={styles.qTitle}>
			<span className={styles.questionHead}>{question.header || t("question")}</span>
			{question.text}
		</h4>
	);
}

/** Questions as read-only text matching servr's dashed option rows. */
export function Questions({
	questions,
	skipFirstHead = false,
}: {
	readonly questions: readonly Question[];
	readonly skipFirstHead?: boolean;
}) {
	const { t } = useMessages(messages);
	return questions.map((question, index) => (
		// The questions of one request never change their order.
		// biome-ignore lint/suspicious/noArrayIndexKey: two questions can have the same text
		<div className={styles.asked} key={index}>
			{skipFirstHead && index === 0 ? null : (
				<div className={styles.qHead}>
					<QuestionHeading question={question} />
				</div>
			)}
			{question.options.length === 0 ? null : (
				<div className={styles.askedBody}>
					<ol className={styles.options}>
						{question.options.map((option, at) => (
							// biome-ignore lint/suspicious/noArrayIndexKey: two options can have the same label
							<li className={styles.optRo} key={at}>
								<span aria-hidden="true" className={styles.optMarker}>
									{at + 1}.
								</span>
								<span>
									<b className={styles.optLabel}>{option.label}</b>
									{option.description === "" ? null : (
										<small className={styles.description}>{option.description}</small>
									)}
								</span>
							</li>
						))}
					</ol>
				</div>
			)}
			{question.answer === "" ? null : <p className={styles.answeredInline}>{t("answer", question.answer)}</p>}
		</div>
	));
}

/** When a row was written; nothing when the bridge gave no time. */
function Written({ at, day }: { readonly at: number | null; readonly day: string }) {
	const { t } = useMessages(messages);
	if (at === null) return null;
	const date = new Date(at);
	const today = date.toDateString() === day;
	return <time dateTime={date.toISOString()}>{t(today ? "today" : "dated", at)}</time>;
}

/** One line that unfolds to `head` and the row's long text. */
function Fold({
	row: { key },
	open,
	leaves,
	onFold,
	size,
	plain,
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
	const action = useAction(plain);
	const { t } = useMessages(messages);
	/** Another number for each read. The next text is asked for also while one is on its way, and only the latest counts. */
	const latest = useRef(0);
	const read = useEffectEvent(() => {
		latest.current += 1;
		const mine = latest.current;
		return action.overlap(async (ctx) => {
			try {
				const text = await plain.body({ key }, ctx);
				if (latest.current === mine) setBody(text);
			} catch (error) {
				if (latest.current === mine) throw error;
			}
		});
	});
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
					<Icon name="chev" size="small" />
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
