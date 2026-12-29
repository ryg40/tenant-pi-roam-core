// The Quota page: a row for each account, and in it a line for each window.

import { Button, Container, EmptyState, Heading, Meter } from "@earendil-works/elanor-react";
import { type AppProps, ErrorLine, NotAvailable, useLinks, useMe, useMessages } from "@earendil-works/pi-roam/v1/web";
import { type ReactNode, useEffect, useLayoutEffect, useState } from "react";
import { useOnline, useQuota } from "./hold.ts";
import { messages, type Words } from "./messages.ts";
import type { Left, Level, Row, Window } from "./own.ts";
import styles from "./quota.module.css";

const ROWS = ["rows"] as const;

/** Where a thing that is opened inside this app goes: to its own page. */
const DEFAULTS = { kind: "default" } as const;

/** How often the page counts the times on. They show whole minutes. */
const TICK_MS = 10_000;

/** The page. */
export function QuotaView({ focus }: AppProps) {
	const links = useLinks();
	const me = useMe();
	useLayoutEffect(() => {
		if (focus !== null) links.replace(focus, DEFAULTS);
	}, [focus, links]);
	if (focus !== null) return null;
	if (me?.kind === "person" && !me.owner) return <NotAvailable />;
	return (
		<Container className={styles.page} data-quota="" data-tenant-page="">
			<Shown />
		</Container>
	);
}

function Shown() {
	const quota = useQuota(ROWS);
	const online = useOnline();
	const { t } = useMessages(messages);
	if (!online) return <Empty title={t("pageOffline")} />;
	switch (quota.kind) {
		case "loading":
			return null;
		case "ready": {
			const { rows } = quota.held.data;
			if (rows === null) return null;
			return rows.length === 0 ? <Empty title={t("none")}>{t("noneWhat")}</Empty> : <Rows rows={rows} />;
		}
		case "failed":
			return (
				<div data-semantic="negative" data-tenant-notice="">
					<ErrorLine text={quota.error} />
				</div>
			);
		case "unavailable":
			return <NotAvailable />;
	}
}

function Rows({ rows }: { readonly rows: readonly Row[] }) {
	const [exact, setExact] = useState(false);
	const now = useNow();
	const { t } = useMessages(messages);
	return (
		<>
			<div className={styles.head} data-tenant-head="">
				<Heading level={1} size={3}>
					{t("title")}
				</Heading>
				<Button hierarchy="secondary" onClick={() => setExact(!exact)}>
					{t(exact ? "timeLeft" : "exactTimes")}
				</Button>
			</div>
			<ul className={styles.rows} data-tenant-parts="">
				{rows.map((row) => (
					<RowShown exact={exact} key={row.label} now={now} row={row} />
				))}
			</ul>
		</>
	);
}

/** The time now, counted on while the caller shows. */
export function useNow(): number {
	const [now, setNow] = useState(Date.now);
	useEffect(() => {
		const timer = setInterval(() => setNow(Date.now()), TICK_MS);
		return () => clearInterval(timer);
	}, []);
	return now;
}

type Times = { readonly now: number; readonly exact: boolean };

function RowShown({ row, ...times }: Times & { readonly row: Row }) {
	const { t } = useMessages(messages);
	return (
		<li className={styles.row} data-quota-row={row.label} data-tenant-card="">
			<div className={styles.account} data-tenant-section="">
				<Heading data-tenant-title="" level={2} size={5}>
					{row.label}
				</Heading>
				{row.active ? (
					<span className={styles.fact} data-tenant-state="done">
						{t("active")}
					</span>
				) : null}
				{row.plan === null ? null : <span className={styles.fact}>{t("plan", row.plan)}</span>}
				{row.state === "ok" ? null : (
					<span
						className={styles.fact}
						data-semantic={row.state === "stale" ? "warning" : "negative"}
						data-tenant-notice=""
					>
						<span className={styles.state} data-quota-state={row.state}>
							{t(row.state)}
						</span>
						. {t(row.state === "stale" ? "staleWhat" : "errorWhat")}
					</span>
				)}
			</div>
			{row.windows.length === 0 ? null : (
				<div className={styles.windows}>
					{row.windows.map((window) => (
						<WindowShown key={window.label} window={window} {...times} />
					))}
				</div>
			)}
		</li>
	);
}

const SEMANTIC = {
	normal: "neutral",
	low: "warning",
	exhausted: "negative",
	unavailable: "neutral",
} as const satisfies {
	[level in Level]: string;
};

function WindowShown({ window, now, exact }: Times & { readonly window: Window }) {
	const { label, level, left, resetsAt } = window;
	const { t } = useMessages(messages);
	return (
		<div className={styles.window} data-quota-window={label}>
			<span>{label}</span>
			{/* Hidden from assistive technology: the text beside it says the value. */}
			<Meter.Root
				aria-hidden
				className={styles.meter}
				data-tenant-meter=""
				semantic={SEMANTIC[level]}
				value={fillOf(left)}
			>
				<Meter.Track>
					<Meter.Indicator />
				</Meter.Track>
			</Meter.Root>
			<span className={styles.left}>
				{level === "low" || level === "exhausted" ? (
					<span className={styles.state} data-quota-state={level}>
						{t(level)}
						{", "}
					</span>
				) : null}
				{leftText(left, t)}
			</span>
			{resetsAt === null ? null : (
				<time className={styles.reset} dateTime={new Date(resetsAt).toISOString()} title={whenOf(resetsAt)}>
					{resetText(resetsAt, { now, exact }, t)}
				</time>
			)}
		</div>
	);
}

/** The length of the meter, in percent. */
export function fillOf(left: Left): number {
	switch (left.kind) {
		case "percent":
		case "dollars":
			return left.percent;
		case "unlimited":
			return 100;
		case "none":
			return 0;
	}
}

/** What is left, in words. */
export function leftText(left: Left, t: Words): string {
	switch (left.kind) {
		case "percent":
			return t("percentLeft", left.percent);
		case "dollars":
			return t("dollarsLeft", left.dollars);
		case "unlimited":
			return t("unlimited");
		case "none":
			return t("unavailable");
	}
}

function resetText(at: number, { now, exact }: Times, t: Words): string {
	if (at <= now) return exact ? t("resetPassedAt", whenOf(at)) : t("resetPassed");
	return exact ? t("resetsAt", whenOf(at)) : t("resetsIn", t("time", at - now));
}

const WHEN = new Intl.DateTimeFormat(undefined, {
	weekday: "short",
	month: "short",
	day: "numeric",
	hour: "2-digit",
	minute: "2-digit",
	timeZoneName: "short",
});

/** A time in the zone of the reader. */
export function whenOf(at: number): string {
	return WHEN.format(at);
}

function Empty({ title, children }: { readonly title: string; readonly children?: ReactNode }) {
	return (
		<EmptyState.Root data-quota-empty="" data-tenant-empty="">
			<EmptyState.Body>
				<EmptyState.Copy>
					<EmptyState.Title level={1}>{title}</EmptyState.Title>
					{children === undefined ? null : <EmptyState.Description>{children}</EmptyState.Description>}
				</EmptyState.Copy>
			</EmptyState.Body>
		</EmptyState.Root>
	);
}
