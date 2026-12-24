// What the owner wrote in one chat and what of it went out, kept on this device for each person and chat: the draft of the
// box, and each message apart from it, until it is settled. All tabs of the browser have the same one: every read and every
// write looks at what is stored at that moment, and a tab hears when another one changed it.
//
// Each message has a stored place of its own. So what came of one can change or remove only that one, whatever another tab
// wrote meanwhile.
//
// This is an exception to the rule that browser state is a page slot (`docs/page.md`), decided for core 0.2.3: all tabs must
// have the same text at each moment, and a page slot is a copy for each page. It also cannot list what is stored.

import {
	checkValue,
	EpochMs,
	type Host,
	int,
	nullable,
	obj,
	opt,
	type Principal,
	type Schema,
	type Static,
	str,
} from "@earendil-works/pi-roam/v1";
import { plugin, slotOf, useHost } from "@earendil-works/pi-roam/v1/web";
import { useMemo, useSyncExternalStore } from "react";
import { oldRecords, takeOldDraft } from "./old-draft.ts";
import { Outcome } from "./own.ts";
import { hcChatPlugin } from "./plugin.ts";

const Draft = obj({
	text: str(),
	/** The path of the picture that goes with the text. The Pi has its bytes already. */
	image: opt(str()),
	/**
	 * The `id` of an upload, from its start until its picture came or the message went. Only this one brings its picture
	 * here, and a page that opens later tells of it.
	 */
	adding: opt(str()),
});

export type Draft = Static<typeof Draft>;

const Sent = obj({
	/** Another one for each send. */
	id: str(),
	text: str(),
	image: opt(str()),
	/** Where it went: its session, the newest turn there, and the time. */
	session: str(),
	turn: int(),
	at: EpochMs,
	/** What came of it; `null`: it is on its way, or the page that waited for the answer is gone. */
	outcome: nullable(Outcome),
});

/** A message that left the box and is not settled: on its way, refused, or not known. One that went in has no record. */
export type Sent = Static<typeof Sent>;

export type Chat = {
	readonly draft: Draft;
	/** The oldest first. */
	readonly sends: readonly Sent[];
};

export type ChatStore = {
	readonly read: () => Chat;
	/**
	 * Makes `draft` the draft, by the owner's hand: the last key counts, also over a text that another tab stored since. It
	 * takes the place of the messages `from`, whose words it has now.
	 */
	readonly writeDraft: (draft: Draft, ...from: readonly Sent[]) => void;
	/**
	 * The same for a change that the page makes by itself. While the draft waits in this page alone, a text that another
	 * tab stored since stays: an empty `draft` drops only the waiting one, and another one waits on in its place.
	 */
	readonly setDraft: (draft: Draft, ...from: readonly Sent[]) => void;
	/**
	 * Adds the message `sent`, in place of what holds its words until then. Answers `false`, and changes nothing, when the
	 * browser has no room for it: what it was made from would come back as a text to send. A browser that stores nothing at
	 * all brings nothing back, so this page alone holds the message there.
	 */
	readonly send: (sent: Sent, from: { readonly isDraft: boolean; readonly sent: Sent | undefined }) => boolean;
	/** Takes over what came of `sent`. */
	readonly put: (sent: Sent) => void;
	readonly remove: (sent: Sent) => void;
	/** The stored texts as one, which is the same while nothing changed. */
	readonly texts: () => string;
	readonly subscribe: (changed: () => void) => () => void;
};

/** The first part of each key counts the shape of what is stored. */
const VERSION = 1;

/** The start of the key of each draft. */
const DRAFT = `${hcChatPlugin.id("draft")}:`;

/** The texts to store by key; `null` removes one. */
export type Values = { readonly [key: string]: string | null };

/** What changes together, by key: the browser stores all of it or nothing, so no words are there twice or not at all. */
type Step = {
	readonly [key: string]: {
		/** The text, or `null`: a removal. */
		readonly value: string | null;
		/** What was stored in its place when the owner wrote it: another text there is one of another tab. */
		readonly over: string | null;
	};
};

const web = plugin(hcChatPlugin.name);

/** What this page alone holds: the steps that the browser did not store, and a count that tells its views of a change. */
const PageSlot = web.pageSlot<{
	readonly changes: number;
	readonly waiting: readonly Step[];
}>("unstored", { initial: { changes: 0, waiting: [] } });

/**
 * Makes room in a full storage: the base removes page-slot records for a stored slot, those used longest ago first and
 * drafts last. It is empty again at once. The records of this store are no page slots, so none of them goes.
 */
const RoomSlot = web.pageSlot<string>("room", { initial: "", stored: { version: 1, schema: str() } });

/** The store of the chat of `address` for `person`. What version 0.2.2 left there is in it. */
export function chatStore<P extends Principal>(host: Host<P>, person: string, address: string): ChatStore {
	const page = slotOf(host, PageSlot);
	const place = `${VERSION}:${person}:${encodeURIComponent(address)}`;
	const draftKey = `${DRAFT}${place}`;
	const sentKey = `${hcChatPlugin.id("sent")}:${place}:`;
	const room = slotOf(host, RoomSlot);
	/** Removes page slots of others until the texts of `step` fit; answers whether they do. */
	const makesRoom = (step: Step): boolean => {
		const old = oldRecords(person);
		// The slot stores it as JSON, where a quote or a backslash takes two characters.
		room.set(textsOf(step).flat().join("").replace(/["\\]/g, "x"));
		room.remove();
		// Words that no chat took over yet are nobody's to remove.
		return old.every(([key, value]) => stores(key, value));
	};
	/** `values` as the owner writes them now: over all that is stored at this moment. */
	const byOwner = (values: Values): Step =>
		Object.fromEntries(Object.entries(values).map(([key, value]) => [key, { value, over: storedAt(key) }]));
	/** `values` as a change of the page, or a removal: over no more than the text that waits in the same place. */
	const byPage = (values: Values): Step => {
		const old: Step = Object.assign({}, ...waiting());
		const overOf = (key: string) => (old[key] ?? { over: storedAt(key) }).over;
		return Object.fromEntries(Object.entries(values).map(([key, value]) => [key, { value, over: overOf(key) }]));
	};
	/** `step` with all that waits for the same places. */
	const withWaiting = (step: Step): Step =>
		Object.assign({}, ...waiting().filter((other) => isWith(other, step)), step);
	/** What the browser still has to store, without a removal of what is gone and a message that another tab settled. */
	const waiting = (): readonly Step[] =>
		page
			.read()
			.waiting.map((step) =>
				Object.fromEntries(
					Object.entries(step).filter(
						([key, { value, over }]) =>
							storedAt(key) !== null || (value !== null && (over === null || key.startsWith(DRAFT))),
					),
				),
			);
	/** Stores `changes`, or keeps them in this page when it `mayWait`; answers `false` when it did neither. */
	const write = (changes: Step, mayWait = () => true): boolean => {
		const others = waiting().filter((other) => !isWith(other, changes));
		const step = withWaiting(changes);
		const isStored = storesAll(step, makesRoom);
		if (!isStored && !mayWait()) return false;
		// All that waits is tried again: this write can have freed room.
		const left = others.filter((other) => !storesAll(other));
		page.set(({ changes }) => ({ changes: changes + 1, waiting: isStored ? left : [...left, step] }));
		return true;
	};
	const texts = () => {
		const unstored: Step = Object.assign({}, ...waiting());
		const stored = browserStorage();
		const textOf = (key: string) => (key in unstored ? unstored[key]?.value : stored?.getItem(key)) ?? "";
		const keys = new Set([...Object.keys(stored ?? {}), ...Object.keys(unstored)]);
		const sent = [...keys].filter((key) => key.startsWith(sentKey)).sort();
		// JSON has no line break of its own.
		return [draftKey, ...sent].map(textOf).join("\n");
	};
	const read = () => chatOf(texts());
	const gone = (sends: readonly Sent[]): Values => Object.fromEntries(sends.map(({ id }) => [sentKey + id, null]));
	// One with nothing in it leaves no record.
	const draftOf = (draft: Draft): Values => ({ [draftKey]: isEmpty(draft) ? null : JSON.stringify(draft) });
	takeOldDraft(person, address, read, (values) => storesAll(withWaiting(byPage(values)), makesRoom), {
		draft: draftKey,
		sent: (id) => sentKey + id,
	});
	return {
		read,
		writeDraft: (draft, ...from) =>
			// An emptied box writes no text: it is a removal.
			write({ ...byPage(gone(from)), ...(isEmpty(draft) ? byPage : byOwner)(draftOf(draft)) }),
		setDraft: (draft, ...from) => write(byPage({ ...gone(from), ...draftOf(draft) })),
		send: (sent, from) =>
			write(
				byPage({
					...gone(from.sent === undefined ? [] : [from.sent]),
					...(from.isDraft ? { [draftKey]: null } : {}),
					[sentKey + sent.id]: JSON.stringify(sent),
				}),
				() => (browserStorage()?.length ?? 0) === 0,
			),
		put: (sent) => write(byPage({ [sentKey + sent.id]: JSON.stringify(sent) })),
		remove: (sent) => write(byPage(gone([sent]))),
		texts,
		subscribe: (changed) => {
			const leave = page.subscribe(changed);
			window.addEventListener("storage", changed);
			// A page that the browser kept aside heard nothing meanwhile.
			window.addEventListener("pageshow", changed);
			return () => {
				leave();
				window.removeEventListener("storage", changed);
				window.removeEventListener("pageshow", changed);
			};
		},
	};
}

/** The store of the chat of `address`, and what is in it now. */
export function useChatStore(person: string, address: string): { readonly store: ChatStore; readonly chat: Chat } {
	const host = useHost();
	const store = useMemo(() => chatStore(host, person, address), [host, person, address]);
	const texts = useSyncExternalStore(store.subscribe, store.texts);
	return { store, chat: useMemo(() => chatOf(texts), [texts]) };
}

/** Whether `draft` holds nothing of the owner: no text, no picture and none on its way. */
export function isEmpty(draft: Draft): boolean {
	return draft.text === "" && draft.image === undefined && draft.adding === undefined;
}

/** Reads the stored `texts`: the draft, then each message. */
function chatOf(texts: string): Chat {
	const [draft = "", ...sent] = texts.split("\n");
	return {
		draft: parsed(Draft, draft) ?? { text: "" },
		sends: sent
			.map((text) => parsed(Sent, text))
			.filter((one) => one !== undefined)
			.sort((a, b) => a.at - b.at),
	};
}

/** A trust boundary: the browser's storage holds whatever any page wrote. */
function parsed<T>(schema: Schema<T>, text: string): T | undefined {
	try {
		const value: unknown = JSON.parse(text);
		// Checked against the schema of `T` just now.
		return checkValue(schema, value) === undefined ? (value as T) : undefined;
	} catch {
		return undefined;
	}
}

/** Whether `step` changes one of the places of `other`. */
function isWith(step: Step, other: Step): boolean {
	return Object.keys(other).some((key) => step[key] !== undefined);
}

/** The texts of `step`, by key. */
function textsOf(step: Step): readonly (readonly [key: string, value: string])[] {
	return Object.entries(step).flatMap(([key, { value }]) => (value === null ? [] : [[key, value] as const]));
}

/**
 * Stores all of `step`, or nothing: beside what is there, else in its place, else with the room that `makesRoom` makes.
 * Answers whether it did.
 */
function storesAll(step: Step, makesRoom: (step: Step) => boolean = () => false): boolean {
	const before = Object.keys(step).map((key) => [key, storedAt(key)] as const);
	const isTheirs = ([key, now]: (typeof before)[number]) => now !== null && now !== step[key]?.over;
	const texts = textsOf(step);
	// Another tab wrote there since: its text stays, until the owner writes here again.
	if (before.some((one) => isTheirs(one) && step[one[0]]?.value !== null)) return false;
	const mine = before.filter((one) => !isTheirs(one));
	const puts = () => texts.every(([key, value]) => stores(key, value));
	const clears = () => mine.every(([key]) => stores(key, null));
	const isGone = (key: string) => stores(key, null) || storedAt(key) === null;
	const removes = () => mine.every(([key]) => step[key]?.value !== null || isGone(key));
	const isStored = (puts() || (clears() && puts()) || (clears() && makesRoom(step) && puts())) && removes();
	if (!isStored) {
		clears();
		for (const [key, value] of mine) stores(key, value);
	}
	return isStored;
}

/** What the browser has at `key`. */
function storedAt(key: string): string | null {
	return browserStorage()?.getItem(key) ?? null;
}

/** Stores `value` at `key`, or removes it; answers whether the browser did: it can be full, or refuse. */
function stores(key: string, value: string | null): boolean {
	try {
		if (value === null) window.localStorage.removeItem(key);
		else window.localStorage.setItem(key, value);
		return true;
	} catch {
		return false;
	}
}

/** The browser's storage; `undefined` where it refuses it. */
function browserStorage(): Storage | undefined {
	try {
		return window.localStorage;
	} catch {
		return undefined;
	}
}
