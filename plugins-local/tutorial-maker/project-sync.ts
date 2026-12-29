// One project between its editor and the disk: when a change is saved, and what happens when the file on the disk is not
// the one that the page started from. Nothing here knows the page or the server, so a test can play each order of events.
//
// The rule: a text that the person made leaves this place in two ways only. It is on the disk, or the person chose the
// other one.

import type { Saved } from "./own.ts";

/** The wait after the last change before it is saved. */
export const SAVE_AFTER_MS = 800;

/** The wait before the next save when the server refused one for a version that the page has not heard of. */
const AGAIN_AFTER_MS = 3_000;

/** A version of `project.json`. `stamp` is `null` when no text was read; `text` is missing when it is no project. */
export type Version = {
	readonly turn: number;
	readonly stamp: string | null;
	readonly text?: string;
	readonly fault?: string;
	/** A file is there, and it cannot be read. Nothing is written over it. */
	readonly unreadable?: true;
};

/** A text that is not on the disk yet, with the stamp of the version that it was made from. */
export type Draft = { readonly base: string | null; readonly text: string };

/** What the page says about the project. */
export type SyncState =
	/** Everything is on the disk. */
	| { readonly kind: "saved" }
	/** A change is on its way to the disk. */
	| { readonly kind: "saving" }
	/** The last save failed: it is tried again with the next change or connection. `lost`: no answer came. */
	| { readonly kind: "failed"; readonly why: "lost" | "too-large" | "no-folder" | "io"; readonly detail: string }
	/** The page has a change, and the disk has another version. The person chooses, but not over an unreadable file. */
	| { readonly kind: "conflict"; readonly fault: string | undefined; readonly unreadable: boolean }
	/** The page has no change, and what is on the disk is no project. The last good version shows. */
	| { readonly kind: "broken"; readonly fault: string | undefined };

/** What the sync needs from the page around it. */
export type SyncPorts = {
	/** Writes over the version `expected`; `undefined`: no answer came, and nobody knows whether it was written. */
	readonly save: (expected: string | null, text: string) => Promise<Saved | undefined>;
	/** Puts a version of the disk into the editor. */
	readonly show: (text: string) => void;
	/** Keeps the text that is not on the disk yet, so that a reload finds it; `undefined`: there is none any more. */
	readonly keep: (draft: Draft | undefined) => void;
	readonly state: (state: SyncState) => void;
};

/** The sync of one project. Each `text` is in the form in which the editor writes it. */
export class ProjectSync {
	readonly #ports: SyncPorts;
	/** The version that the text of the page started from. */
	#base: Version;
	/** The text of the page. */
	#mine: string;
	/** The newest version of the disk that the page heard of. */
	#seen: Version;
	/** The version that the person has to choose about. */
	#other: Version | undefined;
	#failed: Extract<SyncState, { readonly kind: "failed" }> | undefined;
	#saving = false;
	/** A save was refused because of a version that the page has not heard of yet. */
	#awaited = false;
	/** The text of a save that runs or got no answer: the disk may have it. */
	#sent: string | undefined;
	#timer: ReturnType<typeof setTimeout> | undefined;

	/** Starts with the version `disk`, and with the `draft` of an earlier page when there is one. */
	constructor(ports: SyncPorts, disk: Version, draft: Draft | undefined) {
		this.#ports = ports;
		this.#seen = disk;
		this.#mine = draft?.text ?? disk.text ?? "";
		const apart =
			draft !== undefined && draft.text !== disk.text && (draft.base !== disk.stamp || disk.unreadable === true);
		// The draft keeps the stamp that it was made from: the next reload has to ask again.
		this.#base = apart ? { turn: disk.turn, stamp: draft.base } : disk;
		if (apart) this.#other = disk;
		this.#settle();
	}

	/** Whether the page has a text that is not on the disk, or cannot know it yet. */
	get dirty(): boolean {
		return this.#sent !== undefined || this.#mine !== this.#base.text;
	}

	/** Whether a save waits for its answer. */
	get saving(): boolean {
		return this.#saving;
	}

	/** The person changed the project to `text`. */
	edited(text: string): void {
		if (text === this.#mine) return;
		this.#mine = text;
		this.#failed = undefined;
		// Undone to what the page started from, or changed while the disk has no project: the versions meet again.
		if (this.#seen !== this.#base && !this.#saving) this.#meet();
		else this.#settle();
	}

	/** The disk has the version `now`. Not while a save runs: its answer comes first. */
	disk(now: Version): void {
		// A late message about a version before our own last save.
		if (now.turn <= this.#seen.turn) return;
		this.#seen = now;
		this.#meet();
	}

	/** Saves now, without the wait: the page goes away, or the connection is back. */
	async flush(): Promise<void> {
		this.#failed = undefined;
		await this.#save();
	}

	/** The person keeps the text of the page, over the version on the disk. */
	async keepMine(): Promise<void> {
		if (this.#other === undefined || this.#other.unreadable) return;
		this.#base = this.#other;
		this.#other = undefined;
		await this.#save();
	}

	/** The person takes the version on the disk, and gives up the text of the page. */
	takeDisk(): void {
		if (this.#other?.text === undefined) return;
		this.#take(this.#other.text);
	}

	/** Compares the newest version of the disk with the text of the page. */
	#meet(): void {
		const now = this.#seen;
		this.#awaited = false;
		// Our save without an answer was written. What came after it is still to save.
		const written = now.text !== undefined && now.text === this.#sent;
		if (written) this.#sent = undefined;
		if (now.text !== undefined && (written || now.text === this.#mine || now.stamp === this.#base.stamp)) {
			// The disk has our text, or it still has what we started from. A save that failed before can work now.
			this.#base = now;
			this.#other = undefined;
			this.#failed = undefined;
		} else if (this.dirty) this.#other = now;
		else if (now.text !== undefined) {
			this.#take(now.text);
			return;
		}
		this.#settle();
	}

	#take(text: string): void {
		this.#base = this.#seen;
		this.#mine = text;
		this.#sent = undefined;
		this.#other = undefined;
		this.#ports.show(text);
		this.#settle();
	}

	async #save(): Promise<void> {
		clearTimeout(this.#timer);
		if (this.#saving || this.#other !== undefined || !this.dirty) return;
		const text = this.#mine;
		const lost = this.#sent;
		this.#sent = text;
		this.#saving = true;
		this.#settle();
		const saved = await this.#ports.save(this.#base.stamp, text);
		this.#saving = false;
		// The look of the server brings the other version within a second or two.
		this.#awaited = saved?.kind === "conflict";
		// A refused save wrote nothing. One before it, without an answer, can still be on the disk.
		if (saved !== undefined) this.#sent = saved.kind === "saved" ? undefined : lost;
		switch (saved?.kind) {
			case "saved":
				this.#base = { turn: saved.turn, stamp: saved.stamp, text };
				this.#seen = this.#base;
				break;
			case "refused":
				this.#failed = { kind: "failed", why: saved.why, detail: saved.detail };
				break;
			case undefined:
				this.#failed = { kind: "failed", why: "lost", detail: "" };
		}
		this.#settle();
	}

	/** Keeps the draft, plans the next save and tells the state. */
	#settle(): void {
		this.#ports.keep(this.dirty ? { base: this.#base.stamp, text: this.#mine } : undefined);
		clearTimeout(this.#timer);
		if (this.dirty && !this.#saving && this.#other === undefined && this.#failed === undefined)
			this.#timer = setTimeout(() => void this.#save(), this.#awaited ? AGAIN_AFTER_MS : SAVE_AFTER_MS);
		this.#ports.state(this.#state());
	}

	#state(): SyncState {
		if (this.#other !== undefined) {
			const { fault, unreadable = false } = this.#other;
			return { kind: "conflict", fault, unreadable };
		}
		if (this.#failed !== undefined && this.dirty) return this.#failed;
		if (this.dirty) return { kind: "saving" };
		return this.#seen.text === undefined ? { kind: "broken", fault: this.#seen.fault } : { kind: "saved" };
	}

	/** Ends the wait for the next save. The draft stays kept. */
	end(): void {
		clearTimeout(this.#timer);
	}
}
