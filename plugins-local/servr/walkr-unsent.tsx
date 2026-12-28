// The "Not in Walkr" strip shown above the Walkr frame: displays typed words that Walkr does not hold (from the
// current page's reconciliation or legacy `CompareDraft` / `FeedbackDraft` page slots), scoped strictly per person.
// Each entry owns its own browser storage key (`tenant.servr.unsent:<personId>:<uuid>`) so concurrent tabs never
// overwrite or resurrect discarded entries. Failed writes stay in memory and retry on the next strip change.

import { Notice } from "@earendil-works/elanor-react";
import { checkValue, type Schema } from "@earendil-works/pi-roam/v1";
import { slotOf, useMessages } from "@earendil-works/pi-roam/v1/web";
import { useRef, useState } from "react";
import { messages } from "./messages.ts";
import { CompareDraft, CompareWords, FeedbackDraft, FeedbackWords } from "./slots.ts";
import styles from "./walkr.module.css";
import { FEEDBACK_ROUND } from "./walkr-ui/src/reconcile.ts";
import type { UnsentEntry, UnsentPart } from "./walkr-ui/src/types.ts";

const UNSENT_KEY_PREFIX = "tenant.servr.unsent:";
const SLOT_COMPARE_PREFIX = (person: string) => `pi.page-slot:${person}:${CompareDraft.name}:`;
const SLOT_FEEDBACK_PREFIX = (person: string) => `pi.page-slot:${person}:${FeedbackDraft.name}:`;

export type StripEntry = UnsentEntry & {
	readonly id: string;
	readonly savedAt?: number;
	readonly legacy?: { readonly kind: "compare" | "feedback"; readonly sessionId: string };
};

/** Prefix of all individual strip entry keys for `personId`. */
export const unsentKeyPrefix = (personId: string): string => `${UNSENT_KEY_PREFIX}${encodeURIComponent(personId)}:`;

const samePart = (a: UnsentPart, b: UnsentPart): boolean => a.label === b.label && a.text === b.text;

const hasPart = (entries: readonly StripEntry[], sessionId: string, part: UnsentPart): boolean =>
	entries.some((item) => item.sessionId === sessionId && item.parts.some((held) => samePart(held, part)));

/** Scans `window.localStorage` keys with `prefix`; returns `[]` if storage cannot be read. */
function scanLocalStorage<T>(prefix: string, read: (key: string, raw: string) => T | null): T[] {
	let raw: Storage;
	try {
		raw = window.localStorage;
	} catch {
		return [];
	}
	const out: T[] = [];
	for (let i = 0; i < raw.length; i++) {
		let key: string | null;
		try {
			key = raw.key(i);
		} catch {
			return out;
		}
		if (key === null || !key.startsWith(prefix)) continue;
		try {
			const val = raw.getItem(key);
			const item = val === null ? null : read(key, val);
			if (item !== null) out.push(item);
		} catch {}
	}
	return out;
}

function parseStoredEntry(_key: string, raw: string): StripEntry | null {
	const rec = JSON.parse(raw) as Record<string, unknown> | null;
	if (!rec || typeof rec !== "object") return null;
	if (typeof rec.id !== "string" || typeof rec.sessionId !== "string" || typeof rec.title !== "string") return null;
	if (!Array.isArray(rec.parts)) return null;
	const parts = rec.parts.filter(
		(p): p is UnsentPart =>
			Boolean(p) &&
			typeof p === "object" &&
			typeof (p as Record<string, unknown>).label === "string" &&
			typeof (p as Record<string, unknown>).text === "string",
	);
	if (parts.length === 0) return null;
	return {
		id: rec.id,
		sessionId: rec.sessionId,
		title: rec.title,
		parts,
		...(typeof rec.savedAt === "number" ? { savedAt: rec.savedAt } : {}),
	};
}

function writeUnsentEntry(personId: string, entry: StripEntry): boolean {
	try {
		window.localStorage.setItem(`${unsentKeyPrefix(personId)}${entry.id}`, JSON.stringify(entry));
		return true;
	} catch {
		return false;
	}
}

/** Loads persisted unsent entries for `personId` from individual browser storage keys. */
export function loadUnsentEntries(personId: string): StripEntry[] {
	return scanLocalStorage(unsentKeyPrefix(personId), parseStoredEntry).sort(
		(a, b) => (a.savedAt ?? 0) - (b.savedAt ?? 0) || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0),
	);
}

/** Retries saving previously failed in-memory entries; returns only entries whose write still failed. */
export function flushUnsavedEntries(personId: string, unsaved: readonly StripEntry[]): StripEntry[] {
	return unsaved.filter((item) => !writeUnsentEntry(personId, item));
}

/**
 * Adds `entry` under its own UUID key for `personId` (skipping parts already shown for the session) and retries any
 * earlier failed in-memory writes. Only entries whose write failed remain in `unsaved`.
 */
export function addUnsentEntry(
	personId: string,
	entry: UnsentEntry,
	unsaved: readonly StripEntry[] = [],
): { readonly entries: StripEntry[]; readonly unsaved: StripEntry[]; readonly saved: boolean } {
	const stillUnsaved = flushUnsavedEntries(personId, unsaved);
	const persisted = loadUnsentEntries(personId);
	const existing = [...persisted, ...stillUnsaved];
	const freshParts: UnsentPart[] = [];
	for (const part of entry.parts) {
		if (!hasPart(existing, entry.sessionId, part) && !freshParts.some((seen) => samePart(seen, part))) {
			freshParts.push(part);
		}
	}
	if (freshParts.length > 0) {
		const created: StripEntry = {
			id: crypto.randomUUID(),
			sessionId: entry.sessionId,
			title: entry.title,
			parts: freshParts,
			savedAt: Date.now(),
		};
		if (writeUnsentEntry(personId, created)) persisted.push(created);
		else stillUnsaved.push(created);
	}
	const saved = stillUnsaved.length === 0 && entry.parts.every((part) => hasPart(persisted, entry.sessionId, part));
	return { entries: [...persisted, ...stillUnsaved], unsaved: stillUnsaved, saved };
}

/** Removes the entry's storage key (or legacy slot, or unsaved copy), then retries remaining `unsaved` entries. */
export function removeUnsentEntry(
	personId: string,
	target: StripEntry,
	unsaved: readonly StripEntry[] = [],
	host?: Parameters<typeof slotOf>[0],
): { readonly removed: boolean; readonly unsaved: StripEntry[] } {
	const stay = { removed: false, unsaved: [...unsaved] };
	if (target.legacy === undefined && unsaved.some((item) => item.id === target.id)) {
		return {
			removed: true,
			unsaved: flushUnsavedEntries(
				personId,
				unsaved.filter((i) => i.id !== target.id),
			),
		};
	}
	let key: string;
	if (target.legacy !== undefined) {
		if (host === undefined) return stay;
		const { kind, sessionId } = target.legacy;
		if (kind === "compare") slotOf(host, CompareDraft, sessionId).remove();
		else slotOf(host, FeedbackDraft, sessionId).remove();
		key = `${(kind === "compare" ? SLOT_COMPARE_PREFIX : SLOT_FEEDBACK_PREFIX)(personId)}${sessionId}`;
	} else {
		key = `${unsentKeyPrefix(personId)}${target.id}`;
		try {
			window.localStorage.removeItem(key);
		} catch {
			return stay;
		}
	}
	try {
		if (window.localStorage.getItem(key) !== null) return stay;
	} catch {
		return stay;
	}
	return { removed: true, unsaved: flushUnsavedEntries(personId, unsaved) };
}

function comparePartsOf(words: CompareWords): UnsentPart[] {
	const parts: UnsentPart[] = [];
	if (words.chosen) parts.push({ label: "Pick", text: words.pick === null ? "No option fits" : words.pick });
	if (words.next !== "" && words.next !== FEEDBACK_ROUND) parts.push({ label: "Next round", text: words.next });
	for (const c of words.comments)
		if (c.text.trim() !== "") parts.push({ label: `Comment on ${c.id}`, text: c.text.trim() });
	if (words.note.trim() !== "") parts.push({ label: "Note", text: words.note.trim() });
	return parts;
}

function feedbackPartsOf(words: FeedbackWords): UnsentPart[] {
	const parts: UnsentPart[] = [];
	for (const item of words.items) {
		if (item.pick !== null) parts.push({ label: `${item.id} · r${item.round} · Pick`, text: item.pick });
		if (item.comment.trim() !== "")
			parts.push({ label: `${item.id} · r${item.round} · Comment`, text: item.comment.trim() });
	}
	if (words.note.trim() !== "") parts.push({ label: "Note for all", text: words.note.trim() });
	return parts;
}

/** Scans legacy `CompareDraft` and `FeedbackDraft` records for `personId` without writing to them. */
export function loadLegacyEntries(personId: string): StripEntry[] {
	const readKind = <T,>(
		kind: "compare" | "feedback",
		prefix: string,
		schema: Schema<T>,
		partsOf: (v: T) => UnsentPart[],
	): StripEntry[] =>
		scanLocalStorage(prefix, (key, raw) => {
			const sessionId = key.slice(prefix.length);
			const parsed = JSON.parse(raw) as { readonly value?: unknown } | null;
			if (!parsed || typeof parsed !== "object" || checkValue(schema, parsed.value) !== undefined) return null;
			const parts = partsOf(parsed.value as T);
			return parts.length === 0
				? null
				: { id: `legacy-${kind}:${sessionId}`, sessionId, title: sessionId, parts, legacy: { kind, sessionId } };
		});
	return [
		...readKind("compare", SLOT_COMPARE_PREFIX(personId), CompareWords, comparePartsOf),
		...readKind("feedback", SLOT_FEEDBACK_PREFIX(personId), FeedbackWords, feedbackPartsOf),
	];
}

/** Renders the "Not in Walkr" warning strip above the frame when there are unheld or legacy words. */
export function WalkrUnsentStrip({
	entries,
	onDiscard,
}: {
	readonly entries: readonly StripEntry[];
	readonly onDiscard: (entry: StripEntry) => boolean;
}) {
	const { t } = useMessages(messages);
	const [copiedId, setCopiedId] = useState<string | null>(null);
	const copySeqRef = useRef(0);
	if (entries.length === 0) return null;
	const discard = (entry: StripEntry) => {
		if (onDiscard(entry) && copiedId === entry.id) setCopiedId(null);
	};
	const copy = async (entry: StripEntry) => {
		const seq = ++copySeqRef.current;
		try {
			await navigator.clipboard.writeText(entry.parts.map((part) => `${part.label}: ${part.text}`).join("\n"));
			if (copySeqRef.current === seq) setCopiedId(entry.id);
		} catch {}
	};
	return (
		<section className={styles.walkrUnsentStrip} data-walkr-unsent-strip="">
			{entries.map((entry) => (
				<Notice.Root defaultOpen key={entry.id} semantic="warning">
					<Notice.Icon />
					<Notice.Trigger>
						{t("notInWalkr")} · {entry.title}
					</Notice.Trigger>
					<Notice.Actions>
						<Notice.Action onClick={() => void copy(entry)}>
							{copiedId === entry.id ? t("copied") : t("copyWords")}
						</Notice.Action>
						<Notice.Action onClick={() => discard(entry)}>{t("discardWords")}</Notice.Action>
					</Notice.Actions>
					<Notice.Detail>
						<div className={styles.walkrUnsentParts}>
							{entry.parts.map((part, idx) => (
								<div className={styles.walkrUnsentPart} key={`${entry.id}-${idx}`}>
									<strong>{part.label}:</strong> <span>{part.text}</span>
								</div>
							))}
						</div>
					</Notice.Detail>
				</Notice.Root>
			))}
		</section>
	);
}
