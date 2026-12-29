// The actions of one worktree: the ways to work in it, and its removal. The removal asks the server first what goes away,
// shows that, and sends the state that it showed.

import { CopyButton } from "@earendil-works/elanor-react";
import type { Context } from "@earendil-works/pi-roam/v1";
import {
	ActionRow,
	CallSplitIcon,
	ConfirmSheet,
	ErrorLine,
	RowHeading,
	RowList,
	RowSheet,
	useAction,
	useLinks,
	useMessages,
	ValueRow,
} from "@earendil-works/pi-roam/v1/web";
import { useRef, useState } from "react";
import { factsOf, nameOf } from "./facts.ts";
import { freshId, type HeldWorktrees } from "./hold.ts";
import { messages, type Words } from "./messages.ts";
import type { Removal, Removed, User, Worktree } from "./own.ts";
import { useOtherPages } from "./route.ts";
import { Warning } from "./states.tsx";
import styles from "./worktrees-view.module.css";

/** A link out of this app goes to the page of its target. */
const DEFAULTS = { kind: "default" } as const;

/** How long a question that replaced another one takes no answer: the second click of a double click is none. */
const READ_MS = 1_000;

/** The question about a removal, with the order's id: the same question sent again removes nothing twice. */
type Question = {
	readonly removal: Removal;
	readonly id: string;
	/** When it took the place of a question that was no longer true; `null`: the owner asked for it. */
	readonly since: number | null;
};

/** A removal that Git did not end well, with the folder of the worktree. */
export type Unfinished = Omit<Extract<Removed, { kind: "removed" }>, "kind"> & { readonly path: string };

/** The sheet of a worktree's actions. */
export function WorktreeSheet({
	held,
	main,
	worktree,
	current,
	sessions,
	onChanged,
	onUnfinished,
	onClose,
}: {
	readonly held: HeldWorktrees;
	readonly main: string;
	readonly worktree: Worktree;
	/** Whether what the page shows is not old. */
	readonly current: boolean;
	/** The ids of the orders for a session that got no answer, by the worktree's folder. */
	readonly sessions: Map<string, string>;
	readonly onChanged: () => void;
	/** The worktree is off the list, so this sheet ends: its owner shows what is left. */
	readonly onUnfinished: (unfinished: Unfinished) => void;
	readonly onClose: () => void;
}) {
	const { t } = useMessages(messages);
	const links = useLinks();
	const pages = useOtherPages();
	const action = useAction(held);
	const [refused, setRefused] = useState<string>();
	const [question, setQuestion] = useState<Question>();
	const shown = useRef<HTMLDivElement>(null);
	const { path, users } = worktree;
	const name = nameOf(worktree, t);
	const there = !worktree.bare && worktree.prunable === null;

	const startSession = async () => {
		setRefused(undefined);
		const id = sessions.get(path) ?? freshId();
		sessions.set(path, id);
		const result = await action.run((ctx) => held.plain.startSession({ id, main, path }, ctx));
		if (result.kind !== "done") return;
		sessions.delete(path);
		if (result.value.kind === "started") {
			// The person can have closed the sheet and be typing elsewhere: then the session only shows at its worktree.
			if (shown.current !== null) links.open({ kind: "workspace", workspace: result.value.session }, DEFAULTS);
		} else setRefused(t("why", result.value.why, result.value.detail));
	};
	const ask = async () => {
		setRefused(undefined);
		const result = await action.run((ctx) => held.plain.removal({ main, path }, ctx));
		if (result.kind !== "done") return;
		if (result.value.kind === "refused") setRefused(t("why", result.value.why, result.value.detail));
		else setQuestion({ removal: result.value, id: freshId(), since: null });
	};
	/** Removes what the question showed. A throw keeps the question open, with the reason. */
	const remove = async ({ removal, id, since }: Question, ctx: Context) => {
		if (since !== null && Date.now() - since < READ_MS) throw new Error(t("again"));
		const ended = await held.plain.remove({ id, main, path, stamp: removal.stamp }, ctx);
		onChanged();
		switch (ended.kind) {
			case "removed":
				if (ended.isLeft || ended.warning !== "")
					onUnfinished({ path, isLeft: ended.isLeft, warning: ended.warning });
				onClose();
				return;
			case "again":
				setQuestion({ removal: ended.now, id: freshId(), since: Date.now() });
				throw new Error(t("again"));
			case "refused":
				// This order has its answer: the next press is a new one.
				setQuestion({ removal, id: freshId(), since: null });
				throw new Error(t("why", ended.why, ended.detail));
		}
	};
	/** A sheet that gives way to the one of a new question also ends: that takes only its own question away. */
	const leave = () => setQuestion((shown) => (shown === question ? undefined : shown));
	return (
		<>
			<RowSheet
				data={{ "data-worktrees-sheet": path, "data-tenant-page": "" }}
				Icon={CallSplitIcon}
				line={factsOf(worktree, t)}
				onClose={onClose}
				title={name}
			>
				{() => (
					<div className={styles.part} ref={shown}>
						<p className={styles.path}>{path}</p>
						<div>
							<CopyButton
								copiedLabel={t("copied")}
								data-worktrees-copy=""
								errorLabel={t("copyFailed")}
								value={path}
							>
								{t("copy")}
							</CopyButton>
						</div>
						{there ? (
							<RowList data={{ "data-tenant-list": "" }}>
								{pages.start === undefined ? null : (
									<ActionRow
										data={{ "data-worktrees-start-there": "" }}
										href={pages.start(path)}
										label={t("startThere")}
									/>
								)}
								<ActionRow
									data={{ "data-worktrees-session": "" }}
									disabled={action.pending || !current}
									label={t("session")}
									onChoose={() => void startSession()}
								/>
								{pages.files === undefined ? null : (
									<ActionRow
										data={{ "data-worktrees-files": "" }}
										href={pages.files(path)}
										label={t("filesThere")}
									/>
								)}
							</RowList>
						) : null}
						<Users users={users} />
						{worktree.main ? null : (
							<RowList data={{ "data-tenant-list": "" }}>
								<ActionRow
									danger
									data={{ "data-worktrees-remove": "" }}
									disabled={action.pending || !current}
									label={t("remove")}
									onChoose={() => void ask()}
								/>
							</RowList>
						)}
						<ErrorLine text={refused ?? action.error} />
					</div>
				)}
			</RowSheet>
			{question === undefined ? null : question.removal.blockers.length > 0 ? (
				<RowSheet
					data={{ "data-worktrees-blocked": path, "data-tenant-page": "" }}
					Icon={CallSplitIcon}
					line={name}
					onClose={leave}
					title={t("removeNot")}
				>
					{() => (
						<div className={styles.part}>
							{question.since === null ? null : <Warning>{t("again")}</Warning>}
							<ul className={styles.reasons}>
								{question.removal.blockers.map((blocker) => (
									<li key={blocker.why}>{t("blocker", blocker)}</li>
								))}
							</ul>
							<Names
								count={question.removal.fileCount}
								names={question.removal.files}
								title={t("files", question.removal.fileCount)}
							/>
							<Users users={question.removal.users} />
						</div>
					)}
				</RowSheet>
			) : (
				<ConfirmSheet
					act={t("remove")}
					data={{ "data-worktrees-confirm": path, "data-tenant-page": "" }}
					onClose={leave}
					onConfirm={(ctx) => remove(question, ctx)}
					text={[
						t("removeWhat"),
						question.removal.branch === "" ? t("noBranchStays") : t("branchStays", question.removal.branch),
					].join(" ")}
					title={t("removeTitle", name)}
				>
					<p className={styles.path}>{path}</p>
					<Names
						count={question.removal.ignoredCount}
						names={question.removal.ignored}
						title={t("ignored", question.removal.ignoredCount)}
					/>
				</ConfirmSheet>
			)}
		</>
	);
}

/** The sheet after a removal that Git did not end well: what is left, and Git's words. */
export function UnfinishedSheet({
	unfinished: { path, isLeft, warning },
	onClose,
}: {
	readonly unfinished: Unfinished;
	readonly onClose: () => void;
}) {
	const { t } = useMessages(messages);
	return (
		<RowSheet
			data={{ "data-worktrees-unfinished": path, "data-tenant-page": "" }}
			Icon={CallSplitIcon}
			line={path.slice(path.lastIndexOf("/") + 1)}
			onClose={onClose}
			title={t("notWhole")}
		>
			{() => (
				<div className={styles.part}>
					<Warning>{t(isLeft ? "leftOver" : "endedBadly")}</Warning>
					<p className={styles.path}>{path}</p>
					{warning === "" ? null : <p className={styles.path}>{t("gitSaid", warning)}</p>}
				</div>
			)}
		</RowSheet>
	);
}

/** Who works in the worktree; nothing for nobody. */
function Users({ users }: { readonly users: readonly User[] }) {
	const { t } = useMessages(messages);
	const links = useLinks();
	const pages = useOtherPages();
	if (users.length === 0) return null;
	const hrefOf = (user: User): string | undefined => {
		if (user.kind === "terminal") return pages.terminal?.(user.address);
		// Without a name it is a private session of another person, which does not open for this one.
		return user.name === "" ? undefined : links.href({ kind: "workspace", workspace: user.session }, DEFAULTS);
	};
	return (
		<div data-worktrees-users="">
			<RowHeading>{t("atWork")}</RowHeading>
			<RowList data={{ "data-tenant-list": "" }}>
				{users.map((user) => (
					<ValueRow
						href={hrefOf(user)}
						key={user.kind === "terminal" ? user.address : user.session}
						label={labelOf(user, t)}
						value=""
					/>
				))}
			</RowList>
		</div>
	);
}

function labelOf(user: User, t: Words): string {
	return user.kind === "terminal" ? t("userTerminal", user.name, user.address) : t("userSession", user.name);
}

/** The first of `count` files; nothing for none. */
function Names({
	title,
	names,
	count,
}: {
	readonly title: string;
	readonly names: readonly string[];
	readonly count: number;
}) {
	const { t } = useMessages(messages);
	if (count === 0) return null;
	return (
		<div data-worktrees-names={count}>
			<RowHeading>{title}</RowHeading>
			<ul className={styles.names}>
				{names.map((name) => (
					<li key={name}>{name}</li>
				))}
				{count > names.length ? <li>{t("more", count - names.length)}</li> : null}
			</ul>
		</div>
	);
}
