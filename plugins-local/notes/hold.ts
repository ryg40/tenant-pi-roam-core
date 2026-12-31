// Page-side holds, slots, connection state, and online-gated one-shot loads.

import { bool, type Context, nullable, str } from "@earendil-works/pi-roam/v1";
import {
	type Held,
	type Hold,
	PageConnection,
	useAction,
	useHeld,
	useMe,
	useRegistry,
	plugin as webPlugin,
} from "@earendil-works/pi-roam/v1/web";
import { useEffect, useEffectEvent, useState } from "react";
import { type DiskNote, Notes, ProjectNote } from "./own.ts";
import { notesPlugin } from "./plugin.ts";

const notesWeb = webPlugin(notesPlugin.name);

/** The last canonical project folder this owner opened, persisted per person and browser. */
export const LastProject = notesWeb.pageSlot<string | null>("last-project", {
	initial: null,
	stored: { version: 1, schema: nullable(str()) },
});

/** Whether a project's note shows rendered instead of as its source, per person and browser. */
export const Rendered = notesWeb.pageSlot<boolean>("rendered", {
	initial: false,
	stored: { version: 1, schema: bool() },
});

/** A save that can still have written `text` over the disk text `expected`: it has no answer yet, or a lost one. */
export type OpenSave = {
	readonly text: string;
	readonly expected: string | null;
	/** The page saw another text on disk since: when `text` is there now, somebody else can have written it. */
	readonly overtaken: boolean;
};

/** Unsaved edits kept in memory across plugin reloads or project switches while offline or in conflict. */
export type SavedDraft = {
	readonly draft: string;
	readonly base: DiskNote;
	readonly conflict: DiskNote | null;
	readonly unconfirmed: readonly OpenSave[];
};

/** In-memory slot per project folder holding unsaved edits so nothing typed is lost while the page stays open. */
export const DraftSlot = notesWeb.pageSlot<SavedDraft | null>("draft", { initial: null });

/** Project folders currently holding unsaved edits in `DraftSlot`, surviving plugin reloads. */
export const PendingProjects = notesWeb.pageSlot<readonly string[]>("pending-projects", { initial: [] });

export type HeldNotes = Held<typeof Notes, readonly []>;
export type HeldProjectNote = Held<typeof ProjectNote, readonly ["snapshot"]>;

const NO_READ = [] as const;
const SNAPSHOT_READ = ["snapshot"] as const;

/** Whether the signed-in reader is an owner. The server still enforces admission on every object. */
export function useOwner(): boolean {
	const me = useMe();
	return me?.kind === "person" && me.owner;
}

/** Whether the page currently has a live connection to Pi. */
export function useOnline(): boolean {
	return useRegistry(PageConnection) === "connected";
}

/** Holds `Notes` for an owner; stays `loading` for non-owners to avoid a refused request. */
export function useNotes(): Hold<typeof Notes, typeof NO_READ> {
	return useHeld(Notes, useOwner() ? {} : undefined, NO_READ);
}

/** Holds `ProjectNote` for `project` when the reader is an owner. */
export function useProjectNote(project: string | undefined): Hold<typeof ProjectNote, typeof SNAPSHOT_READ> {
	const owner = useOwner();
	return useHeld(ProjectNote, owner && project !== undefined ? { project } : undefined, SNAPSHOT_READ);
}

/** Runs a one-shot `Notes` call once online via `action.overlap`, retrying automatically after reconnect. */
export function useOnlineLoad<T>(
	held: HeldNotes,
	run: (ctx: Context) => Promise<T>,
): { readonly value: T | undefined; readonly error: string | undefined } {
	const action = useAction(held);
	const online = useOnline();
	const [value, setValue] = useState<T>();
	const ask = useEffectEvent(() => action.overlap(run));
	const loaded = value !== undefined;
	useEffect(() => {
		if (!online || loaded) return;
		let current = true;
		void ask().then((answer) => {
			if (current && answer.kind === "done") setValue(answer.value);
		});
		return () => {
			current = false;
		};
	}, [online, loaded]);
	return { value, error: action.error };
}
