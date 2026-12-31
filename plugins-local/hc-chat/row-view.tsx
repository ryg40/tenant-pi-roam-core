// One row of a thread: a prompt bubble, an answer in Markdown, a tool call or thought step, or a read-only question card.
// Built from `topic/gui-chatpage`'s version to preserve `memo`, `plain`, and `action.overlap`.

import { Collapsible } from "@earendil-works/elanor-react";
import { ErrorLine, type Held, useAction, useMessages } from "@earendil-works/pi-roam/v1/web";
import { memo, type ReactNode, useEffect, useEffectEvent, useLayoutEffect, useRef, useState } from "react";
import { Answer } from "./answer.tsx";
import { CopyButton } from "./copy-button.tsx";
import { type RemovedPicture, splitImages, splitRemoved } from "./image-lines.ts";
import look from "./look.module.css";
import { messages } from "./messages.ts";
import type { HcThread, Question, ChatRow as Row } from "./own.ts";
import { Picture } from "./picture.tsx";
import styles from "./row-view.module.css";
import { Icon } from "./sprite.tsx";
import { actionOf, workOf } from "./steps.ts";

/** The page's hold of a thread. */
export type HeldThread = Held<typeof HcThread, readonly ["head", "list"]>;

type RowProps = {
	readonly row: Row;
	/** Turns outside the live window, after the most recent handoff. */
	readonly gap: number;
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
	/** How long a step alone took, or `null`: a step of a run has no time of its own. */
	readonly ms: number | null;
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
			const parts = splitRemoved(text);
			const words = parts.filter((part) => typeof part === "string").join("\n");
			return (
				<div className={styles.owner}>
					{item.from === "" ? <span className={styles.own}>{t("you")}</span> : null}
					{images.length === 0 ? null : (
						<div className={styles.pictures}>
							{images.map((path, index) => (
								// biome-ignore lint/suspicious/noArrayIndexKey: a message can name one picture twice
								<Picture key={index} path={path} />
							))}
						</div>
					)}
					{item.from !== "" ? (
						<AgentPrompt from={item.from} parts={parts} words={words} />
					) : text === "" ? null : (
						<OwnPrompt parts={parts} text={text} />
					)}
					<div className={styles.meta}>
						<Written at={row.at} day={day} />
						{words === "" ? null : (
							<CopyButton className={look.quiet} compact label={t("copyText")} value={words} />
						)}
					</div>
				</div>
			);
		}
		case "handoff":
			return (
				<div className={styles.handoff}>
					<div className={look.divider}>
						<span>
							{t("handoff", item.from, item.to)} · <Written at={row.at} day={day} />
						</span>
					</div>
					{item.file === "missing" ? <div>{t("priorMissing")}</div> : null}
					{item.file === "remote" ? <div>{t("priorRemote")}</div> : null}
					{props.gap > 0 ? <div>{t("notShown", props.gap)}</div> : null}
				</div>
			);
		case "notice":
			return <p className={styles.notice}>{item.text}</p>;
		case "message":
			return (
				<>
					<Answer text={item.text} />
					<div className={styles.meta}>
						<CopyButton className={look.quiet} compact dataCopy label={t("copyMarkdown")} value={item.text} />
						{props.screenHref === undefined ? null : (
							<a
								aria-label={t("openTerminal")}
								className={`${look.button} ${look.quiet}`}
								href={props.screenHref}
								title={t("openTerminal")}
							>
								<Icon name="term" size="small" />
							</a>
						)}
						<Written at={row.at} day={day} />
					</div>
				</>
			);
		case "thinking":
			return (
				<Fold {...props} item={item}>
					<StepIcon action="think" />
					<span className={styles.words}>{t("thinking")}</span>
				</Fold>
			);
		case "tool":
			return (
				<Fold {...props} item={item}>
					<Call call={item} current={current} />
				</Fold>
			);
		case "question":
			if (row.n < 0) return <Questions questions={item.questions} />;
			return (
				<div className={styles.question} data-state={item.state}>
					<div className={styles.questionHead}>
						<Icon name="q" />
						<b>{t("asksYou")}</b>
						<span>{item.questions[0]?.header}</span>
					</div>
					<Questions questions={item.questions} skipFirstHead />
					{item.state === "open" && current ? <p className={styles.hint}>{t("inTerminal")}</p> : null}
					{item.state === "cancelled" ? <p className={styles.hint}>{t("cancelled")}</p> : null}
				</div>
			);
	}
}

/** A text as `splitRemoved` gives it. */
type Parts = readonly (string | RemovedPicture)[];

/** The text of `parts`, with a small note in place of each picture that is no longer there. */
function WithNotes({ parts }: { readonly parts: Parts }) {
	const { t } = useMessages(messages);
	return parts.map((part, index) =>
		typeof part === "string" ? (
			part
		) : (
			// biome-ignore lint/suspicious/noArrayIndexKey: the parts of a text have no other name
			<span className={styles.removed} data-hc-removed="" key={index}>
				{t("pictureRemoved", part)}
			</span>
		),
	);
}

/** From this many lines on, a prompt starts folded, to half of them at most (`.folded`). */
const TALL = 16;

/** About how many characters a line of a prompt has in the full column. */
const LINE = 80;

/** What the person wrote. A tall one starts folded, judged by its text: measuring would cost a layout for each row. */
function OwnPrompt({ parts, text }: { readonly parts: Parts; readonly text: string }) {
	const { t } = useMessages(messages);
	const [open, setOpen] = useState(false);
	const lines = text.split("\n").reduce((sum, { length }) => sum + Math.max(1, Math.ceil(length / LINE)), 0);
	const tall = lines >= TALL;
	return (
		<div className={styles.bubble}>
			<div className={tall && !open ? `${styles.prompt} ${styles.folded}` : styles.prompt}>
				<WithNotes parts={parts} />
			</div>
			{tall ? (
				<button
					aria-expanded={open}
					className={`${look.button} ${look.quiet} ${styles.more}`}
					data-hc-fold=""
					onClick={({ currentTarget }) => {
						setOpen(!open);
						// The button is at the end of the text: without this the folded prompt can lie above the window.
						if (open)
							requestAnimationFrame(() => currentTarget.parentElement?.scrollIntoView({ block: "nearest" }));
					}}
					type="button"
				>
					{t(open ? "showLess" : "showFull")}
				</button>
			) : null}
		</div>
	);
}

/** The characters of the folded line: more than the widest column shows, and not a whole report as the name of a button. */
const SUMMARY = 200;

/** What another agent sent: one line that unfolds, so that the person's own prompts are easy to find. */
function AgentPrompt(props: { readonly from: string; readonly parts: Parts; readonly words: string }) {
	const { from, parts, words } = props;
	const { t } = useMessages(messages);
	const [open, setOpen] = useState(false);
	const sender = <span className={styles.sender}>{t("fromHc", from)}</span>;
	if (parts.length === 0) return sender;
	return (
		<div className={styles.bubble} data-open={open ? "" : undefined}>
			<button
				aria-expanded={open}
				className={styles.promptHead}
				data-hc-fold=""
				onClick={() => setOpen(!open)}
				type="button"
			>
				{sender}
				<span className={styles.summary}>{open ? null : words.slice(0, SUMMARY)}</span>
				<Chevron />
			</button>
			{open ? (
				<div className={styles.prompt}>
					<WithNotes parts={parts} />
				</div>
			) : null}
		</div>
	);
}

/**
 * The line of the run of steps `run`: what they did, or while it is folded the step that runs. A press shows or hides
 * them below it.
 */
export const StepsLine = memo(
	function StepsLine({ run, rows, ms, open, current, onOpen }: StepsLineProps) {
		const { t } = useMessages(messages);
		const running = open ? [] : rows.map(({ item }) => item).filter(isRunning);
		const now = running.at(-1);
		const work = workOf(rows);
		return (
			<button
				aria-expanded={open}
				className={`${styles.line} ${styles.steps}`}
				data-hc-fold=""
				data-hc-steps={run}
				onClick={() => onOpen(run, !open)}
				type="button"
			>
				{now === undefined ? (
					<>
						<StepIcon action={work.length === 1 ? work[0]!.action : "other"} />
						<span className={styles.words}>{t("steps", work, rows.length)}</span>
						{ms === null ? null : <span className={styles.status}>{t("took", ms)}</span>}
					</>
				) : (
					<Call call={now} current={current} />
				)}
				{running.length > 1 ? <span className={styles.status}>{t("moreRunning", running.length - 1)}</span> : null}
				<Chevron />
			</button>
		);
	},
	// The list of rows is a new one at each change of the thread.
	(before, { rows, ...after }) =>
		before.run === after.run &&
		before.ms === after.ms &&
		before.open === after.open &&
		before.current === after.current &&
		before.onOpen === after.onOpen &&
		before.rows.length === rows.length &&
		before.rows.every((row, at) => row === rows[at]),
);

type StepsLineProps = {
	readonly run: string;
	readonly rows: readonly Row[];
	readonly ms: number | null;
	readonly open: boolean;
	/** As for a row: `false` when the link was lost, and nobody knows what runs. */
	readonly current: boolean;
	readonly onOpen: (run: string, open: boolean) => void;
};

type ToolCall = Extract<Row["item"], { kind: "tool" }>;

function isRunning(item: Row["item"]): item is ToolCall {
	return item.kind === "tool" && item.status === "running";
}

/** A tool call in a line: what it does with what, and that it failed or that its result is not known. */
function Call({ call, current }: { readonly call: ToolCall; readonly current: boolean }) {
	const { t } = useMessages(messages);
	const action = actionOf(call.tool);
	const live = current && call.status === "running";
	const what =
		action === "other"
			? `${call.tool} ${call.arg}`.trimEnd()
			: action === "run"
				? call.arg || call.tool
				: shortPath(call.arg || call.tool);
	return (
		<>
			<StepIcon action={action} failed={call.status === "error"} />
			<span className={styles.words} data-live={live ? "" : undefined}>
				{t("step", action, live ? "running" : call.status === "ok" ? "done" : "open", what)}
			</span>
			{live || call.status === "ok" ? null : (
				<span className={styles.status} data-status={call.status}>
					{t(call.status === "error" ? "failed" : "noResult")}
				</span>
			)}
		</>
	);
}

/** The last two parts of a long path: the line cuts its end, where the name of the file is. The open step has it whole. */
function shortPath(path: string): string {
	const parts = path.split("/");
	return parts.length > 3 ? `…/${parts.slice(-2).join("/")}` : path;
}

const ICONS = { edit: "edit", run: "term", read: "file", search: "find", other: "tool", think: "think" } as const;

function StepIcon({ action, failed = false }: { readonly action: keyof typeof ICONS; readonly failed?: boolean }) {
	return (
		<span aria-hidden="true" className={styles.icon} data-failed={failed ? "" : undefined}>
			<Icon name={ICONS[action]} />
		</span>
	);
}

function Chevron() {
	return (
		<span aria-hidden="true" className={styles.chevron}>
			<Icon name="chev" size="small" />
		</span>
	);
}

/** Questions to read, with their choices and the answer. `skipFirstHead`: the topic of the first one stands above them. */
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
			<h4>
				{question.header === "" || (skipFirstHead && index === 0) ? null : <span>{question.header}</span>}
				{question.text}
			</h4>
			{question.options.length === 0 ? null : (
				<ol className={styles.options}>
					{question.options.map((option, at) => (
						// biome-ignore lint/suspicious/noArrayIndexKey: two options can have the same label
						<li key={at}>
							{option.label}
							{option.description === "" ? null : <small>{option.description}</small>}
						</li>
					))}
				</ol>
			)}
			{question.answer === "" ? null : <p className={styles.answered}>{t("answer", question.answer)}</p>}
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

/** The line of a step, which unfolds to its long text: a call with its output, or a thought. */
function Fold({
	row: { key, at },
	item,
	day,
	open,
	leaves,
	ms,
	onFold,
	plain,
	children,
}: RowProps & {
	readonly item: Extract<Row["item"], { kind: "tool" | "thinking" }>;
	readonly children: ReactNode;
}) {
	const { size } = item;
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
	// A step alone goes behind the line of its run when the next one comes, and that line takes the focus over.
	useLayoutEffect(() => {
		const button = trigger.current;
		const column = button?.closest("[data-hc-row]")?.parentElement;
		return () => {
			if (button === null || document.activeElement !== button) return;
			queueMicrotask(() =>
				column?.querySelector<HTMLElement>(`[data-hc-steps="${CSS.escape(key)}"]`)?.focus({ preventScroll: true }),
			);
		};
	}, [key]);
	const onOpenChange = (next: boolean) => {
		// The focus would go with the row, and the next Tab would start at the top of the page.
		if (!next && leaves) focusRunOf(trigger.current);
		onFold(key, next);
	};
	const nothing =
		body === null
			? t("gone")
			: size > 0 || (item.kind === "tool" && item.status === "running")
				? null
				: t("noOutput");
	return (
		<Collapsible.Root data-hc-fold="" onOpenChange={onOpenChange} open={open}>
			<Collapsible.Trigger className={styles.line} ref={trigger}>
				{children}
				{ms === null ? null : <span className={styles.status}>{t("took", ms)}</span>}
				<Chevron />
				<span aria-hidden="true" className={styles.when}>
					<Written at={at} day={day} />
				</span>
			</Collapsible.Trigger>
			<Collapsible.Panel className={item.kind === "tool" ? styles.output : styles.thought}>
				{item.kind === "tool" && item.header !== "" ? <pre className={styles.call}>{item.header}</pre> : null}
				{nothing === null ? null : <p className={styles.hint}>{nothing}</p>}
				{body ? (
					// Can scroll, so it takes the keyboard.
					// biome-ignore lint/a11y/noNoninteractiveTabindex: a scroller must take the keyboard
					<pre className={styles.text} tabIndex={0}>
						{item.kind === "tool" ? <WithNotes parts={splitRemoved(body)} /> : body}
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
