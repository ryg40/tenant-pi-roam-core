// The page's texts in plain English.

import type { MessagesOf, Translator } from "@earendil-works/pi-roam/v1";
import type { RefusalReason } from "./own.ts";
import { notesPlugin } from "./plugin.ts";

const GITIGNORE_PROBLEMS: Record<string, string> = {
	"file-symlink": ".local/.gitignore is a symbolic link.",
	"file-not-regular": ".local/.gitignore isn't a plain file.",
	"file-hardlinks": ".local/.gitignore has more than one hard link.",
	"too-large": ".local/.gitignore is too large.",
	"not-utf8": ".local/.gitignore isn't valid UTF-8 text.",
};

/** Formats a byte count from a `too-large` refusal detail for display. */
function formatSize(detail: string): string {
	const bytes = Number(detail);
	if (!Number.isFinite(bytes) || bytes <= 0) return "";
	if (bytes >= 1_000_000) return `${(bytes / 1_000_000).toFixed(1)} MB`;
	return `${Math.round(bytes).toLocaleString("en-US")} bytes`;
}

/** Short plain-English explanation of each server refusal reason. */
function refusalText(reason: RefusalReason, detail: string): string {
	switch (reason) {
		case "not-found":
			return "This folder doesn't exist on this computer.";
		case "not-directory":
			return "This path isn't a folder.";
		case "project-symlink":
			return "This folder path contains a symbolic link.";
		case "local-symlink":
			return ".local is a symbolic link.";
		case "local-not-directory":
			return ".local isn't a folder.";
		case "file-symlink":
			return "NOTES.md is a symbolic link.";
		case "file-not-regular":
			return "NOTES.md isn't a plain file.";
		case "file-hardlinks":
			return "NOTES.md has more than one hard link.";
		case "too-large": {
			const size = formatSize(detail);
			return size === "" ? "Too large (limit is 500,000 bytes)." : `Too large (${size}; limit is 500,000 bytes).`;
		}
		case "not-utf8":
			return "NOTES.md isn't valid UTF-8 text.";
		case "read-only":
			return "NOTES.md is read only.";
		case "gitignore-missing":
			return `Add these lines at the end of .local/.gitignore, one on each line: ${detail}`;
		case "gitignore-refused":
			return (
				GITIGNORE_PROBLEMS[detail] ??
				(detail === ""
					? "Couldn't read or create .local/.gitignore."
					: `Couldn't read or create .local/.gitignore (${detail}).`)
			);
		case "io":
			return detail === "" ? "Couldn't read or write the file." : `Couldn't read or write the file (${detail}).`;
	}
}

/** The plugin's texts. */
export const messages = notesPlugin.messages({
	en: {
		title: "Notes",
		open: "Notes",
		openWaiting: (names: string) => `Notes — not saved: ${names}`,
		linkWaitingOne: (name: string) => `Unsaved: ${name}`,
		linkWaitingMany: (name: string, more: number) => `Unsaved: ${name} +${more}`,
		changeProject: "Change project",
		chooseProject: "Choose a project",
		currentProject: "Current",
		openSpaces: "Projects of open hc spaces",
		noSpaces: "No open hc spaces on this computer.",
		hcUnavailable: "hc isn't running on this computer.",
		spacesHint: "Choose a project on this computer to open its .local/NOTES.md. Notes works only with local folders.",
		remoteOnlyTitle: "Only folders on this computer",
		remoteOnlyBody: (machine: string, folder: string) =>
			folder === ""
				? `“${machine}” is another computer. Notes works only with folders on this computer.`
				: `${folder} is on “${machine}”. Notes works only with folders on this computer.`,
		folderLabel: "Folder on this computer",
		folderPlaceholder: "/path/to/project",
		openFolder: "Open",
		reading: "Loading…",
		noteOf: (name: string) => `Notes for ${name}`,
		placeholder: "Write notes…",
		showAs: "Show as",
		showAsNow: (shown: string) => `Show as: ${shown}`,
		source: "Source",
		rendered: "Rendered",
		emptyNote: "This note is empty.",
		statusEmpty: "Not created yet",
		statusSaved: "Saved",
		statusUnsaved: "Unsaved",
		statusSaving: "Saving…",
		statusOffline: "Not saved: no connection to Pi",
		statusConflict: "Not saved: changed outside",
		statusNotSaved: (why: string) => `Not saved: ${why}`,
		conflictLine: "The file changed outside while you had unsaved edits. Autosave is paused.",
		loadFile: "Load the file",
		keepMine: "Keep mine",
		unreadableTitle: "Can't open this note",
		refusal: (reason: RefusalReason, detail: string) => refusalText(reason, detail),
		resolveFailed: (why: string) => `Couldn't open this folder: ${why}`,
	},
});

/** Translator type for `messages`. */
export type Words = Translator<(typeof messages)["namespace"], MessagesOf<typeof messages>>;
