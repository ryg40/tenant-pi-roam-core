// The window "Architecture from tickets": the tickets to tick and the model, how far the server is, and the result with
// its quotes. The result goes along as a copy, or as a comment on one ticket with one press.

import { Button, Checkbox } from "@earendil-works/elanor-react";
import { uuidv7 } from "@earendil-works/pi-roam/v1";
import { ErrorLine, type Held, NotAvailable, useAction, useHeld, useMessages } from "@earendil-works/pi-roam/v1/web";
import { ModelPicker } from "@earendil-works/pi-roam/v1/web/providers";
import { type ReactNode, type RefObject, useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import styles from "./architecture.module.css";
import { about, architectureText, forWords } from "./architecture-text.ts";
import { BlocksView } from "./blocks-view.tsx";
import { TypeMarked } from "./marks.tsx";
import { messages } from "./messages.ts";
import { PickOne } from "./new-ticket-parts.tsx";
import type { Ticket } from "./own.ts";
import { type Architecture, Architectures, type Asked, COMMENT_MAX, isOfOne, PICKED_MAX } from "./own-architecture.ts";
import { PromptFrame, type PromptSheetProps } from "./prompt-frame.tsx";
import { useWriter } from "./prompt-models.ts";
import { isPublicNote, PublicNote } from "./public-note.tsx";
import { isUnknown, type JiraT, siteSeen, useWrite, whyNot } from "./use-write.ts";

const PARTS = ["last", "repository"] as const;

type HeldArchitectures = Held<typeof Architectures, typeof PARTS>;

/** What each view of the window gets. `foot`: where its buttons go. */
type ViewProps = PromptSheetProps & {
	readonly architectures: HeldArchitectures;
	readonly foot: HTMLElement | null;
	/** The id of the one that this window asked for, until the server has reported it. */
	readonly asked: RefObject<string | undefined>;
	/** Something is on its way to Jira, so the window stays. */
	readonly onBusy: (isBusy: boolean) => void;
};

/** The window. Closing it stops the work. A lost link does not: then the result waits here, for a phone that slept. */
export function ArchitectureSheet(props: PromptSheetProps) {
	const { t } = useMessages(messages);
	const hold = useHeld(Architectures, { board: props.board.id }, PARTS);
	const [foot, setFoot] = useState<HTMLElement | null>(null);
	const [isBusy, setBusy] = useState(false);
	const asked = useRef<string>(undefined);
	/** Stops what is at work, once the server has the window. */
	const stop = useRef<() => void>(undefined);
	return (
		<PromptFrame
			actions={<div className={styles.foot} ref={setFoot} />}
			isBusy={isBusy}
			onClose={() => {
				stop.current?.();
				props.onClose();
			}}
			title={t("archTitle")}
		>
			{hold.kind === "ready" ? (
				<Content {...props} architectures={hold.held} asked={asked} foot={foot} onBusy={setBusy} stop={stop} />
			) : hold.kind === "failed" ? (
				<ErrorLine text={hold.error} />
			) : hold.kind === "unavailable" ? (
				<NotAvailable />
			) : null}
		</PromptFrame>
	);
}

/** The form, or the last architecture: that one while it is at work, and first when it is about the ticket. */
function Content({ stop, ...props }: ViewProps & { readonly stop: RefObject<(() => void) | undefined> }) {
	const { architectures, asked, foot } = props;
	const { last } = architectures.data;
	const { overlap } = useAction(architectures);
	useLayoutEffect(() => {
		// From here on the report counts: another tab can begin the next one, and Close stops the one on the page.
		if (asked.current === last?.id) asked.current = undefined;
		stop.current = () => {
			const id = asked.current ?? (last?.state.kind === "working" ? last.id : undefined);
			// Without a link it waits for the next one: a stop that comes late does no harm.
			if (id !== undefined) void overlap((ctx) => architectures.plain.stop({ id }, ctx));
		};
	});
	const [choice, setChoice] = useState<"form" | "last">();
	// Close stops what is at work, so the window shows it, also over the choice of tickets. It stays when it is done.
	if (last?.state.kind === "working" && choice !== "last") setChoice("last");
	const shown = choice ?? (last?.keys.includes(props.ticketKey) === true ? "last" : "form");
	if (last === null || shown === "form") {
		return <Form {...props} last={last} onLast={() => setChoice("last")} onWritten={() => setChoice("last")} />;
	}
	const onNew = () => setChoice("form");
	const { state } = last;
	if (state.kind === "done") {
		return <Result {...props} done={state} key={last.id} last={last} onNew={onNew} />;
	}
	return <Waiting architectures={architectures} foot={foot} last={last} onNew={onNew} state={state} />;
}

/** The content of a view. It takes the focus when the button that had it is gone, so that the keys go on from here. */
function ViewBody({ state, children }: { readonly state?: string; readonly children: ReactNode }) {
	const body = useRef<HTMLDivElement>(null);
	// biome-ignore lint/correctness/useExhaustiveDependencies: another state has other buttons.
	useEffect(() => {
		if (document.activeElement === document.body) body.current?.focus({ preventScroll: true });
	}, [state]);
	return (
		<div className={styles.body} data-jb-arch-state={state} ref={body} tabIndex={-1}>
			{children}
		</div>
	);
}

/** Begins an architecture, and says why when that did not work. */
function useBegin({ architectures, held, asked: latest }: Pick<ViewProps, "architectures" | "held" | "asked">) {
	const { t } = useMessages(messages);
	const write = useWrite(architectures);
	const [why, setWhy] = useState<string>();
	const begin = async (asked: Pick<Asked, "keys" | "without" | "repository" | "model">): Promise<boolean> => {
		setWhy(undefined);
		const { keys, without, repository, model } = asked;
		const id = uuidv7();
		latest.current = id;
		const ended = await write.send((ctx) =>
			architectures.plain.write(
				{ id, site: siteSeen(held), keys: [...keys], without: [...without], repository, model },
				ctx,
			),
		);
		if (ended.kind === "done") return true;
		// Refused: what is at work, if anything, is another one. After a lost link it can be this one.
		if (ended.kind !== "lost") latest.current = undefined;
		setWhy(ended.kind === "failed" ? ended.error : t(ended.kind === "lost" ? "writeLost" : "writeOffline"));
		return false;
	};
	return { begin, why, pending: write.pending };
}

function Form({
	board,
	held,
	ticketKey,
	architectures,
	asked,
	foot,
	last,
	onLast,
	onWritten,
}: ViewProps & { readonly last: Asked | null; readonly onLast: () => void; readonly onWritten: () => void }) {
	const { t } = useMessages(messages);
	const { pi, rows, model, choose, provider, searcher, ...writer } = useWriter();
	const { begin, why, pending } = useBegin({ architectures, held, asked });
	const [picked, setPicked] = useState<ReadonlySet<string>>(() => new Set([ticketKey]));
	const [isAll, setAll] = useState(false);

	const opened = board.tickets.find(({ key }) => key === ticketKey);
	const epic = opened?.epic ?? null;
	const offered = isAll ? board.tickets : board.tickets.filter((one) => one === opened || isOffered(one, epic));
	// The opened one first: it is the one that they came from.
	const listed = [...offered].sort((a, b) => Number(b === opened) - Number(a === opened));
	// Only what the list shows: a ticked one that somebody finishes meanwhile leaves it.
	const keys = listed.flatMap(({ key }) => (picked.has(key) ? [key] : []));
	const isOneProject = isOfOne(keys, board.project.key);
	const repository = isOneProject ? architectures.data.repository : null;
	const pick = (key: string, on: boolean) =>
		setPicked((now) => new Set(on ? [...now, key] : [...now].filter((one) => one !== key)));
	const epicName = board.epics.find(({ key }) => key === epic)?.name ?? epic ?? "";

	const start = async () => {
		if (model !== undefined && (await begin({ keys, without: [], repository, model }))) onWritten();
	};
	return (
		<>
			<ViewBody>
				<p>{t("archIntro")}</p>
				<fieldset className={styles.pick}>
					<legend className={styles.heading}>
						{isAll ? t("archAll") : epic === null ? t("archNoEpic") : t("archEpic", epicName)}
					</legend>
					<ul className={styles.tickets}>
						{listed.map((ticket) => (
							<li key={ticket.key}>
								{/* biome-ignore lint/a11y/noLabelWithoutControl: the check box inside it is its control. */}
								<label className={styles.tick}>
									<Checkbox.Root
										checked={picked.has(ticket.key)}
										data-jb-arch-ticket={ticket.key}
										disabled={!picked.has(ticket.key) && keys.length >= PICKED_MAX}
										onCheckedChange={(on) => pick(ticket.key, on)}
									>
										<Checkbox.Indicator />
									</Checkbox.Root>
									<TypeMarked type={ticket.type} />
									<span className={styles.key}>{ticket.key}</span>
									<span className={styles.summary}>{ticket.summary}</span>
								</label>
							</li>
						))}
					</ul>
					{isAll || offered.length === board.tickets.length ? null : (
						<Button data-jb-arch-all="" hierarchy="tertiary" onClick={() => setAll(true)}>
							{t("archShowAll")}
						</Button>
					)}
					{keys.length < PICKED_MAX ? null : <p className={styles.quiet}>{t("archMost", PICKED_MAX)}</p>}
				</fieldset>
				<section className={styles.part}>
					<h3 className={styles.heading}>{t("archModel")}</h3>
					{writer.hasNone && model === undefined ? (
						<p className={styles.bad}>{t("archNoModel")}</p>
					) : (
						<div data-jb-arch-model="">
							<ModelPicker
								{...(pi !== undefined && { addProvidersAt: pi })}
								models={rows}
								onChange={choose}
								value={model ?? null}
							/>
						</div>
					)}
					{writer.isUsual && model !== undefined ? <p className={styles.quiet}>{t("archModelUsual")}</p> : null}
					{writer.error === undefined ? null : <ErrorLine text={writer.error} />}
					{provider === undefined ? null : (
						<p className={styles.quiet} data-jb-arch-goes="">
							{t("promptGoes", "each ticket", provider, repository === null ? null : (searcher ?? ""))}{" "}
							{t("archNothingToJira")}
						</p>
					)}
				</section>
				<section className={styles.part} data-jb-arch-search="">
					<h3 className={styles.heading}>{t("archSearch")}</h3>
					<p className={styles.quiet}>
						{!isOneProject
							? t("archSearchOther")
							: repository === null
								? t("archSearchNone")
								: t("archSearchIn", repository.folder)}
					</p>
				</section>
			</ViewBody>
			<Foot foot={foot} why={why}>
				<span className={styles.quiet}>{t("archTime")}</span>
				<span className={styles.gap} />
				{last === null ? null : (
					<Button data-jb-arch-last="" hierarchy="secondary" onClick={onLast}>
						{t("archLast")}
					</Button>
				)}
				<Button
					data-jb-arch-write=""
					// Not before the page says who gets the texts, and not while a comment with the last one is on its way.
					disabled={provider === undefined || keys.length === 0 || (last !== null && isSendingOf(last))}
					hierarchy="primary"
					onClick={() => void start()}
					pending={pending}
				>
					{t("archWrite")}
				</Button>
			</Foot>
		</>
	);
}

/** Whether a comment with `last` is on its way to Jira, from this page or another one. */
const isSendingOf = ({ state }: Asked) =>
	state.kind === "done" && state.comments.some((comment) => comment.state === "sending");

/** Whether a ticket is offered beside one of `epic`: what is done has its architecture already. */
const isOffered = (ticket: Ticket, epic: string | null) => ticket.epic === epic && ticket.status.stage !== "done";

/** The server is at work, or it ended without an architecture. */
function Waiting({
	architectures,
	foot,
	last,
	state,
	onNew,
}: Pick<ViewProps, "architectures" | "foot"> & {
	readonly last: Asked;
	readonly state: Exclude<Asked["state"], { kind: "done" }>;
	readonly onNew: () => void;
}) {
	const { t } = useMessages(messages);
	const write = useWrite(architectures);
	const isWorking = state.kind === "working";
	return (
		<>
			<ViewBody state={state.kind}>
				<p className={styles.quiet}>{last.keys.join(", ")}</p>
				<output className={state.kind === "failed" ? styles.bad : undefined}>
					{state.kind === "working"
						? t("archStep", state.step)
						: state.kind === "failed"
							? whyWords(state.why, t)
							: t("archStopped")}
				</output>
				{isWorking ? (
					<>
						<span aria-hidden="true" className={styles.working} />
						<p className={styles.quiet}>{t("archMayClose")}</p>
					</>
				) : null}
			</ViewBody>
			<Foot foot={foot}>
				<span className={styles.gap} />
				{isWorking ? (
					<Button
						data-jb-arch-stop=""
						hierarchy="secondary"
						key="stop"
						onClick={() => void write.send((ctx) => architectures.plain.stop({ id: last.id }, ctx))}
						pending={write.pending}
					>
						{t("archStop")}
					</Button>
				) : (
					<Button data-jb-arch-new="" hierarchy="primary" key="new" onClick={onNew}>
						{t("archNew")}
					</Button>
				)}
			</Foot>
		</>
	);
}

/** Why there is no architecture, in words. */
function whyWords(why: Extract<Asked["state"], { kind: "failed" }>["why"], t: JiraT): string {
	switch (why) {
		case "unread":
		case "late":
		case "ended":
		case "session":
		case "no-repository":
		case "other-repository":
			return t("archWhy", why);
		default:
			return t("promptWhy", why);
	}
}

type Done = Extract<Asked["state"], { kind: "done" }>;

/** What there is to say about the result. */
type Note = { readonly isBad: boolean; readonly text: string };

function Result({
	held,
	ticketKey,
	architectures,
	asked,
	foot,
	onBusy,
	onClose,
	done: { architecture, comments },
	last,
	onNew,
}: ViewProps & { readonly done: Done; readonly last: Asked; readonly onNew: () => void }) {
	const { t } = useMessages(messages);
	const write = useWrite(architectures);
	const { begin, why, pending } = useBegin({ architectures, held, asked });
	/** The quotes without their tick. */
	const [off, setOff] = useState<ReadonlySet<string>>(() => new Set());
	const [target, setTarget] = useState(() => (last.keys.includes(ticketKey) ? ticketKey : (last.keys[0] ?? "")));
	/** How far the comment on that ticket is, for every page. */
	const at = comments.find(({ key }) => key === target)?.state;
	const isSending = write.pending || isSendingOf(last);
	/** What the last press left to say. `at`: how far the comment was then. */
	const [pressed, setPressed] = useState<Note & { readonly at: typeof at }>();
	/** The tickets where it is an internal note that the customer reads. */
	const [publicOn, setPublicOn] = useState<readonly string[]>([]);
	const setNote = (note: Note) => setPressed({ ...note, at });
	const note = pressed !== undefined && pressed.at === at ? pressed : noteOf(at, target, t);
	const text = architectureText(architecture, last.keys, t);

	const copy = async () => {
		try {
			// A page without https has no clipboard: that ends in the same words.
			await navigator.clipboard.writeText(text);
			setNote({ isBad: false, text: t("archCopied") });
		} catch {
			setNote({ isBad: true, text: t("archNotCopied") });
		}
	};
	const add = async () => {
		setPressed(undefined);
		onBusy(true);
		const comment = { site: siteSeen(held), id: last.id, key: target, text, isAgain: at === "unknown" };
		const ended = await write.send((ctx) => architectures.plain.comment(comment, ctx));
		onBusy(false);
		if (isPublicNote(ended)) setPublicOn((now) => [...now, target]);
		const failure = isUnknown(ended) ? t("archUnknown", target) : whyNot(ended, t);
		if (failure !== undefined) setNote({ isBad: true, text: failure });
	};
	return (
		<>
			<ViewBody state="done">
				<ArchitectureView
					architecture={architecture}
					isLocked={isSending}
					keys={last.keys}
					off={off}
					onKeep={(quote, on) =>
						setOff((now) => new Set(on ? [...now].filter((one) => one !== quote) : [...now, quote]))
					}
				/>
			</ViewBody>
			<Foot
				foot={foot}
				note={note}
				warning={publicOn.map((key) => <PublicNote key={key} site={siteSeen(held)} ticketKey={key} />)}
				why={why}
			>
				<Button data-jb-arch-new="" disabled={isSending} hierarchy="tertiary" onClick={onNew}>
					{t("archNew")}
				</Button>
				<span className={styles.gap} />
				{off.size > 0 ? (
					<>
						<p className={styles.quiet}>{t("archAgainWhy")}</p>
						<Button
							data-jb-arch-again=""
							disabled={isSending}
							hierarchy="primary"
							onClick={() => void begin({ ...last, without: [...last.without, ...off] })}
							pending={pending}
						>
							{t("archAgain", off.size)}
						</Button>
					</>
				) : (
					<>
						<p className={styles.quiet}>{t(text.length > COMMENT_MAX ? "archLong" : "archWho", target)}</p>
						<Button data-jb-arch-copy="" hierarchy="secondary" onClick={() => void copy()}>
							{t("archCopy")}
						</Button>
						{last.keys.length === 1 ? null : (
							<fieldset aria-label={t("archTarget")} className={styles.target}>
								<PickOne
									disabled={isSending}
									mark="arch-target"
									onPick={(key) => {
										if (key === null) return;
										setTarget(key);
										// It was about the ticket of before.
										setPressed(undefined);
									}}
									options={last.keys.map((key) => ({ id: key, label: key }))}
									value={target}
								>
									{target}
								</PickOne>
							</fieldset>
						)}
						<Button
							data-jb-arch-add=""
							disabled={text.length > COMMENT_MAX}
							hierarchy="primary"
							onClick={() => (at === "done" ? onClose() : void add())}
							onKeyDown={(event) => {
								// A key that is held down sends nothing more.
								if (event.repeat) event.preventDefault();
							}}
							pending={isSending}
						>
							{at === "done" ? t("archClose") : at === "unknown" ? t("stepAgain") : t("archAdd", target)}
						</Button>
					</>
				)}
			</Foot>
		</>
	);
}

/** What there is to say about a comment on the ticket `key`. */
function noteOf(at: Done["comments"][number]["state"] | undefined, key: string, t: JiraT): Note | undefined {
	if (at === "done") return { isBad: false, text: t("archAdded", key) };
	return at === "unknown" ? { isBad: true, text: t("archUnknown", key) } : undefined;
}

/** All parts of an architecture. What a person has to look at stands first. */
function ArchitectureView({
	architecture,
	keys,
	off,
	isLocked,
	onKeep,
}: {
	readonly architecture: Architecture;
	/** The text is on its way to Jira. */
	readonly isLocked: boolean;
	readonly keys: readonly string[];
	readonly off: ReadonlySet<string>;
	readonly onKeep: (quote: string, on: boolean) => void;
}) {
	const { t } = useMessages(messages);
	const { title, requirements, conflicts, known, design, decisions, steps, assumptions, open, dropped } = architecture;
	return (
		<>
			<div>
				<h2 className={styles.name}>{title}</h2>
				<p className={styles.quiet}>{t("archFrom", keys)}</p>
			</div>
			{dropped.length === 0 ? null : (
				<section className={styles.note} data-jb-arch-dropped={dropped.length}>
					<h3>{t("archDropped", dropped.length)}</h3>
					<p>{t("archDroppedWhy")}</p>
					<Lines lines={dropped.map(({ id, from, quote }) => t("archDroppedLine", id, from, quote))} />
				</section>
			)}
			{conflicts.length === 0 ? null : (
				<section className={styles.note}>
					<h3>{t("archConflicts")}</h3>
					<Lines lines={conflicts.map(({ keys, what }) => about(keys.join(", "), what))} />
				</section>
			)}
			<Section heading={t("archRequirements")}>
				<ul className={styles.requirements}>
					{requirements.map(({ id, key, says, quote }, index) => (
						// biome-ignore lint/suspicious/noArrayIndexKey: the parts of a result never change their place.
						<li key={index}>
							<b>{id}</b>
							<span className={styles.key}>{key}</span>
							<span>{says}</span>
							<q className={styles.quote}>{t("archQuote", quote)}</q>
						</li>
					))}
				</ul>
			</Section>
			{known.length === 0 ? null : (
				<Section heading={t("archKnown")}>
					<p className={styles.note}>{t("archKnownWho")}</p>
					<ul className={styles.facts}>
						{known.map(({ id, say, quote, ...place }, index) => (
							// biome-ignore lint/suspicious/noArrayIndexKey: the parts of a result never change their place.
							<li key={index}>
								{/* biome-ignore lint/a11y/noLabelWithoutControl: the check box inside it is its control. */}
								<label className={styles.fact}>
									<Checkbox.Root
										aria-label={t("archKeep", quote)}
										checked={!off.has(quote)}
										data-jb-arch-keep=""
										disabled={isLocked}
										onCheckedChange={(on) => onKeep(quote, on)}
									>
										<Checkbox.Indicator />
									</Checkbox.Root>
									<div>
										<p>
											<b>{id}</b> {say}
										</p>
										<q className={styles.quote}>{t("archQuote", quote)}</q>
										<p className={styles.quiet}>{t("firstFrom", place)}</p>
									</div>
								</label>
							</li>
						))}
					</ul>
				</Section>
			)}
			<Section heading={t("archDesign")}>
				<BlocksView blocks={design} />
			</Section>
			{decisions.length === 0 ? null : (
				<Section heading={t("archDecisions")}>
					<ul className={styles.list}>
						{decisions.map((one, index) => (
							// biome-ignore lint/suspicious/noArrayIndexKey: the parts of a result never change their place.
							<li key={index}>
								<b>{one.chosen}</b>
								{forWords(one.for)}
								<p className={styles.quiet}>{t("archInstead", one.insteadOf)}</p>
								<p>{one.because}</p>
							</li>
						))}
					</ul>
				</Section>
			)}
			{steps.length === 0 ? null : (
				<Section heading={t("archSteps")}>
					<ol className={styles.list}>
						{steps.map((one, index) => (
							// biome-ignore lint/suspicious/noArrayIndexKey: the parts of a result never change their place.
							<li key={index}>
								{`${one.what}${forWords(one.for)}`}
								<p className={styles.quiet}>{t("archCheck", one.check)}</p>
							</li>
						))}
					</ol>
				</Section>
			)}
			{assumptions.length === 0 ? null : (
				<Section heading={t("archAssumptions")}>
					<Lines lines={assumptions.map(({ key, what }) => about(key, what))} />
				</Section>
			)}
			{open.length === 0 ? null : (
				<Section heading={t("archOpen")}>
					<Lines lines={open.map(({ key, question }) => about(key, question))} />
				</Section>
			)}
		</>
	);
}

function Section({ heading, children }: { readonly heading: string; readonly children: ReactNode }) {
	return (
		<section className={styles.part}>
			<h3 className={styles.heading}>{heading}</h3>
			{children}
		</section>
	);
}

function Lines({ lines }: { readonly lines: readonly string[] }) {
	return (
		<ul className={styles.list}>
			{lines.map((line, index) => (
				// biome-ignore lint/suspicious/noArrayIndexKey: the lines of a result never change their place.
				<li key={index}>{line}</li>
			))}
		</ul>
	);
}

/** The buttons at the foot of the window, and above them what the last press left to say. */
function Foot({
	foot,
	note,
	warning,
	why,
	children,
}: {
	readonly foot: HTMLElement | null;
	readonly note?: Note | undefined;
	readonly warning?: ReactNode;
	readonly why?: string | undefined;
	readonly children: ReactNode;
}) {
	if (foot === null) return null;
	return createPortal(
		<>
			<div aria-live="polite" className={styles.said}>
				{warning}
				{why === undefined ? null : <p className={styles.bad}>{why}</p>}
				{note === undefined ? null : (
					<p className={note.isBad ? styles.bad : styles.good} data-jb-arch-note={note.isBad ? "bad" : "good"}>
						{note.text}
					</p>
				)}
			</div>
			<div className={styles.buttons}>{children}</div>
		</>,
		foot,
	);
}
