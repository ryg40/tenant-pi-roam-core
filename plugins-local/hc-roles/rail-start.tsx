// "Set" and "Start" of the chosen space in the rail, and the one line of what Start would do. The start is the one of the
// page (`useStart`): the same preview, question and refusals.
//
// The two parts stand in no box of their own (`display: contents`), so the card of the space can place them apart: it
// finds them by `data-hc-roles-rail`, "buttons" and "line".

import { Button } from "@earendil-works/elanor-react";
import { ErrorLine, plugin, useHeld, useLinkHref, useMessages } from "@earendil-works/pi-roam/v1/web";
import { type HeldNext, type HeldStart, READ, rolesPath, usePanelOpen } from "./hold.ts";
import { messages } from "./messages.ts";
import { HcRoles, type Run, type Space } from "./own.ts";
import { hcRolesPlugin } from "./plugin.ts";
import styles from "./rail.module.css";
import { useRailSpace } from "./rail-space.ts";
import { useStart } from "./start-part.tsx";

/** The part, by its name for `tenant.hc-window`. */
export const RailStart = plugin(hcRolesPlugin.name).component<{ readonly space: string }>("rail-start");

/** The part, for a space; another space begins anew, so no question of the one before it stays. */
export function StartView({ space }: { readonly space: string }) {
	return <Shown id={space} key={space} />;
}

function Shown({ id }: { readonly id: string }) {
	const rail = useRailSpace(id);
	const roles = useHeld(HcRoles, rail.kind === "ready" ? {} : undefined, READ.start);
	const { t } = useMessages(messages);
	if (rail.kind === "hidden") return null;
	if (rail.kind === "ready" && roles.kind === "ready")
		return <Start held={roles.held} next={rail.next} space={rail.space} />;
	const said = rail.kind === "said" ? rail : { text: t("reading"), failed: false };
	return (
		<div className={styles.line} data-hc-roles-rail="line">
			{said.failed ? <ErrorLine text={said.text} /> : <p className={styles.quiet}>{said.text}</p>}
		</div>
	);
}

/** How long the end of a start shows here. The page of the plugin keeps it. */
const RUN_SHOWN_MS = 600_000;

function Start({ held, next, space }: { readonly held: HeldStart; readonly next: HeldNext; readonly space: Space }) {
	const { t } = useMessages(messages);
	const [open, setOpen] = usePanelOpen();
	const start = useStart(held, next, space);
	const { shown, preview, run, until } = start;
	const wrong =
		start.refusal ??
		(until === undefined ? undefined : t("startOpen", until)) ??
		(shown.kind === "failed" ? t("previewFailed", shown.detail) : undefined) ??
		(preview?.refusal || undefined);
	const line = shown.kind === "reading" ? t("checking") : preview?.text;
	const recent = run !== undefined && (run.state === "running" || Date.now() - run.at < RUN_SHOWN_MS);
	return (
		<div className={styles.apart} data-hc-roles-rail="start">
			<div className={styles.buttons} data-hc-roles-rail="buttons">
				<Button
					aria-expanded={open}
					className={styles.pill}
					data-hc-roles-set-open=""
					density="compact"
					hierarchy="secondary"
					onClick={() => setOpen(!open)}
					title={t("setShows", open)}
				>
					{t("set")}
				</Button>
				<Button
					className={`${styles.pill} ${styles.launch}`}
					data-hc-roles-start=""
					density="compact"
					disabled={start.off}
					onClick={start.ask}
					pending={start.pending}
					title={wrong ?? line}
				>
					{t("start")}
				</Button>
			</div>
			<div className={styles.line} data-hc-roles-rail="line">
				{line === undefined ? null : (
					<p
						className={styles.preview}
						title={preview === undefined ? line : t("checkedAt", preview.text, preview.at)}
					>
						{line}
					</p>
				)}
				<ErrorLine text={wrong} />
				{shown.kind === "failed" || (preview !== undefined && preview.refusal !== "") ? (
					<Button
						className={styles.pill}
						data-hc-roles-check=""
						density="compact"
						hierarchy="secondary"
						onClick={start.check}
						pending={start.pending}
						title={t("check")}
					>
						{t("checkShort")}
					</Button>
				) : null}
				{recent ? <LastRun run={run} /> : null}
			</div>
			{start.question}
		</div>
	);
}

/** What became of the start, in short: the page of the plugin has the terminals. */
function LastRun({ run }: { readonly run: Run }) {
	const { t } = useMessages(messages);
	const linkHref = useLinkHref();
	const { state, detail, started, missed, staged, notice } = run;
	const partly = missed.length > 0 || started.some(({ problem }) => problem !== "");
	const words = [
		state === "done" && partly ? t("runPart") : t("run", state, detail),
		staged === "" ? "" : `${t("staged", staged)}. ${t("stagedWhat")}`,
		notice === null || notice.state === "sent" ? "" : t("noticeState", notice.state, notice.detail),
	];
	return (
		<div data-hc-roles-run={state}>
			<output className={styles.quiet}>{words.filter((word) => word !== "").join(" ")}</output>{" "}
			{started.some(({ unasked }) => unasked) ? (
				<strong className={styles.warning}>{t("startedUnasked")} </strong>
			) : null}
			{state === "running" ? null : (
				<a className={styles.link} href={linkHref(rolesPath(run.space))}>
					{t("details")}
				</a>
			)}
		</div>
	);
}
