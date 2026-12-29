// Texts that are not on the disk yet, in the storage of the browser: a reload, a closed tab or a lost connection finds
// them there. Each open page writes under a name of its own, so two tabs with one project do not write over each other.

import { makerPlugin } from "./plugin.ts";
import type { Draft } from "./project-sync.ts";

/** The drafts of one project that this page writes and reads. */
export class Drafts {
	readonly #prefix: string;
	readonly #own = crypto.randomUUID();
	/** The names of the drafts of earlier pages that this page took over. */
	#taken: string[] = [];

	constructor(person: string, project: string) {
		this.#prefix = `${makerPlugin.name}/draft/${encodeURIComponent(person)}/${encodeURIComponent(project)}/`;
	}

	/** The newest draft of an earlier page. It stays in the storage until `keep` says that nothing waits any more. */
	take(): Draft | undefined {
		const found = this.#names()
			.flatMap((name) => {
				const draft = read(localStorage.getItem(name));
				return draft === undefined ? [] : [{ name, draft }];
			})
			.sort((a, b) => b.draft.at - a.draft.at)[0];
		if (found !== undefined) this.#taken = [found.name];
		return found?.draft;
	}

	/** Forgets each draft of the project: they are of an older one with this name. */
	forget(): void {
		for (const name of this.#names()) localStorage.removeItem(name);
	}

	#names(): string[] {
		return Object.keys(localStorage).filter((name) => name.startsWith(this.#prefix));
	}

	/** Keeps `draft`, or forgets it when there is none any more. Whether the browser kept it. */
	keep(draft: Draft | undefined): boolean {
		try {
			if (draft === undefined) localStorage.removeItem(this.#prefix + this.#own);
			else localStorage.setItem(this.#prefix + this.#own, JSON.stringify({ ...draft, at: Date.now() }));
		} catch {
			// The storage is full or not allowed.
			return false;
		}
		for (const name of this.#taken) localStorage.removeItem(name);
		this.#taken = [];
		return true;
	}
}

/** Trust boundary: another version of this plugin, or another program of this origin, can have written `text`. */
function read(text: string | null): (Draft & { readonly at: number }) | undefined {
	try {
		const { base, text: draft, at } = JSON.parse(text ?? "") as Record<string, unknown>;
		if ((base !== null && typeof base !== "string") || typeof draft !== "string") return undefined;
		return { base, text: draft, at: Number(at) || 0 };
	} catch {
		return undefined;
	}
}
