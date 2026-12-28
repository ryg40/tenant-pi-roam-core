// Bottom-left result toast for Walkr answers: renders `WalkrResultState` (Working…, Answer sent / Request sent,
// Not confirmed, or a refusal with Retry and Close controls) without touching Walkr's "Not in Walkr" strip.

import { Button } from "@earendil-works/elanor-react";
import { useMessages } from "@earendil-works/pi-roam/v1/web";
import { messages } from "./messages.ts";
import {
	type OpenWalkrFailure,
	SENT_TOAST_MS,
	shownWalkrOutcome,
	type WalkrOutcome,
	type WalkrResultState,
} from "./walkr-result-state.ts";
import styles from "./walkr-result-toast.module.css";

export type WalkrResultToastProps = {
	readonly state: WalkrResultState;
	readonly selectedSession: string | null;
	readonly canRetryNow: boolean;
	readonly onRetry: (outcome: OpenWalkrFailure) => void;
	readonly onClose: (outcomeId: number) => void;
};

function headingOf(
	outcome: WalkrOutcome,
	selectedSession: string | null,
	labels: {
		readonly sent: string;
		readonly requestSent: string;
		readonly unconfirmed: string;
		readonly failed: string;
	},
): string {
	const offSession = outcome.title !== "" && selectedSession !== outcome.request.sessionId;
	switch (outcome.kind) {
		case "sent": {
			const label = outcome.request.op === "expand" ? labels.requestSent : labels.sent;
			return `✓ ${label}${offSession ? ` · ${outcome.title}` : ""}`;
		}
		case "unconfirmed":
			return `${labels.unconfirmed}${offSession ? ` · ${outcome.title}` : ""}`;
		case "failed": {
			const base = outcome.message || labels.failed;
			return offSession ? `${outcome.title}: ${base}` : base;
		}
	}
}

/** Renders the active bottom-left Walkr result toast, or nothing when idle. */
export function WalkrResultToast({ state, selectedSession, canRetryNow, onRetry, onClose }: WalkrResultToastProps) {
	const { t } = useMessages(messages);
	const outcome = shownWalkrOutcome(state, selectedSession);
	const working = state.running.length > 0;
	if (outcome === null && !working) return null;

	const failed = outcome !== null && outcome.kind !== "sent";
	const kind = outcome === null ? "working" : outcome.kind === "sent" ? "done" : outcome.kind;
	const duration = !working && outcome?.kind === "sent" ? SENT_TOAST_MS : null;
	const detail =
		outcome === null
			? ""
			: outcome.kind === "sent"
				? outcome.note
				: outcome.kind === "unconfirmed"
					? outcome.message
					: "";
	// In the open session, `pending` locks the form until settled so "Not confirmed" stays reachable without Close.
	const canClose =
		outcome !== null && !(outcome.kind === "unconfirmed" && selectedSession === outcome.request.sessionId);
	const className = [styles.toast, kind === "done" ? styles.ok : failed ? styles.error : ""].filter(Boolean).join(" ");

	return (
		<div className={className} data-walkr-result={kind} role={failed ? "alert" : "status"}>
			{outcome !== null ? (
				<>
					<div className={styles.row}>
						<span className={failed ? `${styles.heading} ${styles.fail}` : styles.heading}>
							{headingOf(outcome, selectedSession, {
								sent: t("answerSent"),
								requestSent: t("requestSent"),
								unconfirmed: t("notConfirmed"),
								failed: t("answerFailed"),
							})}
						</span>
						<div className={styles.actions}>
							{failed && outcome.canRetry ? (
								<Button
									className={styles.action}
									density="compact"
									disabled={
										!canRetryNow ||
										state.running.some((entry) => entry.sessionId === outcome.request.sessionId)
									}
									hierarchy="secondary"
									onClick={() => onRetry(outcome)}
								>
									{t("retryAction")}
								</Button>
							) : null}
							{canClose ? (
								<Button
									className={styles.action}
									density="compact"
									hierarchy="secondary"
									onClick={() => onClose(outcome.id)}
								>
									{t("close")}
								</Button>
							) : null}
						</div>
					</div>
					{working ? <output className={styles.detail}>{t("working")}</output> : null}
					{detail !== "" ? <p className={styles.detail}>{detail}</p> : null}
					{duration !== null ? (
						<span
							aria-hidden="true"
							className={styles.ttl}
							key={outcome.id}
							onAnimationEnd={() => onClose(outcome.id)}
							style={{ animationDuration: `${duration}ms` }}
						/>
					) : null}
				</>
			) : (
				<div className={styles.row}>
					<span>{t("working")}</span>
				</div>
			)}
		</div>
	);
}
