// Shared frame for every Notes screen: header with title, Change project button, optional status line, centered empty
// notice helper, and the ProjectChooser sheet.

import { Button, EmptyState, Heading } from "@earendil-works/elanor-react";
import { FolderOpenIcon, SheetFrame, useMessages, useSheet } from "@earendil-works/pi-roam/v1/web";
import type { ReactNode } from "react";
import type { HeldNotes } from "./hold.ts";
import { messages } from "./messages.ts";
import styles from "./notes.module.css";
import { ProjectChooser } from "./project-chooser.tsx";

const CHOOSE_SHEET = "choose-project";

/** Status text and tone shown on the right side of the header. */
export type StatusLine = { readonly text: string; readonly tone: "normal" | "warning" | "error" };

type FrameProps = {
	readonly title: string;
	readonly titleTooltip?: string;
	readonly currentProject?: string;
	readonly notesHeld: HeldNotes;
	readonly status?: StatusLine;
	/** A control for how the note shows, beside "Change project". */
	readonly showAs?: ReactNode;
	readonly onPickProject: (folder: string) => void;
	readonly children?: ReactNode;
};

/** Draws the Notes page header, optional status line, main body, and project-picker sheet. */
export function NotesFrame(props: FrameProps) {
	const { t } = useMessages(messages);
	const sheet = useSheet();
	return (
		<div className={styles.page} data-tenant-page="window">
			<header className={styles.head} data-tenant-head="">
				<div className={styles.headLeft}>
					<Heading className={styles.projectTitle} level={1} size={5} title={props.titleTooltip}>
						{props.title}
					</Heading>
					<Button
						density="compact"
						hierarchy="tertiary"
						iconStart={<FolderOpenIcon />}
						onClick={() => sheet.open(CHOOSE_SHEET)}
					>
						{t("changeProject")}
					</Button>
					{props.showAs}
				</div>
				{props.status === undefined ? null : (
					<output className={styles.status} data-tone={props.status.tone}>
						{props.status.text}
					</output>
				)}
			</header>
			{props.children}
			{sheet.isOpen(CHOOSE_SHEET) ? (
				<SheetFrame onClose={() => sheet.close()} title={t("chooseProject")}>
					<ProjectChooser
						currentProject={props.currentProject}
						held={props.notesHeld}
						inSheet
						onPick={(next) => {
							sheet.close();
							props.onPickProject(next);
						}}
					/>
				</SheetFrame>
			) : null}
		</div>
	);
}

/** Centered plain-English notice used for unreadable notes, refused folders, and remote-computer paths. */
export function NoteNotice({ title, body }: { readonly title: string; readonly body: string }) {
	return (
		<div className={styles.center}>
			<EmptyState.Root data-tenant-empty="">
				<EmptyState.Body>
					<EmptyState.Title level={2}>{title}</EmptyState.Title>
					<EmptyState.Description>{body}</EmptyState.Description>
				</EmptyState.Body>
			</EmptyState.Root>
		</div>
	);
}
