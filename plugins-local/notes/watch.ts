// Watches `<project>/.local/NOTES.md` for outside changes while held, running reads inside the project's save queue so
// a slower read never publishes an older state after a newer save, with a lightweight nanosecond metadata poll at rest.

import { type FSWatcher, watch } from "node:fs";
import { lstat } from "node:fs/promises";
import { join } from "node:path";
import { LOCAL_DIR, metaKeyOf, NOTE_FILE, readNote } from "./note-file.ts";
import type { NoteSnapshot } from "./own.ts";

const COALESCE_MS = 40;
const POLL_MS = 2_000;

/** A running watcher, with `record` to publish an already-known save or conflict immediately. */
export type NoteWatch = {
	readonly record: (snapshot: NoteSnapshot) => Promise<void>;
	readonly done: Promise<void>;
};

/** Watches `project` until `signal` aborts, running disk reads through `inQueue`. Never creates files. */
export function startWatch(
	project: string,
	publish: (snapshot: NoteSnapshot) => void,
	signal: AbortSignal | undefined,
	inQueue: <T>(act: () => Promise<T>) => Promise<T>,
): NoteWatch {
	const localDir = join(project, LOCAL_DIR);
	let stopped = false;
	let projectWatcher: FSWatcher | undefined;
	let localWatcher: FSWatcher | undefined;
	let localInode = "";
	let lastMeta = "";
	let lastPublished: NoteSnapshot = { kind: "loading" };
	let coalesce: ReturnType<typeof setTimeout> | undefined;
	let reading = false;
	let readAgain = false;

	const emit = (next: NoteSnapshot) => {
		if (stopped || sameSnapshot(lastPublished, next)) return;
		lastPublished = next;
		publish(next);
	};

	const dropLocal = () => {
		localWatcher?.close();
		localWatcher = undefined;
		localInode = "";
	};

	const syncLocalWatcher = async () => {
		if (stopped) return;
		const info = await lstat(localDir).catch(() => undefined);
		const key = info !== undefined && !info.isSymbolicLink() && info.isDirectory() ? `${info.dev}:${info.ino}` : "";
		if (key === localInode) return;
		dropLocal();
		if (key === "") return;
		localInode = key;
		try {
			localWatcher = watch(localDir, { persistent: false }, (_ev, name) => {
				if (name === null || name === NOTE_FILE || String(name).startsWith(NOTE_FILE)) schedule();
			});
			localWatcher.on("error", () => {
				dropLocal();
				schedule();
			});
		} catch {
			localInode = "";
		}
	};

	const refresh = async () => {
		if (stopped) return;
		if (reading) {
			readAgain = true;
			return;
		}
		reading = true;
		try {
			do {
				readAgain = false;
				await inQueue(async () => {
					if (stopped) return;
					await syncLocalWatcher();
					const meta = await metaKeyOf(project);
					if (meta === lastMeta && lastPublished.kind !== "loading") return;
					const snapshot = await readNote(project);
					lastMeta = meta;
					emit(snapshot);
				});
			} while (readAgain && !stopped);
		} finally {
			reading = false;
		}
	};

	const schedule = () => {
		if (stopped) return;
		clearTimeout(coalesce);
		coalesce = setTimeout(() => {
			coalesce = undefined;
			void refresh();
		}, COALESCE_MS);
	};

	try {
		projectWatcher = watch(project, { persistent: false }, (_ev, name) => {
			if (name === null || String(name) === LOCAL_DIR) schedule();
		});
		projectWatcher.on("error", () => {
			projectWatcher?.close();
			projectWatcher = undefined;
		});
	} catch {}

	const pollTimer = setInterval(() => {
		if (!stopped && !reading) void metaKeyOf(project).then((meta) => meta !== lastMeta && void refresh());
	}, POLL_MS);
	pollTimer.unref();

	const { promise: done, resolve } = Promise.withResolvers<void>();
	const stop = () => {
		if (stopped) return;
		stopped = true;
		clearTimeout(coalesce);
		clearInterval(pollTimer);
		projectWatcher?.close();
		dropLocal();
		resolve();
	};
	if (signal?.aborted) stop();
	else signal?.addEventListener("abort", stop, { once: true });

	void refresh();
	return {
		record: async (snapshot) => {
			if (stopped) return;
			emit(snapshot);
			await syncLocalWatcher();
		},
		done,
	};
}

function sameSnapshot(a: NoteSnapshot, b: NoteSnapshot): boolean {
	if (a.kind !== b.kind) return false;
	if (a.kind === "loading") return true;
	if (a.kind === "ok") return b.kind === "ok" && a.exists === b.exists && a.stamp === b.stamp;
	return b.kind === "refused" && a.reason === b.reason && a.detail === b.detail;
}
