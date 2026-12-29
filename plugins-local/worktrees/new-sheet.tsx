// The form of a new worktree. It shows the whole folder before the press, and the order names that folder and the commit
// that the page showed.

import { Button } from "@earendil-works/elanor-react";
import {
	ActionRow,
	CallSplitIcon,
	ErrorLine,
	InputRow,
	PickRow,
	RowList,
	RowNote,
	RowSheet,
	useMessages,
	ValueRow,
} from "@earendil-works/pi-roam/v1/web";
import { useState } from "react";
import { folderNameOf } from "./folder-name.ts";
import { freshId, type Sending } from "./hold.ts";
import { messages } from "./messages.ts";
import type { Added, AddOrder, Project } from "./own.ts";
import { NoAnswer, Warning } from "./states.tsx";
import styles from "./worktrees-view.module.css";

/** The start at the main checkout's commit, as the server names it. */
const HEAD = "HEAD";

/** The sheet. */
export function NewSheet({
	project,
	adding,
	onMade,
	onShow,
	onClose,
}: {
	readonly project: Project;
	readonly adding: Sending<AddOrder, Added>;
	readonly onMade: () => void;
	readonly onShow: (path: string) => void;
	readonly onClose: () => void;
}) {
	const { t } = useMessages(messages);
	const { open, answer } = adding;
	const send = async (order: AddOrder) => {
		if ((await adding.send(order)) !== undefined) onMade();
	};
	const close = () => {
		if (answer !== undefined) adding.forget();
		onClose();
	};
	return (
		<RowSheet
			data={{ "data-worktrees-new-sheet": "", "data-tenant-page": "" }}
			Icon={CallSplitIcon}
			line={project.name}
			onClose={close}
			title={t("newWorktree")}
		>
			{() =>
				open !== undefined ? (
					<NoAnswer onAgain={() => void send(open)} onLeave={adding.forget} />
				) : answer?.kind === "added" ? (
					<div className={styles.part} data-worktrees-made={answer.path}>
						<p className={styles.path}>{t("made", answer.path)}</p>
						{answer.warning === "" ? null : <Warning>{t("warned", answer.warning)}</Warning>}
						{project.worktrees.some(({ path }) => path === answer.path) ? (
							<RowList data={{ "data-tenant-list": "" }}>
								<ActionRow
									data={{ "data-worktrees-show": "" }}
									label={t("show")}
									onChoose={() => {
										adding.forget();
										onShow(answer.path);
									}}
								/>
							</RowList>
						) : null}
					</div>
				) : (
					<NewForm
						error={answer === undefined ? undefined : t("why", answer.why, answer.detail)}
						onSend={(order) => void send(order)}
						pending={adding.pending}
						project={project}
					/>
				)
			}
		</RowSheet>
	);
}

function NewForm({
	project,
	pending,
	error,
	onSend,
}: {
	readonly project: Project;
	readonly pending: boolean;
	readonly error: string | undefined;
	readonly onSend: (order: AddOrder) => void;
}) {
	const { t } = useMessages(messages);
	const [kind, setKind] = useState<AddOrder["from"]["kind"]>("new");
	const [name, setName] = useState("");
	const [start, setStart] = useState(HEAD);
	const [existing, setExisting] = useState("");
	const { main, place, branches, moreBranches } = project;
	const first = project.worktrees[0];
	const free = branches.filter(({ ref, taken }) => ref.startsWith("refs/heads/") && !taken);
	const chosen = free.find(({ ref }) => ref === existing);
	const branch = kind === "new" ? name.trim() : (chosen?.name ?? "");
	const commit =
		kind === "existing"
			? chosen?.commit
			: start === HEAD
				? first?.head
				: branches.find(({ ref }) => ref === start)?.commit;
	const path = place === "" || branch === "" ? undefined : `${place}/${folderNameOf(branch)}`;
	const submit = () => {
		if (pending || path === undefined || !commit) return;
		onSend({ id: freshId(), main, path, branch, from: kind === "new" ? { kind, start, commit } : { kind, commit } });
	};
	const at = (label: string, hash: string) => `${label} · ${hash.slice(0, 9)}`;
	return (
		<form
			className={styles.part}
			data-worktrees-form=""
			onSubmit={(event) => {
				event.preventDefault();
				submit();
			}}
		>
			<RowList data={{ "data-tenant-list": "" }}>
				<PickRow
					data={{ "data-worktrees-kind": "" }}
					label={t("branch")}
					onPick={setKind}
					options={[
						{ value: "new", label: t("newBranch") },
						{ value: "existing", label: t("existingBranch") },
					]}
					value={kind}
				/>
				{kind === "new" ? (
					<>
						<InputRow
							data={{ "data-worktrees-name": "" }}
							label={t("branchName")}
							onChange={(value) => setName(value.slice(0, 200))}
							placeholder={t("branchHint")}
							value={name}
						/>
						<PickRow
							data={{ "data-worktrees-start": "" }}
							label={t("start")}
							onPick={setStart}
							options={[
								...(first?.head ? [{ value: HEAD, label: at(t("startMain", first.branch), first.head) }] : []),
								...branches.map((one) => ({ value: one.ref, label: at(one.name, one.commit) })),
							]}
							placeholder={t("choose")}
							value={commit ? start : ""}
						/>
					</>
				) : free.length === 0 ? (
					<RowNote>{t("noFree")}</RowNote>
				) : (
					<PickRow
						data={{ "data-worktrees-existing": "" }}
						label={t("branchName")}
						onPick={setExisting}
						options={free.map((one) => ({ value: one.ref, label: at(one.name, one.commit) }))}
						placeholder={t("choose")}
						value={chosen?.ref ?? ""}
					/>
				)}
				<ValueRow
					data={{ "data-worktrees-path": path ?? "" }}
					description={
						<span className={styles.breaks}>{path ?? (place === "" ? t("noPlace") : `${place}/…`)}</span>
					}
					label={t("goesTo")}
					value=""
				/>
			</RowList>
			<p className={styles.path}>
				{t("hook")} {moreBranches ? t("moreBranches") : ""}
			</p>
			<ErrorLine text={error} />
			<div className={styles.submit}>
				<Button data-worktrees-make="" disabled={path === undefined || !commit} pending={pending} type="submit">
					{t("make")}
				</Button>
			</div>
		</form>
	);
}
