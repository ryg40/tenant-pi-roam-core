// The one open database of the server. It follows its path: another path in the configuration, or another file under the
// same name, such as a backup that somebody put back, is opened anew.

import { CoreError } from "./core/errors.ts";
import { fileAt, type Store } from "./core/store.ts";
import { openDatabase } from "./database.ts";

/** The open database at the path that `pathNow` answers. */
export class OpenFile {
	readonly #pathNow: () => string;
	readonly #known: Set<string>;
	#open: { readonly store: Store; readonly inode: string } | undefined;
	#seen = -1;
	#ended = false;

	/** `known` are the paths that had a file since the server started. */
	constructor(pathNow: () => string, known: Set<string>) {
		this.#pathNow = pathNow;
		this.#known = known;
	}

	/** The database, opened when it is not. */
	store(): Store {
		if (this.#ended) throw new CoreError("unreadable");
		const path = this.#pathNow();
		const inode = inodeOf(path);
		if (this.#known.has(path) && inode === "") {
			// Somebody took the file away. An empty one in its place would look as if all records were lost for good.
			this.#close();
			throw new CoreError(
				"unreadable",
				`It is no longer there: ${path}. Put it back, or restart Pi to make a new one.`,
			);
		}
		if (this.#open !== undefined && (this.#open.store.path !== path || this.#open.inode !== inode)) this.#close();
		if (this.#open === undefined) {
			const store = openDatabase(path);
			this.#open = { store, inode: inodeOf(path) };
			this.#known.add(path);
		}
		return this.#open.store;
	}

	/** Which file is open, by its device and inode: the same one after a restart. `""` without one. */
	get identity(): string {
		return this.#open?.inode ?? "";
	}

	/** The database for a write of a person who saw the file `identity`; refuses when another one is there now. */
	storeOf(identity: string): Store {
		const store = this.store();
		if (this.identity !== identity) throw new CoreError("other-file");
		return store;
	}

	/** Whether another program changed the file since the last call, or another file is there now. */
	isStale(): boolean {
		const open = this.#open;
		if (open === undefined) return true;
		try {
			if (open.store.path !== this.#pathNow() || open.inode !== inodeOf(open.store.path)) return true;
			const seen = open.store.outside();
			if (seen === this.#seen) return false;
			this.#seen = seen;
			return true;
		} catch (error) {
			if (error instanceof CoreError) return true;
			throw error;
		}
	}

	/** Closes the file for good. */
	end(): void {
		this.#ended = true;
		this.#close();
	}

	#close(): void {
		this.#open?.store.close();
		this.#open = undefined;
		this.#seen = -1;
	}
}

/** Which file is at `path`; `""` without one. */
function inodeOf(path: string): string {
	const stat = fileAt(path);
	return stat === undefined ? "" : `${stat.dev}:${stat.ino}`;
}
