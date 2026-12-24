// The block "Quota" in the left rail of `tenant.hc-window`, which draws it by its name: a line for each account, with a
// chip for each window. Its fill is what is left. The words of a state stand in the tooltip and in the name of the line.

import { Tooltip } from "@earendil-works/elanor-react";
import {
	CloseIcon,
	homePath,
	plugin,
	RefreshIcon,
	useLinkHref,
	useMessages,
	WarningIcon,
} from "@earendil-works/pi-roam/v1/web";
import { useId } from "react";
import { QuotaApp, useOnline, useOwner, useQuota } from "./hold.ts";
import { messages, type Words } from "./messages.ts";
import type { Row, Window } from "./own.ts";
import { quotaPlugin } from "./plugin.ts";
import { fillOf, leftText, useNow, whenOf } from "./quota-view.tsx";
import styles from "./rail-panel.module.css";

/** The block. `tenant.hc-window` has a copy of this declaration, since a plugin cannot import from another one. */
export const RailPanel = plugin(quotaPlugin.name).component<object>("rail-panel");

const PAGE = homePath([], QuotaApp);
const ROWS = ["rows"] as const;

/** How many chips stand beside each other: the most that fit into a rail of 260 px. */
const COLUMNS = 2;

/** The block; nothing for a person who is not an owner. */
export function RailPanelView() {
	const owner = useOwner();
	const title = useId();
	const { t } = useMessages(messages);
	if (!owner) return null;
	return (
		<section aria-labelledby={title} className={styles.panel} data-quota-rail="">
			<h2 className={styles.title} id={title}>
				{t("title")}
			</h2>
			<Shown />
		</section>
	);
}

function Shown() {
	const quota = useQuota(ROWS);
	const online = useOnline();
	const { t } = useMessages(messages);
	if (!online) return <Line text={t("railOffline")} />;
	switch (quota.kind) {
		case "loading":
			return <Line text={t("railWaiting")} />;
		case "failed":
			return <Line text={quota.error} />;
		case "unavailable":
			return <Line text={t("unavailable")} />;
		case "ready": {
			const { rows } = quota.held.data;
			if (rows === null) return <Line text={t("railWaiting")} />;
			return rows.length === 0 ? <Line text={t("none")} /> : <Rows rows={rows} />;
		}
	}
}

function Line({ text }: { readonly text: string }) {
	return <output className={styles.line}>{text}</output>;
}

function Rows({ rows }: { readonly rows: readonly Row[] }) {
	const now = useNow();
	return (
		<ul className={styles.rows}>
			{rows.map((row) => (
				<Account key={row.label} now={now} row={row} />
			))}
		</ul>
	);
}

/** One account. Its columns are those of all rows, since the names are shorter than their column. */
function Account({ row, now }: { readonly row: Row; readonly now: number }) {
	const linkHref = useLinkHref();
	const { t } = useMessages(messages);
	const details = detailsOf(row, now, t);
	return (
		<li>
			<Tooltip.Root>
				<Tooltip.Trigger
					render={
						<a
							aria-label={[nameOf(row, t), ...details].join("; ")}
							className={styles.account}
							data-quota-rail-row={row.label}
							href={linkHref(PAGE)}
						>
							<span className={styles.name} data-quota-tint={row.tint}>
								{row.label}
								{row.active ? "*" : ""}
							</span>
							<span className={styles.chips}>
								{row.windows.map((window) => (
									<Chip key={window.label} window={window} />
								))}
								<Meta now={now} row={row} />
							</span>
						</a>
					}
				/>
				<Tooltip.Portal>
					<Tooltip.Positioner side="right">
						<Tooltip.Popup>
							<strong>{nameOf(row, t)}</strong>
							{details.map((line) => (
								<div key={line}>{line}</div>
							))}
						</Tooltip.Popup>
					</Tooltip.Positioner>
				</Tooltip.Portal>
			</Tooltip.Root>
		</li>
	);
}

function Chip({ window }: { readonly window: Window }) {
	const { t } = useMessages(messages);
	const { level, left } = window;
	return (
		<span className={styles.chip} data-quota-level={level}>
			<span className={styles.fill} style={{ inlineSize: `${level === "unavailable" ? 100 : fillOf(left)}%` }} />
			{level === "low" ? <WarningIcon className={styles.icon} /> : null}
			{level === "exhausted" ? <CloseIcon className={styles.icon} /> : null}
			<span className={styles.text}>{chipText(window, t)}</span>
		</span>
	);
}

/**
 * What stands after the chips: that the row is old or failed, else the time to the reset of the lowest window. The
 * state takes a line of its own when no column is free; the reset is then only in the tooltip.
 */
function Meta({ row, now }: { readonly row: Row; readonly now: number }) {
	const { t } = useMessages(messages);
	if (row.state !== "ok")
		return (
			<span className={styles.meta} data-quota-state={row.state}>
				{row.state === "error" ? <CloseIcon className={styles.icon} /> : null}
				<span className={styles.text}>{t(row.state)}</span>
			</span>
		);
	const at = nextReset(row, now);
	if (at === undefined || row.windows.length % COLUMNS === 0) return null;
	return (
		<span className={styles.meta}>
			<RefreshIcon className={styles.icon} />
			<span className={styles.text}>{t("time", at - now)}</span>
		</span>
	);
}

/** The reset of the window with the least left, of those whose reset is still to come. */
function nextReset({ windows }: Row, now: number): number | undefined {
	const open = windows.filter(({ level, resetsAt }) => level !== "unavailable" && resetsAt !== null && resetsAt > now);
	const [lowest] = open.sort((a, b) => fillOf(a.left) - fillOf(b.left));
	return lowest?.resetsAt ?? undefined;
}

function chipText({ label, left }: Window, t: Words): string {
	switch (left.kind) {
		case "percent":
			return t("chipPercent", label, left.percent);
		case "dollars":
			return t("chipDollars", label, left.dollars);
		case "unlimited":
			return label;
		case "none":
			return t("chipUnavailable", label);
	}
}

function nameOf({ label, active }: Row, t: Words): string {
	return active ? `${label}, ${t("active")}` : label;
}

/** Everything about the account, in words: for the tooltip and for a screen reader. */
function detailsOf({ state, windows }: Row, now: number, t: Words): readonly string[] {
	const lines = windows.map(({ label, level, left, resetsAt }) => {
		const words = level === "low" || level === "exhausted" ? [t(level), leftText(left, t)] : [leftText(left, t)];
		if (resetsAt !== null)
			words.push(
				resetsAt > now ? `${t("resetsIn", t("time", resetsAt - now))} (${whenOf(resetsAt)})` : t("resetPassed"),
			);
		return t("windowDetail", label, words.join(", "));
	});
	return state === "ok" ? lines : [`${t(state)}: ${t(state === "stale" ? "staleWhat" : "errorWhat")}`, ...lines];
}
