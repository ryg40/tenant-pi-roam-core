// The entry for other pages of this fork (`tenant.hc-window`): one component that opens this plugin's sheet, form or
// question for a terminal, a tab or a space that is chosen already. A page finds it by its name, while this plugin is
// installed. hc is read only while it shows.

import {
	ActionRow,
	ErrorLine,
	InputRow,
	plugin,
	RowList,
	RowSheet,
	TerminalIcon,
	useAction,
	useMessages,
	usePageSlot,
} from "@earendil-works/pi-roam/v1/web";
import { type ReactNode, useEffect, useEffectEvent, useLayoutEffect, useRef, useState } from "react";
import { AgentForm } from "./agent-form.tsx";
import type { LiveBoard } from "./board.ts";
import { CloseByKey, NewShell, ShellStart } from "./by-key.tsx";
import { CloseSheet } from "./close-sheet.tsx";
import { type HeldStart, OpenOrder } from "./hold.ts";
import { useBoard } from "./live.tsx";
import { messages } from "./messages.ts";
import type { Tab, Terminal } from "./own.ts";
import { hcStartPlugin } from "./plugin.ts";
import { type Place, StartForm } from "./start-form.tsx";
import { Unanswered, useStartCall } from "./start-parts.tsx";
import { lineOf, TerminalActions } from "./terminal-sheet.tsx";

/**
 * What a page asks for. Its addresses and ids are those of hc and Herdr, with the machine before them. `created`: when the
 * terminal that the page showed started. What happens without a question happens to that one only.
 */
export type Ask =
	/** The sheet with every action of a terminal. */
	| { readonly kind: "terminal"; readonly address: string }
	| { readonly kind: "close"; readonly address: string }
	/** Ends a terminal by a key: at once when only a plain shell runs in it now, else with the question of `close`. */
	| { readonly kind: "close-by-key"; readonly address: string; readonly created: number }
	/**
	 * Starts a shell by a key, beside a terminal or in a new `tab` after its own: at once, in the folder where that one is
	 * now, and without a form.
	 */
	| {
			readonly kind: "shell";
			readonly address: string;
			readonly created: number;
			readonly side: "right" | "down" | "tab";
	  }
	/** Marks the turn that the page showed as looked at, at once: the owner's press was on the page. */
	| { readonly kind: "seen"; readonly address: string; readonly turn: number }
	| { readonly kind: "split"; readonly address: string; readonly side: "right" | "down" }
	/** `name`: what the page calls the tab, for the title only. Without it, the title has the name of the list here. */
	| { readonly kind: "rename-tab"; readonly tab: string; readonly name?: string }
	| { readonly kind: "close-tab"; readonly tab: string; readonly name?: string }
	| { readonly kind: "new-tab"; readonly space: string }
	/** Starts a shell in the home folder of a machine (`null`: this one), in a new space: at once and without a form. */
	| { readonly kind: "new-shell"; readonly machine: string | null }
	/** The form for a new space with an agent. `machine`: the one that is chosen at first. */
	| { readonly kind: "new-agent"; readonly machine: string | null };

/** What is asked for with the list of the terminals. `unanswered`: what becomes of the start that has no answer. */
type BoardAsk =
	| Exclude<Ask, { readonly kind: "shell" | "close-by-key" | "new-shell" }>
	| { readonly kind: "unanswered" };

/** What a page gives. `tenant.hc-window` writes this contract down again: a plugin cannot import from another one. */
export type DialogProps = {
	readonly ask: Ask;
	/** The owner started a terminal here. */
	readonly onStarted: (address: string) => void;
	/** A `shell` or a `new-shell` did not start, or nobody knows it: why, in the owner's language. */
	readonly onRefused: (why: string) => void;
	/** These terminals ended here, or may have: a key that is typed now is for none of them. */
	readonly onEnded: (addresses: readonly string[]) => void;
	/** It is done or was left. */
	readonly onClose: () => void;
};

/** The entry. */
export const StartDialog = plugin(hcStartPlugin.name).component<DialogProps>("dialog");

/** What `ask` names, as the list has it. */
type Subject =
	| { readonly kind: "terminal"; readonly terminal: Terminal }
	| { readonly kind: "close"; readonly tab: Tab | null; readonly terminals: readonly Terminal[] }
	| { readonly kind: "seen"; readonly terminal: Terminal; readonly turn: number }
	| { readonly kind: "split"; readonly of: string; readonly at: Place & { readonly beside: object } }
	| { readonly kind: "new-tab"; readonly of: string; readonly at: Place }
	| { readonly kind: "rename-tab"; readonly tab: Tab; readonly shown: string }
	| { readonly kind: "new-agent"; readonly machine: string | null }
	| { readonly kind: "unanswered" };

/** What `ask` asks for. By a key it happens at once, and only what the owner must answer or know shows. */
export function DialogView(props: DialogProps) {
	const { ask, onStarted, onRefused, onEnded, onClose } = props;
	const { t } = useMessages(messages);
	/** The close by a key found more than a plain shell. */
	const [asks, setAsks] = useState(false);
	if (ask.kind === "shell") return <ShellStart ask={ask} onRefused={onRefused} onStarted={onStarted} />;
	if (ask.kind === "new-shell") return <NewShellDialog {...props} machine={ask.machine} />;
	if (ask.kind !== "close-by-key") return <BoardDialog {...props} ask={ask} />;
	const { address, created } = ask;
	if (asks) return <BoardDialog {...props} ask={{ kind: "close", address }} />;
	return (
		<CloseByKey
			address={address}
			created={created}
			onAsks={() => setAsks(true)}
			onClose={onClose}
			onEnded={() => onEnded([address])}
		>
			{(error) => (
				<Frame data={{ "data-hc-start-said": "refused" }} onClose={onClose} title={t("cannot")}>
					{() => <ErrorLine text={error} />}
				</Frame>
			)}
		</CloseByKey>
	);
}

/**
 * The start of a `new-shell`. It shows only a start without an answer, this one or an earlier one: while there is one,
 * only it can be sent.
 */
export function NewShellDialog({
	machine,
	program,
	...props
}: Pick<DialogProps, "onStarted" | "onRefused" | "onClose"> & {
	readonly machine: string | null;
	readonly program?: string;
}) {
	const [open] = usePageSlot(OpenOrder);
	const [isLost, setIsLost] = useState(open !== null);
	if (isLost) return <BoardDialog {...props} ask={{ kind: "unanswered" }} onEnded={() => {}} />;
	const { onStarted, onRefused, onClose } = props;
	return (
		<NewShell
			machine={machine}
			program={program}
			onLost={() => setIsLost(true)}
			onRefused={(why) => {
				onClose();
				onRefused(why);
			}}
			onStarted={(address) => {
				onClose();
				onStarted(address);
			}}
		/>
	);
}

/**
 * The sheet, form or question for `ask`, from the first moment on, except for `seen`. It never goes away by itself: the
 * owner may be typing in it, and the next keys would go to the page behind it. When the link or what it names goes, it
 * stays as it was and says so.
 */
function BoardDialog({ ask, onStarted, onEnded, onClose }: Omit<DialogProps, "ask"> & { readonly ask: BoardAsk }) {
	const now = useBoard();
	const { t } = useMessages(messages);
	const [last, setLast] = useState<{
		readonly held: HeldStart;
		readonly board: LiveBoard;
		readonly subject: Subject;
	}>();
	if (now.kind === "live" && (now.board !== last?.board || now.held !== last.held)) {
		const { held, board } = now;
		const subject = subjectOf(ask, board);
		if (subject !== undefined) setLast({ held, board, subject });
	}
	if (last === undefined) {
		if (now.kind === "reading" && ask.kind === "seen") return null;
		return (
			<Frame
				data={{ "data-hc-start-said": now.kind }}
				onClose={onClose}
				title={t(now.kind === "reading" ? "reading" : now.kind === "none" ? "title" : "cannot")}
			>
				{() =>
					now.kind === "none" ? (
						now.why
					) : now.kind === "live" ? (
						<ErrorLine text={t("refusal", "place", "")} />
					) : null
				}
			</Frame>
		);
	}
	const { held, board, subject } = last;
	const gone =
		now.kind === "none" ? (
			now.why
		) : now.kind === "live" && now.board !== board ? (
			<ErrorLine text={t("notThere")} />
		) : null;
	switch (subject.kind) {
		case "seen":
			return <Seen held={held} onClose={onClose} terminal={subject.terminal} turn={subject.turn} />;
		case "close":
			return (
				<CloseSheet
					held={held}
					note={gone}
					onClose={onClose}
					onEnded={onEnded}
					tab={subject.tab}
					terminals={subject.terminals}
				/>
			);
		case "terminal":
			return (
				<Frame
					data={{ "data-hc-start-actions": subject.terminal.address }}
					line={lineOf(subject.terminal, t)}
					onClose={onClose}
					title={subject.terminal.title}
				>
					{(close) => (
						<>
							{gone}
							<TerminalActions
								board={board}
								held={held}
								onEnded={(addresses) => {
									onEnded(addresses);
									close();
								}}
								terminal={subject.terminal}
							/>
						</>
					)}
				</Frame>
			);
		case "rename-tab":
			return (
				<Frame
					data={{ "data-hc-start-tab": subject.tab.id }}
					onClose={onClose}
					title={t("renameTab", subject.shown)}
				>
					{(close) => (
						<>
							{gone}
							<TabName held={held} onDone={close} tab={subject.tab} />
						</>
					)}
				</Frame>
			);
		case "split":
		case "new-tab":
			return (
				<Frame
					data={{ "data-hc-start-sheet": "" }}
					line={subject.at.folder}
					onClose={onClose}
					title={
						subject.kind === "split" ? t(`${subject.at.beside.side}Of`, subject.of) : t("newTabOf", subject.of)
					}
				>
					{(close) => (
						<>
							{gone}
							<StartForm
								at={subject.at}
								board={board}
								held={held}
								onStarted={(address) => {
									close();
									onStarted(address);
								}}
							/>
						</>
					)}
				</Frame>
			);
		case "new-agent":
		case "unanswered":
			return (
				<Frame
					data={{ "data-hc-start-sheet": "" }}
					onClose={onClose}
					title={t(subject.kind === "new-agent" ? "newAgent" : "newTerminal")}
				>
					{(close) => {
						const started = (address: string) => {
							close();
							onStarted(address);
						};
						return (
							<>
								{gone}
								{subject.kind === "new-agent" ? (
									<AgentForm board={board} held={held} machine={subject.machine} onStarted={started} />
								) : (
									<UnansweredStart board={board} held={held} onDrop={close} onStarted={started} />
								)}
							</>
						);
					}}
				</Frame>
			);
	}
}

/** The start that has no answer, until the owner sent it again or left it. */
function UnansweredStart({
	held,
	board,
	onStarted,
	onDrop,
}: {
	readonly held: HeldStart;
	readonly board: LiveBoard;
	readonly onStarted: (address: string) => void;
	readonly onDrop: () => void;
}) {
	const { t } = useMessages(messages);
	const call = useStartCall(held, onStarted);
	const { open, refusal } = call;
	if (open !== null) return <Unanswered board={board} call={call} onDrop={onDrop} order={open} />;
	return <ErrorLine text={refusal === undefined ? undefined : t("refusal", refusal.why, refusal.detail)} />;
}

/** What `ask` names in `board`; nothing when it is not there. */
function subjectOf(ask: BoardAsk, { terminals, spaces }: LiveBoard): Subject | undefined {
	switch (ask.kind) {
		case "new-agent":
		case "unanswered":
			return ask;
		case "new-tab": {
			const space = spaces.find(({ id }) => id === ask.space);
			if (space === undefined) return undefined;
			const { id, machine, name, folder } = space;
			return { kind: "new-tab", of: name, at: { machine, space: id, tab: null, beside: null, folder } };
		}
		case "rename-tab":
		case "close-tab": {
			const inside = terminals.filter((terminal) => terminal.tab === ask.tab);
			const tab = spaces.flatMap(({ tabs }) => tabs).find(({ id }) => id === ask.tab);
			if (tab === undefined || inside.length === 0) return undefined;
			const shown = ask.name ?? tab.name;
			return ask.kind === "rename-tab"
				? { kind: "rename-tab", tab, shown }
				: { kind: "close", tab: { ...tab, name: shown }, terminals: inside };
		}
		default: {
			const terminal = terminals.find(({ address }) => address === ask.address);
			if (terminal === undefined) return undefined;
			if (ask.kind === "terminal") return { kind: "terminal", terminal };
			if (ask.kind === "close") return { kind: "close", tab: null, terminals: [terminal] };
			if (ask.kind === "seen") return { kind: "seen", terminal, turn: ask.turn };
			const { address, title, machine, space, tab, folder } = terminal;
			if (space === "" || tab === "") return undefined;
			return { kind: "split", of: title, at: { machine, space, tab, beside: { address, side: ask.side }, folder } };
		}
	}
}

/** The one sheet of everything but a question: what it shows changes, and the sheet stays open. */
function Frame({
	title,
	line = null,
	data,
	onClose,
	children,
}: {
	readonly title: string;
	readonly line?: string | null;
	readonly data: Readonly<Record<`data-${string}`, string>>;
	readonly onClose: () => void;
	readonly children: (close: () => void) => ReactNode;
}) {
	// A sheet also "ends" when the question takes its place: that is no end of the dialog.
	const replaced = useRef(false);
	useLayoutEffect(() => {
		replaced.current = false;
		return () => {
			replaced.current = true;
		};
	}, []);
	return (
		<RowSheet
			data={{ ...data, "data-tenant-page": "" }}
			Icon={TerminalIcon}
			line={line}
			onClose={() => {
				if (!replaced.current) onClose();
			}}
			title={title}
		>
			{({ close }) => children(close)}
		</RowSheet>
	);
}

function Seen({
	held,
	terminal: { address, created, title },
	turn,
	onClose,
}: {
	readonly held: HeldStart;
	readonly terminal: Terminal;
	readonly turn: number;
	readonly onClose: () => void;
}) {
	const { t } = useMessages(messages);
	const action = useAction(held);
	const [refusal, setRefusal] = useState<string>();
	const send = useEffectEvent(async () => {
		const result = await action.run((ctx) => held.plain.markSeen({ address, created, turn }, ctx));
		if (result.kind !== "done") return;
		if (result.value.kind === "changed") onClose();
		else setRefusal(t("refusal", result.value.why, result.value.detail));
	});
	useEffect(() => {
		void send();
	}, []);
	const error = refusal ?? action.error;
	return error === undefined ? null : (
		<Frame data={{ "data-hc-start-said": "refused" }} onClose={onClose} title={title}>
			{() => <ErrorLine text={error} />}
		</Frame>
	);
}

/** The name of a tab. */
function TabName({ held, tab, onDone }: { readonly held: HeldStart; readonly tab: Tab; readonly onDone: () => void }) {
	const { t } = useMessages(messages);
	const action = useAction(held);
	// The name when the sheet came: another one may come from Herdr while the owner types.
	const [before] = useState(tab.name);
	const [name, setName] = useState(before);
	const [refusal, setRefusal] = useState<string>();
	const save = async () => {
		setRefusal(undefined);
		const result = await action.run((ctx) => held.plain.renameTab({ tab: tab.id, name }, ctx));
		if (result.kind !== "done") return;
		if (result.value.kind === "changed") onDone();
		else setRefusal(t("refusal", result.value.why, result.value.detail));
	};
	return (
		<>
			<RowList data={{ "data-tenant-list": "" }}>
				<InputRow
					data={{ "data-hc-start-tab-name": "" }}
					label={t("tabName")}
					onChange={(value) => setName(value.slice(0, 64))}
					onSubmit={() => void save()}
					value={name}
				/>
				<ActionRow
					data={{ "data-hc-start-tab-save": "" }}
					disabled={action.pending || name.trim() === before}
					label={t("save")}
					onChoose={() => void save()}
				/>
			</RowList>
			<ErrorLine text={refusal ?? action.error} />
		</>
	);
}
