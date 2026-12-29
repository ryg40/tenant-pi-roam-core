// Top-level Notes app: owner check, default and `~choose` routes (last opened note or open hc space projects), local
// folder resolution (replacing worktrees/subfolders with their canonical project), and remote-computer notice.

import {
	type AppProps,
	ErrorLine,
	NotAvailable,
	useLinks,
	useMe,
	useMessages,
	usePageSlot,
} from "@earendil-works/pi-roam/v1/web";
import { useEffect, useLayoutEffect } from "react";
import { type HeldNotes, LastProject, useNotes, useOnlineLoad, useOwner } from "./hold.ts";
import { messages } from "./messages.ts";
import { NoteEditor } from "./note-editor.tsx";
import styles from "./notes.module.css";
import { NoteNotice, NotesFrame } from "./notes-frame.tsx";
import { isFolder } from "./own.ts";
import { ProjectChooser } from "./project-chooser.tsx";
import { type NotesRoute, nameOf } from "./route.ts";

const DEFAULTS = { kind: "default" } as const;

/** The Notes page. */
export function NotesView({ focus, route }: AppProps<NotesRoute>) {
	const links = useLinks();
	const me = useMe();
	const owner = useOwner();
	const notesHold = useNotes();
	const { t } = useMessages(messages);
	const [lastProject, setLastProject] = usePageSlot(LastProject);

	useLayoutEffect(() => {
		if (focus !== null) links.replace(focus, DEFAULTS);
	}, [focus, links]);

	const target = route.value;
	const redirectLast =
		owner && notesHold.kind === "ready" && target.kind === "default" && lastProject !== null && isFolder(lastProject)
			? lastProject
			: undefined;
	useEffect(() => {
		if (redirectLast !== undefined) route.replace({ kind: "folder", folder: redirectLast });
	}, [redirectLast, route]);

	if (focus !== null || me === undefined) return null;
	if (!owner || notesHold.kind === "unavailable") return <NotAvailable />;
	if (notesHold.kind === "failed") {
		return (
			<div className={styles.page} data-tenant-page="window">
				<div className={styles.center}>
					<div data-semantic="negative" data-tenant-notice="">
						<ErrorLine text={notesHold.error} />
					</div>
				</div>
			</div>
		);
	}
	if (notesHold.kind === "loading") return null;

	const openFolder = (folder: string) => route.go({ kind: "folder", folder });

	switch (target.kind) {
		case "default":
		case "choose":
			return redirectLast !== undefined ? null : (
				<div className={styles.page} data-tenant-page="window">
					<ProjectChooser held={notesHold.held} onPick={openFolder} />
				</div>
			);
		case "remote":
			return (
				<NotesFrame notesHeld={notesHold.held} onPickProject={openFolder} title={t("title")}>
					<NoteNotice body={t("remoteOnlyBody", target.machine, target.folder)} title={t("remoteOnlyTitle")} />
				</NotesFrame>
			);
		case "folder":
			return (
				<OfFolder
					folder={target.folder}
					held={notesHold.held}
					key={target.folder}
					lastProject={lastProject}
					route={route}
					setLastProject={setLastProject}
				/>
			);
	}
}

/** Resolves `folder` to its canonical project on this computer before opening the note editor. */
function OfFolder({
	folder,
	held,
	lastProject,
	route,
	setLastProject,
}: {
	readonly folder: string;
	readonly held: HeldNotes;
	readonly lastProject: string | null;
	readonly route: AppProps<NotesRoute>["route"];
	readonly setLastProject: (project: string | null) => void;
}) {
	const { t } = useMessages(messages);
	const { value: resolved, error } = useOnlineLoad(held, (ctx) => held.plain.resolve({ folder }, ctx));
	const openFolder = (next: string) => route.go({ kind: "folder", folder: next });

	useEffect(() => {
		if (resolved === undefined) return;
		if (resolved.kind === "project") {
			setLastProject(resolved.project);
			if (resolved.project !== folder) route.replace({ kind: "folder", folder: resolved.project });
		} else if (resolved.reason === "not-found" && lastProject === folder) {
			setLastProject(null);
		}
	}, [resolved, folder, lastProject, route, setLastProject]);

	if (resolved === undefined) {
		return error === undefined ? null : (
			<div className={styles.page} data-tenant-page="window">
				<div className={styles.center}>
					<div data-semantic="negative" data-tenant-notice="">
						<ErrorLine text={t("resolveFailed", error)} />
					</div>
				</div>
			</div>
		);
	}
	if (resolved.kind === "refused") {
		return (
			<NotesFrame notesHeld={held} onPickProject={openFolder} title={nameOf(folder)} titleTooltip={folder}>
				<NoteNotice body={t("refusal", resolved.reason, resolved.detail)} title={t("unreadableTitle")} />
			</NotesFrame>
		);
	}
	return resolved.project !== folder ? null : (
		<NoteEditor notesHeld={held} onChangeProject={openFolder} project={resolved.project} />
	);
}
