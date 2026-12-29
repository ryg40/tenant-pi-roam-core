// The preview of a space, its start, and what became of the last one. A start names the preview on the screen: the
// server runs it once, and only while the space and the set are as the preview showed them.

import { Button, Heading } from "@earendil-works/elanor-react";
import type { EpochMs } from "@earendil-works/pi-roam/v1";
import {
	ConfirmSheet,
	ErrorLine,
	RowList,
	TerminalIcon,
	useAction,
	useMessages,
	ValueRow,
} from "@earendil-works/pi-roam/v1/web";
import { type ReactNode, useState } from "react";
import { CopyAll, CopySubagents } from "./copy.tsx";
import { type HeldNext, type HeldStart, useTerminalPath } from "./hold.ts";
import { machineOf } from "./machines.ts";
import { messages } from "./messages.ts";
import { type Launch, type Next, openUntil, type Preview, type Run, type Space } from "./own.ts";
import styles from "./roles.module.css";

/** The preview, the buttons and the last start. */
export function StartPart({
	held,
	next,
	space,
}: {
	readonly held: HeldStart;
	readonly next: HeldNext;
	readonly space: Space;
}) {
	const { t } = useMessages(messages);
	const start = useStart(held, next, space);
	const { shown, preview, acts, run } = start;
	return (
		<>
			<section className={styles.role} data-hc-roles-preview={preview?.id ?? ""} data-tenant-card="">
				<div className={styles.head} data-tenant-section="">
					<Heading data-tenant-title="" level={3} size={5}>
						{t("preview")}
					</Heading>
					<Button
						data-hc-roles-check=""
						density="compact"
						disabled={start.pending}
						hierarchy="tertiary"
						onClick={start.check}
					>
						{t("check")}
					</Button>
				</div>
				{shown.kind === "reading" ? (
					<p className={styles.quiet}>{t("checking")}</p>
				) : shown.kind === "failed" ? (
					<ErrorLine text={t("previewFailed", shown.detail)} />
				) : (
					<>
						<p className={styles.quiet}>{t("checkedAt", shown.preview.text, shown.preview.at)}</p>
						{acts ? <Plan preview={shown.preview} /> : <p className={styles.quiet}>{t("nothing")}</p>}
						<ErrorLine text={shown.preview.refusal || undefined} />
					</>
				)}
				<ErrorLine text={start.refusal} />
				<ErrorLine text={start.until === undefined ? undefined : t("startOpen", start.until)} />
				<div className={styles.actions}>
					<Button data-hc-roles-start="" disabled={start.off} onClick={start.ask} pending={start.pending}>
						{t("start")}
					</Button>
					<CopyAll preview={preview} />
					<CopySubagents preview={preview} />
				</div>
			</section>
			{run === undefined ? null : <LastStart run={run} />}
			{start.question}
		</>
	);
}

/** The start of a space: what it would do, whether it can be asked for now, and its question. */
type StartOf = {
	readonly shown: Next;
	readonly preview: Preview | undefined;
	/** Whether the shown preview does anything. */
	readonly acts: boolean;
	/** The last start. */
	readonly run: Run | undefined;
	/** Until when an earlier start with an unknown end can still run. */
	readonly until: EpochMs | undefined;
	readonly refusal: string | undefined;
	readonly off: boolean;
	/** A check or a start is on its way to the server. */
	readonly pending: boolean;
	readonly check: () => void;
	/** Reads the preview now and asks the question with it. */
	readonly ask: () => void;
	/** The question, to draw in the page. */
	readonly question: ReactNode;
};

const actsNow = ({ launches, handoff, notice }: Preview) =>
	launches.length > 0 || handoff !== null || notice.length > 0;

/**
 * The one way to a start, for the page and for the rail. The question always shows a preview that was read after the
 * press, and the start names that preview: the server runs it once, and only while nothing in it changed.
 */
export function useStart(held: HeldStart, next: HeldNext, space: Space): StartOf {
	const { t } = useMessages(messages);
	const action = useAction(held);
	const { runs } = held.data;
	const shown = next.data.next;
	const run = runs.find((one) => one.space === space.id);
	const until = openUntil(runs, machineOf(space.id), Date.now());
	const [asking, setAsking] = useState<Preview>();
	const [refusal, setRefusal] = useState<string>();
	const preview = shown.kind === "ready" ? shown.preview : undefined;
	const acts = preview !== undefined && actsNow(preview);
	const read = async () => {
		setRefusal(undefined);
		const result = await action.run((ctx) => next.plain.again(ctx));
		if (result.kind === "failed") setRefusal(t("previewFailed", result.error));
		return result.kind === "done" && result.value.kind === "ready" ? result.value.preview : undefined;
	};
	const ask = async () => {
		const now = await read();
		// Else the new preview says why there is nothing to ask.
		if (now !== undefined && now.refusal === "" && actsNow(now)) setAsking(now);
	};
	const start = async ({ id }: Preview) => {
		setRefusal(undefined);
		const result = await action.run((ctx) => held.plain.start({ preview: id }, ctx));
		if (result.kind === "done" && result.value.kind === "running") return;
		// A preview is good for one start, and what refused this one can have changed what the next would do.
		await read();
		if (result.kind === "done" && result.value.kind === "refused")
			setRefusal(t("refusal", result.value.why, result.value.detail));
		else setRefusal(t("noAnswer"));
	};
	return {
		shown,
		preview,
		acts,
		run,
		until,
		refusal,
		off: !acts || preview.refusal !== "" || run?.state === "running" || until !== undefined,
		pending: action.pending,
		check: () => void read(),
		ask: () => void ask(),
		question:
			asking === undefined ? null : (
				<ConfirmSheet
					act={t("start")}
					danger={false}
					data={{ "data-hc-roles-confirm": asking.id, "data-tenant-page": "" }}
					onClose={() => setAsking(undefined)}
					onConfirm={() => start(asking)}
					text={t("startText", asking.folder, machineOf(asking.space))}
					title={t("startTitle", asking.name)}
				>
					<Plan preview={asking} />
				</ConfirmSheet>
			),
	};
}

/** What a start does, one row for each agent: the question before it shows the same rows. */
function Plan({ preview }: { readonly preview: Preview }) {
	const { t } = useMessages(messages);
	const { launches, handoff, notice } = preview;
	const uses = ({ harness, model, level, account }: Launch) => t("uses", harness, model, level, account);
	const coordinator = notice[0]?.terminal;
	return (
		<RowList data={{ "data-hc-roles-plan": "", "data-tenant-list": "" }}>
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
		<section className={styles.role} data-hc-roles-run={state} data-tenant-card="">
			<Heading data-tenant-section="" level={3} size={5}>
				{t("lastStart")}
			</Heading>
			<output className={styles.quiet}>
				{t("runAt", run.at)}. {state === "done" && partly ? t("runPart") : t("run", state, detail)}
			</output>
			{state === "running" ? null : (
				<RowList data={{ "data-tenant-list": "" }}>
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
