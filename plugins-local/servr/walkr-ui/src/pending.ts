// Per-(sessionId, actionId) pending request store for Walkr's iframe. Keeping one key per action lets two tabs
// submit different sessions without overwriting each other, lets `select()` load only the open session's pending
// action (so another session is never locked), and clears only the exact settled action.

import type { PersonStore } from "./store.ts";
import type { WalkrActionOp, WalkrActionRequest } from "./types.ts";

export type PendingItem = {
	readonly mode?: string;
	readonly op?: string;
	readonly sessionId: string;
	readonly body?: { readonly actionId?: string; readonly [key: string]: unknown };
	readonly savedAt?: number;
};

export type PendingStore = {
	readonly read: (sessionId: string | null) => PendingItem | null;
	/** Persists `item`; returns `false` when browser storage refused it (kept in memory for this tab). */
	readonly save: (item: PendingItem) => boolean;
	readonly remove: (item: PendingItem) => void;
};

const PENDING_PREFIX = "walkr-compare:pending:";

const sessionPrefix = (sessionId: string) => `${PENDING_PREFIX}${encodeURIComponent(sessionId)}:`;

const itemKey = (sessionId: string, actionId: string) => `${sessionPrefix(sessionId)}${encodeURIComponent(actionId)}`;

function isActionOp(value: string | undefined): value is WalkrActionOp {
	return value === "submit" || value === "respond" || value === "expand" || value === "splice";
}

function targetsOf(op: WalkrActionOp, body: Readonly<Record<string, unknown>>): readonly string[] {
	switch (op) {
		case "submit":
			return [];
		case "respond": {
			const ids = new Set<string>();
			if (Array.isArray(body.responses)) {
				for (const entry of body.responses) {
					if (
						entry &&
						typeof entry === "object" &&
						typeof (entry as Record<string, unknown>).itemId === "string"
					) {
						ids.add((entry as Record<string, unknown>).itemId as string);
					}
				}
			}
			return [...ids].sort();
		}
		case "expand":
			return typeof body.itemId === "string" ? [body.itemId] : [];
		case "splice": {
			const kind = typeof body.kind === "string" ? body.kind : "";
			const proof =
				body.proof && typeof body.proof === "object" ? (body.proof as Record<string, unknown>) : undefined;
			const itemId = typeof proof?.itemId === "string" ? proof.itemId : "";
			return kind === "" && itemId === "" ? [] : [`${kind}:${itemId}`];
		}
	}
}

/** Converts a `PendingItem` into a plain `WalkrActionRequest` for the host result toast, or `null` if invalid. */
export function actionRequestOf(item: PendingItem | null): WalkrActionRequest | null {
	if (item === null || !item.sessionId || !isActionOp(item.op)) return null;
	const actionId = item.body?.actionId;
	if (typeof actionId !== "string" || actionId === "") return null;
	const body = item.body!;
	return {
		mode: item.mode === "feedback" ? "feedback" : "compare",
		op: item.op,
		sessionId: item.sessionId,
		actionId,
		bodyJson: JSON.stringify(body),
		targets: targetsOf(item.op, body),
	};
}

/** Rebuilds the exact `PendingItem` for `flow.send` from a saved `WalkrActionRequest`. */
export function pendingItemFromAction(request: WalkrActionRequest): PendingItem {
	const body = JSON.parse(request.bodyJson) as Record<string, unknown>;
	return {
		mode: request.mode,
		op: request.op,
		sessionId: request.sessionId,
		body,
	};
}

function parsePending(raw: string | null): PendingItem | null {
	if (raw === null) return null;
	try {
		const value: unknown = JSON.parse(raw);
		if (typeof value !== "object" || value === null) return null;
		const rec = value as Record<string, unknown>;
		if (typeof rec.sessionId !== "string") return null;
		const body = rec.body;
		if (typeof body !== "object" || body === null) return null;
		if (typeof (body as Record<string, unknown>).actionId !== "string") return null;
		return value as PendingItem;
	} catch {
		return null;
	}
}

/** Creates the per-(sessionId, actionId) pending request store backed by `store.local` (and its in-memory fallback). */
export function createPendingStore(store: PersonStore): PendingStore {
	const read = (sessionId: string | null): PendingItem | null => {
		if (!sessionId) return null;
		const found: PendingItem[] = [];
		for (const key of store.listLocalKeys(sessionPrefix(sessionId))) {
			const item = parsePending(store.local.getItem(key));
			// Drop unreadable entries and legacy `rate` requests that have no route now.
			if (item === null || item.op === "rate") {
				store.local.removeItem(key);
				continue;
			}
			found.push(item);
		}
		if (found.length === 0) return null;
		found.sort((a, b) => {
			const timeDiff = (a.savedAt ?? 0) - (b.savedAt ?? 0);
			if (timeDiff !== 0) return timeDiff;
			const idA = a.body?.actionId ?? "";
			const idB = b.body?.actionId ?? "";
			return idA < idB ? -1 : idA > idB ? 1 : 0;
		});
		return found[0]!;
	};

	const save = (item: PendingItem): boolean => {
		const actionId = item.body?.actionId;
		if (!item.sessionId || typeof actionId !== "string") return true;
		const stored: PendingItem = item.savedAt !== undefined ? item : { ...item, savedAt: Date.now() };
		try {
			store.local.setItem(itemKey(item.sessionId, actionId), JSON.stringify(stored));
			return true;
		} catch {
			return false;
		}
	};

	const remove = (item: PendingItem): void => {
		const actionId = item.body?.actionId;
		if (!item.sessionId || typeof actionId !== "string") return;
		store.local.removeItem(itemKey(item.sessionId, actionId));
	};

	return { read, save, remove };
}
