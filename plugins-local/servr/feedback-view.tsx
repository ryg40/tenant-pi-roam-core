// A Feedback session: its items in the order of their tree, each with what the agent shows, the owner's pick and words,
// and the actions that it takes. Walkr keeps the first answer of an item's round; a new round of the agent opens it again.

import { Button, Checkbox, Heading, SelectionControlAndLabel } from "@earendil-works/elanor-react";
import { useMessages, usePageSlot } from "@earendil-works/pi-roam/v1/web";
import { useEffect, useState } from "react";
import { ContentView, type HeldSession, ZoomControl } from "./content.tsx";
import { messages } from "./messages.ts";
import { AgentLine, Brief, Fold, type Sender, Told, Unsent, useSender, Words } from "./session-parts.tsx";
import { FeedbackDraft, type FeedbackWords, type ItemWords } from "./slots.ts";
import { Tag } from "./states.tsx";
import { holdsNote, isOpen, isText, responseIn, unsentOfItem, withoutHeld } from "./unsent.ts";
import styles from "./walkr.module.css";
import type { Act, Asks, Decision, Feedback, Item } from "./walkr-own.ts";

/** The session. `fresh`: it is what Walkr holds now. */
export function FeedbackView({
	held,
	session,
	fresh,
}: {
	readonly held: HeldSession;
	readonly session: Feedback;
	readonly fresh: boolean;
}) {
	const { t } = useMessages(messages);
	const [draft, setDraft] = usePageSlot(FeedbackDraft, session.id);
	const sender = useSender(held, fresh);
	const { items } = session;
	const open = items.filter(isOpen);
	const wordsOf = (item: Item) => wordsIn(draft, item);
	const write = (item: Item, change: Partial<ItemWords>) =>
		setDraft((now) => {
			const words = { ...wordsIn(now, item), ...change };
			return { ...now, items: [...now.items.filter((each) => !isSame(each, words)), words] };
		});
	// Walkr holds these words now, each as it is here. The note goes when its answer is saved: it can be sent again.
	const left = withoutHeld(draft, session);
	useEffect(() => {
		if (left !== draft) setDraft((now) => withoutHeld(now, session));
	}, [left, draft, session, setDraft]);
	const [sent, setSent] = useState<readonly Sent[]>([]);
	const answer = (asked: readonly Item[], decision: (item: Item) => Decision, note: string) => {
		const answers = asked.map((item) => {
			const { pick, comment } = wordsOf(item);
			return { item: item.id, round: item.round, decision: decision(item), pick, comment };
		});
		setSent(answers);
		sender.send({ kind: "respond", answers, note }, () =>
			setDraft((now) => (now.note === note ? { ...now, note: "" } : now)),
		);
	};
	const together = open.filter((item) => {
		const words = wordsOf(item);
		return words.together && takes(item, endingOf(item), words);
	});
	return (
		<>
			<Brief session={session} />
			<div className={styles.tools}>
				<span className={styles.label}>{t("openItems", open.length, items.length)}</span>
				{items.some(({ now }) => hasHtml(now)) ? <ZoomControl /> : null}
			</div>
			<AgentLine answered={session.answered} session={session} />
			{session.note === null ? null : <p className={styles.said}>{session.note}</p>}
			<Told sender={sender} />
			<GroupHolds items={items} sender={sender} sent={sent} />
			{fresh || open.length === 0 ? null : <p className={styles.label}>{t("notNow")}</p>}
			<ol className={styles.items}>
				{inTree(items).map(({ item, depth }) => (
					<ItemView
						depth={depth}
						held={held}
						item={item}
						key={item.id}
						onAnswer={(decision) => answer([item], () => decision, "")}
						onExpand={(act) => {
							setSent([]);
							sender.send(act);
						}}
						onWords={(change) => write(item, change)}
						sender={sender}
						several={open.length > 1}
						under={items.find(({ id }) => id === item.parent)}
						unsent={draft.items.filter(({ id }) => id === item.id)}
						onDrop={(dropped) =>
							setDraft((now) => ({ ...now, items: now.items.filter((each) => !isSame(each, dropped)) }))
						}
						words={wordsOf(item)}
					/>
				))}
			</ol>
			{open.length > 1 ? (
				<section className={styles.answer} data-walkr-together="">
					<Words
						label={t("noteTogether")}
						name="note"
						onChange={(note) => setDraft((now) => ({ ...now, note }))}
						value={draft.note}
					/>
					<div className={styles.line}>
						<Button
							data-walkr-submit="together"
							disabled={!sender.ready || together.length === 0}
							onClick={() => answer(together, endingOf, draft.note)}
							pending={sender.pending}
						>
							{t("submitTogether", together.length)}
						</Button>
						<span className={styles.label}>{t("final")}</span>
					</div>
				</section>
			) : (
				<Unsent
					onDrop={() => setDraft((now) => ({ ...now, note: "" }))}
					words={
						isText(draft.note) && !holdsNote(session.note, draft.note)
							? [{ label: t("noteTogether"), text: draft.note }]
							: []
					}
				/>
			)}
		</>
	);
}

/** One answer of the last press. */
type Sent = Extract<Act, { kind: "respond" }>["answers"][number];

/** Whether two answers are for the same round of the same item. */
const isSame = (a: ItemWords, b: ItemWords) => a.id === b.id && a.round === b.round;

/** The owner's words for the round of `item` that shows. */
function wordsIn({ items }: FeedbackWords, { id, round }: Item): ItemWords {
	return (
		items.find((words) => words.id === id && words.round === round) ?? {
			id,
			round,
			pick: null,
			comment: "",
			together: false,
		}
	);
}

/** What Walkr holds for each item of an answer to several that it did not take as one, once it was read again. */
function GroupHolds({
	sender: { told, error, settled, pending },
	sent,
	items,
}: {
	readonly sender: Sender;
	readonly sent: readonly Sent[];
	readonly items: readonly Item[];
}) {
	const { t } = useMessages(messages);
	const failed = error !== undefined || (told !== undefined && told !== "saved");
	if (sent.length < 2 || pending || !settled || !failed) return null;
	return (
		<div data-walkr-holds="">
			<p>{t("groupHolds")}</p>
			<ul>
				{sent.map((answer) => {
					const item = items.find(({ id }) => id === answer.item);
					return item === undefined ? null : (
						<li key={answer.item}>{t("itemHolds", item.title, holdsOf(item, answer))}</li>
					);
				})}
			</ul>
		</div>
	);
}

function holdsOf(item: Item, { round, decision, pick, comment }: Sent): "yours" | "other" | "none" {
	const held = responseIn(item, round);
	if (held === null) return "none";
	const same =
		held.decision === decision && held.pick === pick && (held.comment ?? "") === (isText(comment) ? comment : "");
	return same ? "yours" : "other";
}

/** The action of `item` that ends it. */
function endingOf({ decisions }: Item): Decision {
	return decisions.find((decision) => decision !== "another-round") ?? "submit";
}

/** Whether Walkr takes `decision` for `item` with these words (`feedback-store.js`, `respond`). */
function takes(item: Item, decision: Decision, { pick, comment }: ItemWords): boolean {
	const said = isText(comment);
	if (item.kind === "component") return decision !== "another-round" || said;
	return pick !== null || said;
}

function hasHtml({ preview, options }: Asks): boolean {
	return preview?.kind === "html" || options.some(({ overview }) => overview?.kind === "html");
}

/** The items as their tree reads: each under the one above it, in the order of the agent. Walkr allows no circle. */
function inTree(items: readonly Item[]): { readonly item: Item; readonly depth: number }[] {
	const under = (parent: string | null, depth: number): { item: Item; depth: number }[] =>
		items.filter((item) => item.parent === parent).flatMap((item) => [{ item, depth }, ...under(item.id, depth + 1)]);
	return under(null, 0);
}

/** The most steps that the tree moves to the side: a phone has room for no more. */
const DEPTH_MAX = 3;

function ItemView({
	held,
	item,
	depth,
	under,
	words,
	several,
	sender,
	onWords,
	onAnswer,
	onExpand,
	unsent,
	onDrop,
}: {
	readonly held: HeldSession;
	readonly item: Item;
	readonly depth: number;
	/** The item above it. */
	readonly under: Item | undefined;
	readonly words: ItemWords;
	/** Whether other items wait too, so that this one can go with them. */
	readonly several: boolean;
	readonly sender: Sender;
	/** Changes the owner's words for the round that shows. */
	readonly onWords: (change: Partial<ItemWords>) => void;
	readonly onAnswer: (decision: Decision) => void;
	readonly onExpand: (act: Act) => void;
	/** The owner's words for all rounds of the item. */
	readonly unsent: readonly ItemWords[];
	readonly onDrop: (words: ItemWords) => void;
}) {
	const { t } = useMessages(messages);
	const { id, kind, title, summary, decisions, branch, settled, round, now, before } = item;
	const open = isOpen(item);
	return (
		<li className={styles.item} data-depth={Math.min(depth, DEPTH_MAX)} data-open={open} data-walkr-item={id}>
			<div className={styles.line}>
				<Heading level={2} size={5}>
					{title}
				</Heading>
				<Tag>{t("itemKind", kind)}</Tag>
				{round > 1 ? <Tag>{t("round", round)}</Tag> : null}
				<ItemState item={item} />
			</div>
			{under === undefined ? null : (
				<p className={styles.label}>
					{t("under", under.title)}
					{branch === null ? null : ` › ${branch}`}
				</p>
			)}
			{summary === null ? null : <p className={styles.words}>{summary}</p>}
			{settled === null ? null : (
				<p className={styles.words}>
					<span className={styles.label}>{t("settled")}</span> {settled}
				</p>
			)}
			<AsksView
				asks={now}
				held={held}
				onExpand={(option) => onExpand({ kind: "expand", item: id, options: [option] })}
				onPick={(pick) => onWords({ pick })}
				open={open}
				pick={words.pick}
				ready={sender.ready}
				title={title}
			/>
			{open ? (
				<>
					<Words
						label={t(kind === "component" ? "comment" : "ownAnswer")}
						name={id}
						onChange={(comment) => onWords({ comment })}
						value={words.comment}
					/>
					<div className={styles.line}>
						{decisions.map((decision) => (
							<Button
								data-walkr-decision={decision}
								disabled={!sender.ready || !takes(item, decision, words)}
								hierarchy={decision === "another-round" ? "secondary" : "primary"}
								key={decision}
								onClick={() => onAnswer(decision)}
								pending={sender.pending}
							>
								{t("decision", decision)}
							</Button>
						))}
						{several ? (
							<SelectionControlAndLabel
								control={
									<Checkbox.Root
										checked={words.together}
										data-walkr-with-others=""
										onCheckedChange={(together) => onWords({ together })}
									>
										<Checkbox.Indicator />
									</Checkbox.Root>
								}
							>
								<span>{t("withOthers")}</span>
							</SelectionControlAndLabel>
						) : null}
					</div>
				</>
			) : null}
			{unsent.map((each) => (
				<UnsentItem item={item} key={each.round} onDrop={() => onDrop(each)} words={each} />
			))}
			{before.map(({ round: earlier, ...asks }) => (
				<Fold key={earlier} round={earlier} summary={t("earlierRound", earlier)}>
					<AsksView
						asks={asks}
						held={held}
						onExpand={() => {}}
						onPick={() => {}}
						open={false}
						pick={null}
						ready={false}
						title={title}
					/>
				</Fold>
			))}
		</li>
	);
}

/** What the owner wrote for a round of `item` and Walkr does not hold. */
function UnsentItem({
	item,
	words,
	onDrop,
}: {
	readonly item: Item;
	readonly words: ItemWords;
	readonly onDrop: () => void;
}) {
	const { t } = useMessages(messages);
	const left = unsentOfItem(words, item);
	if (left === null) return null;
	const { round } = words;
	const { options } =
		(round === item.round ? undefined : item.before.find((asks) => asks.round === round)) ?? item.now;
	const pick = options.find(({ id }) => id === left.pick)?.label ?? left.pick;
	return (
		<Unsent
			onDrop={onDrop}
			words={[
				...(pick === null ? [] : [{ label: t("pickOf"), text: pick }]),
				...(left.comment === "" ? [] : [{ label: t("comment"), text: left.comment }]),
			]}
		/>
	);
}

function ItemState({ item: { status, now } }: { readonly item: Item }) {
	const { t } = useMessages(messages);
	if (status !== "open") return <Tag>{t("itemStatus", status)}</Tag>;
	if (now.response === null) return <Tag semantic="warning">{t("waitsForYou")}</Tag>;
	return now.response.decision === "another-round" ? (
		<Tag>{t("waitsForAgent")}</Tag>
	) : (
		<Tag semantic="positive">{t("answered")}</Tag>
	);
}

/** What the agent shows for one round of an item, and the owner's answer to it. */
function AsksView({
	held,
	asks: { prompt, explanation, preview, options, recommended, response },
	title,
	open,
	ready,
	pick,
	onPick,
	onExpand,
}: {
	readonly held: HeldSession;
	readonly asks: Asks;
	readonly title: string;
	readonly open: boolean;
	readonly ready: boolean;
	/** The owner's pick that is not sent. */
	readonly pick: string | null;
	readonly onPick: (option: string | null) => void;
	readonly onExpand: (option: string) => void;
}) {
	const { t } = useMessages(messages);
	const picked = response === null ? pick : response.pick;
	return (
		<>
			{prompt === null ? null : <p className={styles.words}>{prompt}</p>}
			{explanation === null ? null : <p className={styles.words}>{explanation}</p>}
			{preview === null ? null : <ContentView content={preview} held={held} use="preview" title={title} />}
			{options.length === 0 ? null : (
				<div className={styles.options} data-layout="side">
					{options.map(({ id, label, summary, explanation: more, overview, expand }) => (
						<section className={styles.option} data-picked={picked === id} data-walkr-option={id} key={id}>
							<div className={styles.line}>
								<Heading level={3} size={6}>
									{label}
								</Heading>
								{recommended === id ? <Tag>{t("recommended")}</Tag> : null}
								{!open && picked === id ? <Tag semantic="positive">{t("picked")}</Tag> : null}
							</div>
							{summary === null ? null : <p className={styles.words}>{summary}</p>}
							{more === null ? null : <p className={styles.words}>{more}</p>}
							{overview === null ? null : (
								<ContentView content={overview} held={held} use="overview" title={label} />
							)}
							{open ? (
								<div className={styles.line}>
									<Button
										aria-pressed={picked === id}
										data-walkr-pick={id}
										hierarchy={picked === id ? "primary" : "secondary"}
										onClick={() => onPick(picked === id ? null : id)}
									>
										{t(picked === id ? "picked" : "pick")}
									</Button>
									{expand === "offered" ? (
										<Button
											data-walkr-expand={id}
											disabled={!ready}
											hierarchy="tertiary"
											onClick={() => onExpand(id)}
										>
											{t("expand")}
										</Button>
									) : null}
									{expand === "pending" ? (
										<span className={styles.label} data-walkr-expanding={id}>
											{t("expanding")}
										</span>
									) : null}
								</div>
							) : null}
						</section>
					))}
				</div>
			)}
			{response === null ? null : (
				<div className={styles.agent} data-walkr-response={response.decision}>
					<p>{t("answeredWith", response.decision, response.at)}</p>
					{response.comment === null ? null : <p className={styles.said}>{response.comment}</p>}
					{response.marks === 0 ? null : <p className={styles.label}>{t("marks", response.marks)}</p>}
				</div>
			)}
		</>
	);
}
