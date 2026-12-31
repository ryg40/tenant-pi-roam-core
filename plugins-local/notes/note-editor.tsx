// Full-page editor for one project's `.local/NOTES.md`, driven by `NoteSaver`: its source to write, or rendered to read.

import { Button } from "@earendil-works/elanor-react";
import { ErrorLine, NotAvailable, useAction, useHost, useMessages, usePageSlot } from "@earendil-works/pi-roam/v1/web";
import { useEffect, useLayoutEffect, useSyncExternalStore } from "react";
import { type HeldNotes, type HeldProjectNote, Rendered, useOnline, useProjectNote } from "./hold.ts";
import { messages, type Words } from "./messages.ts";
import { NoteReader, ShowAsMenu } from "./note-reader.tsx";
import { type EditorState, hasUnsaved, type NoteSaver, saverOf } from "./note-saver.ts";
import styles from "./notes.module.css";
import { NoteNotice, NotesFrame, type StatusLine } from "./notes-frame.tsx";
import { overLimitBytes } from "./own.ts";
import { nameOf } from "./route.ts";

/** Binds a held `ProjectNote` and tab lifecycle events to the project's single `NoteSaver`. */
export function useDriveSaver(project: string, held: HeldProjectNote, role: "editor" | "background"): NoteSaver {
	const host = useHost();
	const action = useAction(held);
	const online = useOnline();
	const snapshot = held.data.snapshot;
	const saver = saverOf(host, project);

	// Order matters on mount: reconcile live refs and server snapshot before attaching and resuming.
	useLayoutEffect(() => {
		saver.sync(held, action.overlap, online, snapshot);
	}, [saver, held, action.overlap, online, snapshot]);

	useLayoutEffect(() => {
		saver.attach(role);
		return () => {
			if (role === "editor") saver.flush();
			saver.detach(role);
		};
	}, [saver, role]);

	useEffect(() => {
		const onVisibility = () => {
			if (document.hidden) {
				if (role === "editor") saver.flush();
			} else saver.retryIfRefused();
		};
		const onPageHide = () => saver.flush();
		const onFocus = () => saver.retryIfRefused();
		document.addEventListener("visibilitychange", onVisibility);
		if (role === "editor") window.addEventListener("pagehide", onPageHide);
		window.addEventListener("focus", onFocus);
		return () => {
			document.removeEventListener("visibilitychange", onVisibility);
			if (role === "editor") window.removeEventListener("pagehide", onPageHide);
			window.removeEventListener("focus", onFocus);
		};
	}, [saver, role]);

	return saver;
}

type EditorProps = {
	readonly project: string;
	readonly notesHeld: HeldNotes;
	readonly onChangeProject: (folder: string) => void;
};

/** Holds one project's `ProjectNote` and draws its frame, conflict bar, and full-page editor. */
export function NoteEditor({ project, notesHeld, onChangeProject }: EditorProps) {
	const hold = useProjectNote(project);
	const { t } = useMessages(messages);
	if (hold.kind === "unavailable") return <NotAvailable />;
	if (hold.kind === "ready")
		return (
			<NoteEditorReady
				held={hold.held}
				key={project}
				notesHeld={notesHeld}
				onChangeProject={onChangeProject}
				project={project}
			/>
		);
	const status: StatusLine =
		hold.kind === "failed"
			? { text: t("statusNotSaved", hold.error), tone: "error" }
			: { text: t("reading"), tone: "normal" };
	return (
		<NotesFrame
			currentProject={project}
			notesHeld={notesHeld}
			onPickProject={(next) => {
				if (next !== project) onChangeProject(next);
			}}
			status={status}
			title={nameOf(project)}
			titleTooltip={project}
		>
			{hold.kind === "failed" ? (
				<div className={styles.center}>
					<div data-semantic="negative" data-tenant-notice="">
						<ErrorLine text={hold.error} />
					</div>
				</div>
			) : null}
		</NotesFrame>
	);
}

/** Ready editor once `ProjectNote` is held. */
function NoteEditorReady({
	project,
	held,
	notesHeld,
	onChangeProject,
}: EditorProps & { readonly held: HeldProjectNote }) {
	const online = useOnline();
	const { t } = useMessages(messages);
	const [rendered, setRendered] = usePageSlot(Rendered, project);
	const saver = useDriveSaver(project, held, "editor");
	const state = useSyncExternalStore(saver.subscribe, saver.getSnapshot);

	const name = nameOf(project);
	const over = state.kind === "ready" ? overLimitBytes(state.draft) : undefined;
	return (
		<NotesFrame
			currentProject={project}
			notesHeld={notesHeld}
			onPickProject={(next) => {
				if (next === project) return;
				saver.flush();
				onChangeProject(next);
			}}
			showAs={state.kind === "ready" ? <ShowAsMenu onChoose={setRendered} rendered={rendered} /> : undefined}
			status={statusOf(state, online, over, t)}
			title={name}
			titleTooltip={project}
		>
			{state.kind === "ready" && state.issue.kind === "conflict" ? (
				<div className={styles.conflict} data-semantic="warning" data-tenant-notice="" role="alert">
					<p className={styles.conflictText}>{t("conflictLine")}</p>
					<div className={styles.conflictActions}>
						<Button
							density="compact"
							disabled={state.saving}
							hierarchy="secondary"
							onClick={() => saver.loadFile()}
						>
							{t("loadFile")}
						</Button>
						<Button
							density="compact"
							disabled={state.saving || !online || over !== undefined}
							hierarchy="primary"
							onClick={() => saver.keepMine()}
						>
							{t("keepMine")}
						</Button>
					</div>
				</div>
			) : null}
			{state.kind === "unreadable" ? (
				<NoteNotice body={t("refusal", state.reason, state.detail)} title={t("unreadableTitle")} />
			) : state.kind === "loading" ? null : (
				<div className={styles.paper} data-tenant-card="">
					{rendered ? <NoteReader label={t("noteOf", name)} text={state.draft} /> : null}
					{/* Stays mounted while the note is read: its undo steps, cursor and scroll position are there again after. */}
					<textarea
						aria-label={t("noteOf", name)}
						className={styles.editor}
						hidden={rendered}
						onChange={(event) => saver.edit(event.target.value)}
						placeholder={t("placeholder")}
						value={state.draft}
					/>
				</div>
			)}
		</NotesFrame>
	);
}

function statusOf(state: EditorState, online: boolean, over: number | undefined, t: Words): StatusLine {
	switch (state.kind) {
		case "loading":
			return { text: t("reading"), tone: "normal" };
		case "unreadable":
			return { text: t("statusNotSaved", t("refusal", state.reason, state.detail)), tone: "error" };
		case "ready": {
			if (state.saving) return { text: t("statusSaving"), tone: "normal" };
			if (over !== undefined)
				return { text: t("statusNotSaved", t("refusal", "too-large", String(over))), tone: "error" };
			if (state.issue.kind === "conflict")
				return state.issue.refused === undefined
					? { text: t("statusConflict"), tone: "warning" }
					: {
							text: t("statusNotSaved", t("refusal", state.issue.refused.reason, state.issue.refused.detail)),
							tone: "error",
						};
			if (!online) return { text: t("statusOffline"), tone: "warning" };
			if (state.issue.kind === "refused")
				return { text: t("statusNotSaved", t("refusal", state.issue.reason, state.issue.detail)), tone: "error" };
			if (state.issue.kind === "failed") return { text: t("statusNotSaved", state.issue.text), tone: "error" };
			if (hasUnsaved(state)) return { text: t("statusUnsaved"), tone: "normal" };
			return { text: t(state.base.exists ? "statusSaved" : "statusEmpty"), tone: "normal" };
		}
	}
}
