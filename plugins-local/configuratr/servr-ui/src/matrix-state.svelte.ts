// Fine-grained per-cell and per-row reactive state for Matrix.svelte. Changing one cell's draft, popover, save status,
// or row selection touches only that cell's or row's signals instead of invalidating every cell in a long matrix.

import { type CellRecord, type CellRecords, cellBusy, type Draft, isChanged } from "servr:configuratr/drafts.ts";

/** Per-cell reactive box read by `Matrix.svelte` for one cell and its parent row's state column. */
export class CellSignal {
	open = $state(false);
	saved = $state(false);
	ownDraft = $state.raw<Draft | null>(null);
	hasDraft = $state(false);
	unknown = $state(false);
	failure = $state<string | undefined>(undefined);
	partialFailure = $state(false);
	childFailure = $state(false);
	busy = $state(false);
}

/** Per-row reactive box for row selection highlight. */
export class RowSignal {
	selected = $state(false);
}

/** Maps a `levels` entry id (`setting:pi:modelThinkingLevels#<model>`) to its parent cell id; other ids stay as-is. */
function parentIdOf(id: string): string {
	if (!id.startsWith("setting:")) return id;
	const hash = id.indexOf("#");
	return hash >= 0 ? id.slice(0, hash) : id;
}

/** Owned by one mounted `Configuratr.svelte`; forwards changes from `records`/`openId`/`saved`/`selected` to O(1) signals. */
export class MatrixState {
	readonly #cells = new Map<string, CellSignal>();
	readonly #rows = new Map<string, RowSignal>();
	#openId: string | null = null;
	#savedAt: string | null = null;
	#selectedId: string | null = null;
	#prevRecords: CellRecords = {};

	cell(id: string): CellSignal {
		let signal = this.#cells.get(id);
		if (signal === undefined) {
			signal = new CellSignal();
			this.#cells.set(id, signal);
		}
		return signal;
	}

	row(id: string): RowSignal {
		let signal = this.#rows.get(id);
		if (signal === undefined) {
			signal = new RowSignal();
			this.#rows.set(id, signal);
		}
		return signal;
	}

	syncOpen(id: string | null): void {
		if (id === this.#openId) return;
		if (this.#openId !== null) {
			const prev = this.#cells.get(this.#openId);
			if (prev !== undefined) prev.open = false;
		}
		this.#openId = id;
		if (id !== null) this.cell(id).open = true;
	}

	syncSaved(id: string | null): void {
		const at = id === null ? null : parentIdOf(id);
		if (at === this.#savedAt) return;
		if (this.#savedAt !== null) {
			const prev = this.#cells.get(this.#savedAt);
			if (prev !== undefined) prev.saved = false;
		}
		this.#savedAt = at;
		if (at !== null) this.cell(at).saved = true;
	}

	syncSelected(id: string | null): void {
		if (id === this.#selectedId) return;
		if (this.#selectedId !== null) {
			const prev = this.#rows.get(this.#selectedId);
			if (prev !== undefined) prev.selected = false;
		}
		this.#selectedId = id;
		if (id !== null) this.row(id).selected = true;
	}

	syncRecords(next: CellRecords): void {
		const prev = this.#prevRecords;
		if (next === prev) return;
		const dirtyAt = new Set<string>();
		for (const id of Object.keys(prev)) {
			if (prev[id] !== next[id]) dirtyAt.add(prev[id]!.at);
		}
		for (const id of Object.keys(next)) {
			if (prev[id] !== next[id]) dirtyAt.add(next[id]!.at);
		}
		this.#prevRecords = next;
		if (dirtyAt.size === 0) return;

		const byAt = new Map<string, CellRecord[]>();
		for (const record of Object.values(next)) {
			if (!dirtyAt.has(record.at)) continue;
			const list = byAt.get(record.at);
			if (list === undefined) byAt.set(record.at, [record]);
			else list.push(record);
		}

		for (const at of dirtyAt) {
			const group = byAt.get(at) ?? [];
			const own = next[at];
			const ownDraft = own?.draft ?? null;
			const hasDraft = group.some(({ draft }) => isChanged(draft));
			const unknown = group.some(({ failure }) => failure?.kind === "unknown");
			const failure = group.find(({ failure: f }) => f && f.kind !== "unknown")?.failure?.note;
			const partialFailure = own?.failure?.kind === "partial";
			const childFailure = group.some(({ id, failure: f }) => id !== at && Boolean(f));
			const busy = cellBusy(own);
			const box = this.cell(at);
			if (box.ownDraft !== ownDraft) box.ownDraft = ownDraft;
			if (box.hasDraft !== hasDraft) box.hasDraft = hasDraft;
			if (box.unknown !== unknown) box.unknown = unknown;
			if (box.failure !== failure) box.failure = failure;
			if (box.partialFailure !== partialFailure) box.partialFailure = partialFailure;
			if (box.childFailure !== childFailure) box.childFailure = childFailure;
			if (box.busy !== busy) box.busy = busy;
		}
	}
}
