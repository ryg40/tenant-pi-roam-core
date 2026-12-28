// `TextEditor` (target §4, "A text per thing", "The page"): CodeMirror 6 over an open `CollabText`. The person's edits
// go to the session at once (they show at once); the session's changes (others' edits, a correction) are applied as
// change sets, never by setting the whole text; others' cursors and selections show in their colours with their names
// (an agent's by its session's name where the reader is present in it, else "Agent": target §8, "Hidden names").
// The editor view, commands and Markdown grammar load on demand in a lazy chunk (`text-editor-codemirror.ts`), while
// `@codemirror/state` stays in the eager base for `TextSession`/`TextClient`. `useCollabText` warms the chunk while
// opening a shared text session (including in Markdown reading mode before Edit). While the chunk loads on a cold open,
// the box shows the session's text as a selectable plain-text region with `aria-busy` and a loading mark (taking no
// focus or clicks for the editor), and shows a reload error line if loading fails.
//
// A `.ts` module (React's `createElement`): `/v1/web` loads in Node too, which takes no JSX.
//
// The document splits lines at `\n` only (`EditorState.lineSeparator`), as the session's text does, so a `\r` is a
// character on both sides and positions agree. A reader's editor is read-only: they select, and their cursor shows.

import { useMessages } from "@earendil-works/chord/react";
import { type CSSProperties, createElement, Fragment, Suspense, useLayoutEffect, useRef, useState } from "react";
import { ErrorLine } from "../../../things/contract.web.ts";
import { useTargetNames } from "../../../things/lists-page.ts";
import { messages } from "../../../things/messages.ts";
import type { ShownCursor } from "../../../things/text-session.ts";
import { useErrorText } from "../../../things/texts.ts";
import { reportError, type SessionId } from "../index.ts";
import type { CollabText } from "./collab-text.ts";
import type { MountedTextEditor, mountTextEditor } from "./text-editor-codemirror.ts";

/** What `TextEditor` takes: an open text (`useCollabText`'s), its language, and the label a screen reader names it by. */
export type TextEditorProps = {
	readonly text: Extract<CollabText, { readonly kind: "open" }>;
	/** How the text is highlighted: Markdown, or plain text. */
	readonly language: "markdown" | "plain";
	readonly label: string;
	readonly className?: string;
};

/** The lazy editor view, commands and Markdown grammar chunk's surface. */
type TextEditorModule = { readonly mountTextEditor: typeof mountTextEditor };

let loadedEditor: TextEditorModule | undefined;
let loadingEditor: Promise<TextEditorModule> | undefined;

/**
 * Loads the lazy editor view, commands and Markdown grammar chunk once and caches it; a failed load clears the pending
 * promise so a later mount can try again (in a browser, a failed module chunk stays failed until page reload).
 */
export function loadTextEditor(): Promise<TextEditorModule> {
	if (loadedEditor !== undefined) return Promise.resolve(loadedEditor);
	loadingEditor ??= import("./text-editor-codemirror.ts").then(
		(loaded) => {
			loadedEditor = loaded;
			return loaded;
		},
		(error: unknown) => {
			loadingEditor = undefined;
			throw error;
		},
	);
	return loadingEditor;
}

const NO_SESSIONS: readonly SessionId[] = [];

// Loading preview styles match CodeMirror's `.cm-content` + `.cm-line` typography and padding (4px 2px 4px 6px) so
// nothing jumps when the editor mounts. Applied via CSSOM (allowed by `style-src 'self'`).
const LOADING_HOST: CSSProperties = { display: "flex", flexDirection: "column" };
const LOADING_HOST_FILL: CSSProperties = { display: "flex", flexDirection: "column", height: "100%" };
const LOADING_BOX: CSSProperties = {
	position: "relative",
	display: "flex",
	flexDirection: "column",
	flex: 1,
	minHeight: 0,
};
const PREVIEW_TEXT: CSSProperties = {
	flex: 1,
	minHeight: "calc(1lh + 8px)",
	overflow: "auto",
	boxSizing: "border-box",
	margin: 0,
	padding: "4px 2px 4px 6px",
	color: "var(--semantic-color-text-primary)",
	fontFamily: "var(--semantic-typography-code-primary-font-family)",
	fontSize: "var(--semantic-typography-code-primary-font-size)",
	lineHeight: "var(--semantic-typography-code-primary-line-height)",
	whiteSpace: "break-spaces",
	overflowWrap: "anywhere",
	wordBreak: "break-word",
	userSelect: "text",
	WebkitUserSelect: "text",
};
const LOADING_MARK: CSSProperties = {
	position: "absolute",
	insetBlockStart: "4px",
	insetInlineEnd: "8px",
	pointerEvents: "none",
	userSelect: "none",
	WebkitUserSelect: "none",
	color: "var(--semantic-color-text-secondary)",
	fontFamily: "var(--semantic-font-family-ui)",
	fontSize: "var(--semantic-typography-ui-label-font-size)",
	lineHeight: "var(--semantic-typography-ui-label-line-height)",
	backgroundColor: "var(--semantic-color-background-canvas)",
	padding: "0 4px",
	borderRadius: "var(--semantic-dimension-radius-small)",
};

/** CodeMirror over an open shared text (see the file's head). */
export function TextEditor({ text, language, label, className }: TextEditorProps) {
	const { session, writable } = text;
	const { t } = useMessages(messages);
	const parent = useRef<HTMLDivElement>(null);
	const views = useRef<MountedTextEditor>(undefined);
	// The last edit refused for good (past the text's bound, Write gone, an edit nobody could confirm): its words shown
	// under the editor until the person types again. A ref beside it, so typing clears it without a render a keystroke.
	const [refusal, setRefusal] = useState<{ readonly error: unknown }>();
	const refused = useRef(false);
	// A failure loading the lazy editor chunk (offline before first use, 503): shown under the editor box with a reload hint.
	const [loadFailed, setLoadFailed] = useState(false);
	// Bumped when the chunk finishes loading or the session changes while loading (unused when already cached).
	const [, setTick] = useState(0);
	// The sessions whose agents' carets show, named together (one names hold, never one per caret): by name where this
	// reader is present in the session, else by the word for an agent (target §8, "Hidden names").
	const [sessions, setSessions] = useState<readonly SessionId[]>(NO_SESSIONS);
	const agents = useTargetNames({ workspaces: sessions }).workspaces;
	const agentWord = t("textAgent");
	// A caret's name, as the latest render has it: carets drawn from now on take it.
	const nameOf = useRef<(cursor: ShownCursor) => string>(() => "");
	useLayoutEffect(() => {
		nameOf.current = (cursor) => {
			if (cursor.kind === "person") return cursor.name;
			const named = agents.get(cursor.session);
			return named?.present === true ? named.name : agentWord;
		};
		// Drawn again: a session's name came, changed or went.
		views.current?.drawCursors();
	}, [agents, agentWord]);
	// Whether the person may type, as the latest render has it: a new editor starts with it.
	const writing = useRef(writable);
	// Before the effect making the editor: a grant change reconfigures the editor there is (keeping its history and
	// selection), and an editor made in the same commit reads the new value.
	useLayoutEffect(() => {
		writing.current = writable;
		views.current?.setWritable(writable);
	}, [writable]);
	const labelNow = useRef(label);
	useLayoutEffect(() => {
		labelNow.current = label;
		views.current?.setLabel(label);
	}, [label]);
	useLayoutEffect(() => {
		const element = parent.current;
		if (element === null) return;
		setLoadFailed(false);
		let active = true;
		let mounted: MountedTextEditor | undefined;
		let stopFollow: (() => void) | undefined;
		const mount = (editor: TextEditorModule): void => {
			mounted = editor.mountTextEditor({
				element,
				session,
				language,
				writable: writing.current,
				label: labelNow.current,
				nameOf: (cursor) => nameOf.current(cursor),
				onClearRefusal: () => {
					if (!refused.current) return;
					refused.current = false;
					setRefusal(undefined);
				},
				onRefused: (error) => {
					refused.current = true;
					setRefusal({ error });
				},
				onCursors: (cursors) => setSessions((now) => sessionsOf(cursors, now)),
			});
			views.current = mounted;
		};
		if (loadedEditor !== undefined) {
			const hadPreview = element.hasAttribute("aria-busy");
			mount(loadedEditor);
			if (hadPreview) setTick((n) => n + 1);
		} else {
			stopFollow = session.follow(() => setTick((n) => n + 1));
			void loadTextEditor().then(
				(editor) => {
					if (!active || parent.current !== element) return;
					stopFollow?.();
					stopFollow = undefined;
					mount(editor);
					setTick((n) => n + 1);
				},
				(error: unknown) => {
					if (!active) return;
					stopFollow?.();
					stopFollow = undefined;
					reportError("pi-roam: loading the text editor", error);
					setLoadFailed(true);
				},
			);
		}
		return () => {
			active = false;
			stopFollow?.();
			views.current = undefined;
			mounted?.destroy();
		};
	}, [session, language]);
	const loading = loadedEditor === undefined && !loadFailed;
	return createElement(
		Fragment,
		null,
		createElement(
			"div",
			{
				"aria-busy": loading || undefined,
				className,
				"data-text-editor": "",
				ref: parent,
				style: loading ? (className === undefined ? LOADING_HOST_FILL : LOADING_HOST) : undefined,
			},
			loading
				? createElement(
						"div",
						{ style: LOADING_BOX },
						createElement(
							"div",
							{
								role: "region",
								"aria-label": label,
								style: PREVIEW_TEXT,
							},
							session.text.toString(),
						),
						createElement("span", { role: "status", style: LOADING_MARK }, t("textEditorLoading")),
					)
				: null,
		),
		// Its words in a boundary of their own: reading them may suspend (a catalog loading), which above the editor
		// would hide it and end its layout effects (a new editor, its undo history lost).
		createElement(
			Suspense,
			{ fallback: null },
			loadFailed
				? createElement(ErrorLine, { text: t("textEditorLoadFailed") })
				: refusal === undefined
					? null
					: createElement(RefusalLine, refusal),
		),
	);
}

/** A refused edit's words for people, under the editor. */
function RefusalLine({ error }: { readonly error: unknown }) {
	const errorText = useErrorText();
	return createElement(ErrorLine, { text: errorText(error) });
}

/**
 * The agents' sessions among `cursors`, once each in order: `now` while they are the same (no render, no new names
 * hold).
 */
function sessionsOf(cursors: readonly ShownCursor[], now: readonly SessionId[]): readonly SessionId[] {
	const sessions = [...new Set(cursors.flatMap((cursor) => (cursor.kind === "agent" ? [cursor.session] : [])))].sort();
	return sessions.length === now.length && sessions.every((session, i) => session === now[i]) ? now : sessions;
}
