// The Owner tasks page: the coordinators by space, the oldest task first, each task with its answers. What is not
// current is not shown.

import { Button, ButtonLink, Container, EmptyState, Heading, Input, Link, Notice } from "@earendil-works/elanor-react";
import {
	type AppProps,
	ErrorLine,
	NotAvailable,
	useAction,
	useLinkHref,
	useLinks,
	useMe,
	useMessages,
	usePageSlot,
} from "@earendil-works/pi-roam/v1/web";
import { type ReactNode, useEffect, useLayoutEffect, useState } from "react";
import { Typed, useChatPath, useOnline, useTasks, useTerminalPath } from "./hold.ts";
import { messages } from "./messages.ts";
import { NoticeSwitches } from "./notice-switches.tsx";
import type { Coordinator, Overview, Press, Source, Task } from "./own.ts";
import styles from "./tasks.module.css";

const TASKS = ["overview"] as const;

/** Where a thing that is opened inside this app goes: to its own page. */
const DEFAULTS = { kind: "default" } as const;

/** How often the page counts the times on. They show whole minutes. */
const TICK_MS = 10_000;

/** The page. */
export function TasksView({ focus }: AppProps) {
	const links = useLinks();
	const me = useMe();
	useLayoutEffect(() => {
		if (focus !== null) links.replace(focus, DEFAULTS);
	}, [focus, links]);
	if (focus !== null || me === undefined) return null;
	if (me.kind !== "person" || !me.owner) return <NotAvailable />;
	return (
		<Container className={styles.page} data-owner-tasks="" data-tenant-page="">
			<Shown />
			<NoticeSwitches />
		</Container>
	);
}

function Shown() {
	const tasks = useTasks(TASKS);
	const action = useAction(tasks.kind === "ready" ? tasks.held : undefined);
	// The coordinator of the last click: a refusal shows there.
	const [at, setAt] = useState<string>();
	const online = useOnline();
	const { t } = useMessages(messages);
	if (!online) return <Empty title={t("pageOffline")} />;
	switch (tasks.kind) {
		case "loading":
			return null;
		case "failed":
			return (
				<div data-semantic="negative" data-tenant-notice="">
					<ErrorLine text={tasks.error} />
				</div>
			);
		case "unavailable":
			return <NotAvailable />;
		case "ready": {
			const { held } = tasks;
			const { overview } = held.data;
			if (overview === undefined) return null;
			return (
				<OverviewShown
					overview={overview}
					press={{
						refused: action.error === undefined || at === undefined ? undefined : { at, text: action.error },
						pending: action.pending,
						run: async (press) => {
							setAt(press.address);
							return (await action.run((ctx) => held.plain.press(press, ctx))).kind === "done";
						},
					}}
				/>
			);
		}
	}
}

/** The owner's clicks: one at a time. `run` answers whether the producer took it. */
type Presses = {
	readonly pending: boolean;
	/** The refusal of the last click, and the address of its coordinator. */
	readonly refused: { readonly at: string; readonly text: string } | undefined;
	readonly run: (press: Press) => Promise<boolean>;
};

function OverviewShown({ overview, press }: { readonly overview: Overview; readonly press: Presses }) {
	const now = useNow();
	const { t } = useMessages(messages);
	if (overview.kind === "unreadable") return <Empty title={t("unreadable")}>{t("unreadableWhat")}</Empty>;
	const { sources, coordinators } = overview;
	const live = sources.length > 0 && sources.every(({ link }) => link.kind === "live");
	// A refusal of a coordinator that is no longer in the list.
	const gone = coordinators.every(({ address }) => address !== press.refused?.at);
	return (
		<>
			<div data-tenant-head="">
				<Heading level={1} size={3}>
					{t("title")}
				</Heading>
			</div>
			{sources.map((source) => (
				<SourceAway key={source.machine} now={now} source={source} />
			))}
			{gone ? <ErrorLine text={press.refused?.text} /> : null}
			{live && coordinators.length === 0 ? <Empty title={t("none")}>{t("noneWhat")}</Empty> : null}
			{[...Map.groupBy(coordinators, ({ space }) => space)].map(([space, group]) => (
				<section className={styles.space} data-owner-tasks-space={space} key={space}>
					<Heading data-tenant-section="" level={2} size={4}>
						{space || t("noSpace")}{" "}
						<span data-tenant-count="">{group.reduce((sum, { tasks }) => sum + tasks.length, 0)}</span>
					</Heading>
					{group.map((coordinator) => (
						<CoordinatorShown coordinator={coordinator} key={coordinator.address} now={now} press={press} />
					))}
				</section>
			))}
		</>
	);
}

/** The time now, counted on while the page shows. */
function useNow(): number {
	const [now, setNow] = useState(Date.now);
	useEffect(() => {
		const timer = setInterval(() => setNow(Date.now()), TICK_MS);
		return () => clearInterval(timer);
	}, []);
	return now;
}

function SourceAway({ source: { machine, link }, now }: { readonly source: Source; readonly now: number }) {
	const { t } = useMessages(messages);
	switch (link.kind) {
		case "live":
			return null;
		case "connecting":
			return <p className={styles.quiet}>{t("connectingTo", machine)}</p>;
		case "lost":
			return (
				<Notice.Root data-owner-tasks-lost={link.why} semantic="warning">
					<Notice.Icon />
					<Notice.Title>
						{t("lost", machine)}. {t(link.why)} {t("lostSince", t("time", Math.max(0, now - link.since)))}
					</Notice.Title>
				</Notice.Root>
			);
	}
}

type CoordinatorProps = { readonly coordinator: Coordinator; readonly press: Presses; readonly now: number };

function CoordinatorShown({ coordinator, press, now }: CoordinatorProps) {
	const { address, revision, name, status, tasks, answered, send, canClose } = coordinator;
	const linkHref = useLinkHref();
	const { t } = useMessages(messages);
	const terminalPath = useTerminalPath();
	const chatPath = useChatPath();
	const on = { address, revision };
	return (
		<article className={styles.coordinator} data-owner-tasks-coordinator={address} data-tenant-card="">
			<header className={styles.head} data-tenant-section="">
				<span className={styles.name} data-tenant-title="">
					{name || address}
				</span>
				{name === "" ? null : <span className={styles.quiet}>{address}</span>}
				{chatPath === undefined ? null : (
					<ButtonLink hierarchy="tertiary" href={linkHref(chatPath(address))}>
						{t("chat")}
					</ButtonLink>
				)}
				{terminalPath === undefined ? null : (
					<ButtonLink hierarchy="tertiary" href={linkHref(terminalPath(address))}>
						{t("terminal")}
					</ButtonLink>
				)}
			</header>
			<div className={styles.body}>
				{status.map((line) => (
					<p className={styles.quiet} data-owner-tasks-status="" key={line}>
						{line}
					</p>
				))}
				{tasks.length === 0 ? null : (
					<ul className={styles.tasks} data-tenant-list="">
						{tasks.map((task) => (
							<TaskShown key={task.key} now={now} on={on} press={press} task={task} />
						))}
					</ul>
				)}
				{answered.length === 0 ? null : (
					<>
						<Heading level={3} size={6}>
							{t("answered")}
						</Heading>
						<ul className={styles.tasks} data-tenant-list="">
							{answered.map(({ key, label, text, answer }) => (
								<li className={styles.done} data-owner-tasks-answered={label} key={key}>
									<span className={styles.text} data-tenant-title="">
										<Linked text={text} />
									</span>
									<span className={styles.answer}>{answer}</span>
									<Button
										aria-label={t("undoOf", label)}
										disabled={press.pending}
										hierarchy="tertiary"
										onClick={() => press.run({ kind: "undo", ...on, key, answer })}
									>
										{t("undo")}
									</Button>
								</li>
							))}
						</ul>
					</>
				)}
				<ErrorLine text={press.refused?.at === address ? press.refused.text : undefined} />
				{send === null && !canClose ? null : (
					<footer className={styles.foot}>
						{send === null ? null : (
							<Button
								data-owner-tasks-send=""
								disabled={press.pending}
								hierarchy="primary"
								onClick={() => press.run({ kind: "send", ...on, version: send.version })}
							>
								{send.text}
							</Button>
						)}
						{canClose ? (
							<Button
								data-owner-tasks-close=""
								disabled={press.pending}
								hierarchy="tertiary"
								onClick={() => press.run({ kind: "close", ...on })}
							>
								{t("close")}
							</Button>
						) : null}
					</footer>
				)}
			</div>
		</article>
	);
}

type TaskProps = {
	readonly task: Task;
	readonly on: Pick<Coordinator, "address" | "revision">;
	readonly press: Presses;
	readonly now: number;
};

function TaskShown({ task, on, press, now }: TaskProps) {
	const { key, label, text, lines, note, since, choices, ownAnswer, confirm } = task;
	const { t } = useMessages(messages);
	return (
		<li className={styles.task} data-owner-tasks-task={label}>
			<div className={styles.facts}>
				<span className={styles.label}>{label}</span>
				{note === "" ? null : <span className={styles.note}>{note}</span>}
				<time dateTime={new Date(since).toISOString()} title={t("sinceWhat")}>
					{t("since", t("time", Math.max(0, now - since)))}
				</time>
			</div>
			<p className={styles.text} data-tenant-title="">
				<Linked text={text} />
			</p>
			{lines.length === 0 ? null : (
				<ul className={styles.lines}>
					{lines.map((line) => (
						<li key={line}>
							<Linked text={line} />
						</li>
					))}
				</ul>
			)}
			{choices.length === 0 ? null : (
				<div className={styles.choices}>
					{choices.map(({ id, text: choice, chosen }) => (
						<Button
							aria-pressed={chosen}
							className={styles.choice}
							data-owner-tasks-choice={id}
							disabled={press.pending}
							hierarchy={chosen ? "primary" : "secondary"}
							key={id}
							onClick={() => press.run({ kind: "choose", ...on, key, choice: id, text: choice })}
						>
							{choice}
						</Button>
					))}
				</div>
			)}
			{confirm === null ? null : (
				<div className={styles.confirm}>
					<span className={styles.text}>{confirm.text}</span>
					<Button
						data-owner-tasks-confirm=""
						disabled={press.pending}
						hierarchy="primary"
						onClick={() => press.run({ kind: "confirm", ...on, key, version: confirm.version })}
					>
						{t("confirm")}
					</Button>
				</div>
			)}
			{ownAnswer === null ? null : (
				<OwnAnswer
					label={label}
					max={ownAnswer}
					pending={press.pending}
					taskKey={key}
					use={(own) => press.run({ kind: "own", ...on, key, text: own })}
				/>
			)}
		</li>
	);
}

type OwnAnswerProps = {
	readonly taskKey: string;
	readonly label: string;
	readonly max: number;
	readonly pending: boolean;
	readonly use: (text: string) => Promise<boolean>;
};

function OwnAnswer({ taskKey, label, max, pending, use }: OwnAnswerProps) {
	const [typed, setTyped] = usePageSlot(Typed, taskKey);
	const { t } = useMessages(messages);
	const text = typed.trim();
	return (
		<form
			className={styles.own}
			onSubmit={async (event) => {
				event.preventDefault();
				if (text === "" || pending) return;
				// What the owner typed meanwhile stays.
				if (await use(text)) setTyped((now) => (now === typed ? "" : now));
			}}
		>
			<Input
				aria-label={t("ownAnswerTo", label)}
				className={styles.field}
				maxLength={max}
				onChange={(event) => setTyped(event.target.value)}
				placeholder={t("ownAnswer")}
				value={typed}
			/>
			<Button disabled={text === "" || pending} hierarchy="secondary" type="submit">
				{t("use")}
			</Button>
		</form>
	);
}

/** A web address in a text, without the mark that ends the sentence. */
const ADDRESS = /(https?:\/\/[^\s<>"`]*[^\s<>"`.,;:!?)\]}'])/;

/** `text` with its web addresses as links. Everything else is plain text. */
function Linked({ text }: { readonly text: string }) {
	return text.split(ADDRESS).map((part, at) =>
		// The split puts each address at an odd place.
		at % 2 === 1 ? (
			// biome-ignore lint/suspicious/noArrayIndexKey: a part has no other name, and the text of a task does not move.
			<Link href={part} key={at} rel="noreferrer" target="_blank">
				{part}
			</Link>
		) : (
			part
		),
	);
}

function Empty({ title, children }: { readonly title: string; readonly children?: ReactNode }) {
	return (
		<EmptyState.Root data-owner-tasks-empty="" data-tenant-empty="">
			<EmptyState.Body>
				<EmptyState.Copy>
					<EmptyState.Title level={2}>{title}</EmptyState.Title>
					{children === undefined ? null : <EmptyState.Description>{children}</EmptyState.Description>}
				</EmptyState.Copy>
			</EmptyState.Body>
		</EmptyState.Root>
	);
}
