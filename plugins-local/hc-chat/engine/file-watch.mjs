// Watches one local file through its parent folder so atomic renames and recreations keep waking the reader.
// Never throws or leaves an unhandled error event: any watcher failure reports itself so the caller falls back to polling.

import { watch as watchFolder } from "node:fs";
import { basename, dirname } from "node:path";

/** Watches a single local file path through its parent folder. */
export class FileWatcher {
	#onChange;
	#onError;
	#path = null;
	#handle = null;
	#failed = false;

	constructor({ onChange, onError }) {
		this.#onChange = onChange;
		this.#onError = onError;
	}

	/** Whether a live OS watcher is active for the current path. */
	get active() {
		return this.#handle !== null;
	}

	/** Whether watching the current path failed and the caller should poll every second. */
	get failed() {
		return this.#failed;
	}

	/** Watches `path`, or stops watching when `path` is `null`. Returns `true` when a new watcher started. */
	watch(path, { retry = false } = {}) {
		if (path === this.#path && (this.#handle !== null || (this.#failed && !retry))) return false;
		this.close();
		this.#path = path;
		this.#failed = false;
		if (path === null) return false;
		const dir = dirname(path);
		const target = basename(path);
		try {
			const handle = watchFolder(dir, { persistent: false }, (_eventType, filename) => {
				if (this.#handle !== handle) return;
				const name = filename === null || filename === undefined ? null : `${filename}`;
				if (name === null || name === target) this.#onChange();
			});
			this.#handle = handle;
			handle.on("error", () => {
				if (this.#handle !== handle) return;
				this.#fail();
			});
			return true;
		} catch {
			this.#fail();
			return false;
		}
	}

	/** Closes any open watcher and clears failure state. */
	close() {
		const handle = this.#handle;
		this.#handle = null;
		this.#path = null;
		this.#failed = false;
		if (handle === null) return;
		try {
			handle.close();
		} catch {
			// Already closed.
		}
	}

	#fail() {
		const handle = this.#handle;
		this.#handle = null;
		this.#failed = true;
		if (handle !== null) {
			try {
				handle.close();
			} catch {
				// Already closed.
			}
		}
		this.#onError();
	}
}
