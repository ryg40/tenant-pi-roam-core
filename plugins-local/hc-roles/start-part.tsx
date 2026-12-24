// The preview of a space, its start, and what became of the last one. A start names the preview on the screen: the
// server runs it once, and only while the space and the set are as the preview showed them.

import { Button, Heading } from "@earendil-works/elanor-react";
import {
	ConfirmSheet,
	ErrorLine,
	RowList,
	TerminalIcon,
	TextRow,
	useAction,
	useMessages,
	ValueRow,
} from "@earendil-works/pi-roam/v1/web";
import { useEffect, useEffectEvent, useState } from "react";
import { type HeldModels, useTerminalPath } from "./hold.ts";
import { machineOf } from "./machines.ts";
import { messages } from "./messages.ts";
import { type Account, type Launch, openUntil, type Preview, type Previewed, type Run, type Space } from "./own.ts";
import styles from "./roles.module.css";

/** The preview, the buttons and the last start. */
export function StartPart({
	accounts,
	held,
	space,
	revision,
}: {
	/** The active accounts of the space's machine: another one is another preview. */
	readonly accounts: readonly Account[];
	readonly held: HeldModels;
	readonly space: Space;
	readonly revision: number;
}) {
	const { t } = useMessages(messages);
	const action = useAction(held);
	const { runs } = held.data;
	const run = runs.find((one) => one.space === space.id);
	const until = openUntil(runs, machineOf(space.id), Date.now());
	const [asked, setAsked] = useState(0);
	const active = accounts.map(({ family, active }) => `${family}/${active}`).join(" ");
	const answer = usePreview(held, space, revision, `${asked} ${run?.preview} ${run?.state} ${active}`);
	const [asking, setAsking] = useState<Preview>();
	const [refusal, setRefusal] = useState<string>();
	const preview = answer?.kind === "ready" ? answer.preview : undefined;
	const acts =
		preview !== undefined && (preview.launches.length > 0 || preview.handoff !== null || preview.notice.length > 0);
	const start = async ({ id }: Preview) => {
		setRefusal(undefined);
		const result = await action.run((ctx) => held.plain.start({ preview: id }, ctx));
		if (result.kind === "failed") setRefusal(t("noAnswer"));
		if (result.kind === "done" && result.value.kind === "refused")
			setRefusal(t("refusal", result.value.why, result.value.detail));
		setAsked((last) => last + 1);
	};
	return (
		<>
			<section className={styles.role} data-hc-roles-preview={preview?.id ?? ""}>
				<div className={styles.head}>
					<Heading level={3} size={5}>
						{t("preview")}
					</Heading>
					<Button
						data-hc-roles-check=""
						density="compact"
						hierarchy="tertiary"
						onClick={() => setAsked(asked + 1)}
					>
						{t("check")}
					</Button>
				</div>
				{answer === undefined || answer.kind === "changed" ? (
					<p className={styles.quiet}>{t("checking")}</p>
				) : answer.kind === "failed" ? (
					<ErrorLine text={t("previewFailed", answer.detail)} />
				) : (
					<>
						<p className={styles.quiet}>{t("checkedAt", answer.preview.text, answer.preview.at)}</p>
						{acts ? <Plan preview={answer.preview} /> : <p className={styles.quiet}>{t("nothing")}</p>}
						<ErrorLine text={answer.preview.refusal || undefined} />
					</>
				)}
				<ErrorLine text={refusal} />
				<ErrorLine text={until === undefined ? undefined : t("startOpen", until)} />
				<div className={styles.actions}>
					<Button
						data-hc-roles-start=""
						disabled={!acts || preview.refusal !== "" || run?.state === "running" || until !== undefined}
						onClick={() => setAsking(preview)}
						pending={action.pending}
					>
						{t("start")}
					</Button>
					<Copy hook="all" label={t("copyAll")} text={withSpace(preview?.handoffCommand)} />
					<Copy hook="subagents" label={t("copySubagents")} text={preview?.roleModelsText ?? undefined} />
				</div>
			</section>
			{run === undefined ? null : <LastStart run={run} />}
			{asking === undefined ? null : (
				<ConfirmSheet
					act={t("start")}
					danger={false}
					data={{ "data-hc-roles-confirm": asking.id }}
					onClose={() => setAsking(undefined)}
					onConfirm={() => start(asking)}
					text={t("startText", asking.folder, machineOf(asking.space))}
					title={t("startTitle", asking.name)}
				>
					<Plan preview={asking} />
				</ConfirmSheet>
			)}
		</>
	);
}

/** An agent takes the words after the command as a note, so the owner can write on after the space. */
const withSpace = (command: string | null | undefined) => (command ? `${command} ` : undefined);

/**
 * The preview of the shown set; `undefined` while it is read. `cause` is another one after each start, each press of
 * the button and each change of an account.
 */
function usePreview(held: HeldModels, space: Space, revision: number, cause: string): Previewed | undefined {
	const action = useAction(held);
	const key = `${space.id} ${revision} ${space.coordinator?.address} ${cause}`;
	const [read, setRead] = useState<{ readonly key: string; readonly answer: Previewed }>();
	const load = useEffectEvent(async () => {
		const result = await action.overlap((ctx) => held.plain.preview({ space: space.id, revision }, ctx));
		setRead({ key, answer: result.kind === "done" ? result.value : { kind: "failed", detail: result.error } });
	});
	// biome-ignore lint/correctness/useExhaustiveDependencies: each new `key` is a new question.
	useEffect(() => {
		void load();
	}, [key]);
	return read?.key === key ? read.answer : undefined;
}

/** What a start does, one row for each agent: the question before it shows the same rows. */
function Plan({ preview }: { readonly preview: Preview }) {
	const { t } = useMessages(messages);
	const { launches, handoff, notice } = preview;
	const uses = ({ harness, model, level, account }: Launch) => t("uses", harness, model, level, account);
	const coordinator = notice[0]?.terminal;
	return (
		<RowList data={{ "data-hc-roles-plan": "" }}>
			{launches.map((launch) => (
				<ValueRow
					description={
						<>
							{uses(launch)}
							<br />
							{launch.folder}
							{launch.unasked ? (
								<strong className={styles.warning} data-hc-roles-unasked="">
									{t("unasked")}
								</strong>
							) : null}
						</>
					}
					key={launch.terminal}
					label={t("launch", launch.role, launch.terminal)}
				/>
			))}
			{handoff === null ? null : (
				<ValueRow
					description={
						<>
							{uses(handoff)}
							<br />
							{handoff.folder}
							<br />
							{t("handoffWhat")}
						</>
					}
					label={t("handoff", handoff.terminal)}
				/>
			)}
			{coordinator === undefined ? null : (
				<ValueRow
					description={
						<>
							{t("noticeWhat")}
							{notice.map((named) => (
								<span className={styles.line} key={named.role}>
									{t("noticeRole", t("role", named.role), uses(named))}
								</span>
							))}
						</>
					}
					label={t("notice", coordinator)}
				/>
			)}
		</RowList>
	);
}

/** What became of the last start, as the server knows it: also after a lost link or a reload. */
function LastStart({ run }: { readonly run: Run }) {
	const { t } = useMessages(messages);
	const terminalPath = useTerminalPath();
	const { state, detail, started, missed, staged, notice } = run;
	const namedFor = (kind: Run["missed"][number]["what"]) => missed.find(({ what }) => what === kind)?.terminal;
	const partly = missed.length > 0 || started.some(({ problem }) => problem !== "");
	return (
		<section className={styles.role} data-hc-roles-run={state}>
			<Heading level={3} size={5}>
				{t("lastStart")}
			</Heading>
			<output className={styles.quiet}>
				{t("runAt", run.at)}. {state === "done" && partly ? t("runPart") : t("run", state, detail)}
			</output>
			{state === "running" ? null : (
				<RowList>
					{missed.map(({ what, role, terminal }) => (
						<ValueRow
							data={{ "data-hc-roles-missed": terminal }}
							description={t("missedWhat")}
							href={terminalPath?.(terminal)}
							Icon={TerminalIcon}
							key={`${what} ${terminal}`}
							label={t("missed", what, role, terminal)}
						/>
					))}
					{started.map(({ role, terminal, problem, unasked }) => (
						<ValueRow
							data={{ "data-hc-roles-started": terminal }}
							description={
								problem === "" && !unasked ? undefined : (
									<>
										{problem === "" ? null : t("unsent", problem)}
										{unasked ? (
											<strong className={styles.warning} data-hc-roles-unasked="">
												{t("startedUnasked")}
											</strong>
										) : null}
									</>
								)
							}
							href={terminalPath?.(terminal)}
							Icon={TerminalIcon}
							key={terminal}
							label={t("launch", role, terminal)}
						/>
					))}
					{staged === "" ? null : (
						<ValueRow
							data={{ "data-hc-roles-staged": staged }}
							description={<Elsewhere named={namedFor("handoff")}>{t("stagedWhat")}</Elsewhere>}
							href={terminalPath?.(staged)}
							Icon={TerminalIcon}
							label={t("staged", staged)}
						/>
					)}
					{notice === null ? null : (
						<ValueRow
							data={{ "data-hc-roles-notice": notice.state }}
							description={
								<Elsewhere named={namedFor("notice")}>
									{t("noticeState", notice.state, notice.detail)}
								</Elsewhere>
							}
							href={terminalPath?.(notice.terminal)}
							Icon={TerminalIcon}
							label={t("launch", "coordinator", notice.terminal)}
						/>
					)}
					{state === "done" && started.length === 0 && missed.length === 0 && staged === "" && notice === null ? (
						<ValueRow label={t("nothingStarted")} />
					) : null}
				</RowList>
			)}
		</section>
	);
}

/** What a write did, with a warning when the preview named the terminal `named` for it and it went to this one. */
function Elsewhere({ children, named }: { readonly children: string; readonly named: string | undefined }) {
	const { t } = useMessages(messages);
	return (
		<>
			{children}
			{named === undefined ? null : (
				<strong className={styles.warning} data-hc-roles-elsewhere={named}>
					{t("elsewhere", named)}
				</strong>
			)}
		</>
	);
}

/** A button that copies `text`; off without one. A page without TLS has no clipboard and shows the text instead. */
function Copy({
	hook,
	label,
	text,
}: {
	readonly hook: string;
	readonly label: string;
	readonly text: string | undefined;
}) {
	const { t } = useMessages(messages);
	const [copied, setCopied] = useState<{ readonly text: string; readonly done: boolean }>();
	const now = copied?.text === text ? copied : undefined;
	const copy = async () => {
		if (text === undefined) return;
		const done = await (navigator.clipboard?.writeText(text) ?? Promise.reject(new Error("no clipboard"))).then(
			() => true,
			() => false,
		);
		setCopied({ text, done });
	};
	return (
		<>
			<Button data-hc-roles-copy={hook} disabled={text === undefined} hierarchy="secondary" onClick={copy}>
				{now?.done ? t("copied") : label}
			</Button>
			{now === undefined || now.done ? null : (
				<div className={styles.role}>
					<p className={styles.quiet}>{t("noClipboard")}</p>
					<TextRow empty="" text={now.text} whole />
				</div>
			)}
		</>
	);
}
