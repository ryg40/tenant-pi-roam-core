// What the owner wrote in one chat and what of it went out, kept on this device for each person and chat: the draft of
// the box, each message apart from it, until it is settled, and each answer to a question of the agent. All tabs of the
// browser have the same one: every read and every write looks at what is stored at that moment, and a tab hears when
// another one changed it.
//
// Each message has a stored place of its own. So what came of one can change or remove only that one, whatever another tab
// wrote meanwhile.
//
// This is an exception to the rule that browser state is a page slot (`docs/page.md`), decided for core 0.2.3: all tabs must
// have the same text at each moment, and a page slot is a copy for each page. It also cannot list what is stored.

import {
	arr,
	bool,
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
import { useCallback, useMemo, useSyncExternalStore } from "react";
import { oldAddresses, oldRecords, takeOldDraft } from "./old-draft.ts";
import { isAddress, Outcome, Request } from "./own.ts";
import { hcChatPlugin } from "./plugin.ts";
import type { Pick } from "./request-card.tsx";

const Draft = obj({
	text: str(),
	/** The path of the picture that goes with the text. The Pi has its bytes already. */
	image: opt(str()),
	/** What a tool says of that picture, for the agent. Only there with an `image`, and it comes and goes with it. */
	note: opt(str()),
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
	/** Both as in `Draft`. */
	image: opt(str()),
	note: opt(str()),
	/** Where it went: its session, the newest turn there, and the time. */
	session: str(),
	turn: int(),
	at: EpochMs,
	/** While held until the turn ends, the start of the terminal that the owner saw. */
	held: opt(str()),
	/**
	 * It did not go out of the box: a held one that was released, or a text of another plugin. It belongs above the box even
	 * if the next draft happens to have the same words, also when it is sent again.
	 */
	released: opt(bool()),
	/** What came of it; `null`: held, on its way, or the page that waited for the answer is gone. */
	outcome: nullable(Outcome),
});

/** A message that left the box. One that went in has no record. */
export type Sent = Static<typeof Sent>;

/** Whether `sent` can have gone in. No row of a transcript can settle a message that is still held. */
export function isOpen({ held, outcome }: Sent): boolean {
	return held === undefined && outcome?.result !== "refused";
}

const KeptAnswer = obj({
	session: str(),
	/** The question as the owner read it. */
	on: Request,
	/** By the place of each question: the options by their place, and the typed text, which counts when `other` is on. */
	picks: arr(obj({ options: arr(int()), other: bool(), text: str() })),
	/** It left this device, and nobody knows that it was refused: it never goes a second time. */
	sent: bool(),
});

/** What the owner picked and typed for one question. One that the agent took has no record. */
export type KeptAnswer = Omit<Static<typeof KeptAnswer>, "picks"> & { readonly picks: readonly Pick[] };

/** The kept answers of one chat, by `answerKey`. */
export type KeptAnswers = { readonly [key: string]: KeptAnswer };

/** Identifies one shown question across session, request id, and question digest. */
export function answerKey(session: string, id: string, digest: string): string {
	return `${session}\0${id}\0${digest}`;
}

export type Chat = {
	readonly draft: Draft;
	/** The oldest first. */
	readonly sends: readonly Sent[];
};

const Home = obj({
	/** As `terminal` of `Head`. */
	terminal: str(),
	/** The name of its agent and of its space, or `""`: after its end nothing else tells them. */
	name: str(),
	space: str(),
});

/** The terminal that the texts of a chat were written for. */
export type Home = Static<typeof Home>;

/** Whether the terminal of `home` started after that of `before`, so that it has the address now. */
export function isAfter(home: Home, before: Home): boolean {
	return Number(home.terminal) > Number(before.terminal);
}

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
	 * The same, all or nothing: answers `false`, and changes nothing, when the browser cannot keep `draft` for the other tabs
	 * too. A browser that stores nothing at all has no other tab with this draft, so there the page keeps it. Notes in the same
	 * step that the draft is for the terminal `home`.
	 */
	readonly keepDraft: (draft: Draft, home: Home, ...from: readonly Sent[]) => boolean;
	/**
	 * Adds the message `sent`, in place of what holds its words until then. Answers `false`, and changes nothing, when the
	 * browser has no room for it: what it was made from would come back as a text to send. A browser that stores nothing at
	 * all brings nothing back, so this page alone holds the message there.
	 */
	readonly send: (sent: Sent, from: { readonly isDraft: boolean; readonly sent: Sent | undefined }) => boolean;
	/** Takes over what came of `sent`. */
	readonly put: (sent: Sent) => void;
	readonly remove: (sent: Sent) => void;
	/** The terminal of these texts, or `undefined` when nobody noted it. */
	readonly home: () => Home | undefined;
	/** Notes the terminal of these texts. */
	readonly setHome: (home: Home | undefined) => void;
	/**
	 * Another terminal, `next`, has the address now: moves all texts to a place of their own, in one step. `storedChats`
	 * names it, and the store of that place has them.
	 */
	readonly setAside: (next: Home) => void;
	/** The stored texts as one, which is the same while nothing changed. */
	readonly texts: () => string;
	/** Unsettled sends of this chat, keeping identity while their stored entries stay equal. */
	readonly openSends: () => readonly Sent[];
	/** The kept answers of this chat, the same object while nothing in them changed. */
	readonly answers: () => KeptAnswers;
	/** Keeps `answer`, by the owner's hand, over what any tab stored for its question. */
	readonly keepAnswer: (answer: KeptAnswer) => void;
	readonly dropAnswer: (answer: KeptAnswer) => void;
	readonly subscribe: (changed: () => void) => () => void;
};

/** The first part of each key counts the shape of what is stored. */
const VERSION = 1;

/** The start of the key of each draft. */
const DRAFT = `${hcChatPlugin.id("draft")}:`;

/** The start of the key of each message. */
const SENT = `${hcChatPlugin.id("sent")}:`;

/** The start of the key of the terminal of each chat. */
const HOME = `${hcChatPlugin.id("home")}:`;

/** The start of the key of each answer. */
const ANSWER = `${hcChatPlugin.id("answer")}:`;

/** Between an address and the terminal in the name of a place for texts of an earlier terminal. No address has it. */
const ASIDE = "~";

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
	const { draftKey, sentKey, homeKey, answersKey } = keysOf(person, address);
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
	const waiting = () => waitingIn(host);
	/** Stores `changes`, or keeps them in this page when it `mayWait`; answers `false` when it did neither. */
	const write = (changes: Step, mayWait = () => true): boolean => {
		const others = waiting().filter((other) => !isWith(other, changes));
		const step = withWaiting(changes);
		const isStored = storesAll(step, makesRoom);
		if (!isStored && !mayWait()) return false;
		// All that waits is tried again: there can be room now, or a page slot that can go.
		const left = others.filter((other) => !storesAll(other, makesRoom));
		page.set(({ changes }) => ({ changes: changes + 1, waiting: isStored ? left : [...left, step] }));
		return true;
	};
	const texts = () => {
		const draft = textAt(host, draftKey);
		const sent = entriesAt(host, sentKey);
		const stands: Stored = [draft, ...sent];
		return JSON.stringify(stands);
	};
	/** Reads what `parse` makes of the entries under `start`: the same value while these stay equal. */
	const readerOf = <T>(start: string, parse: (entries: Entries) => T) => {
		let last: Entries = [];
		let value = parse(last);
		return (): T => {
			const now = entriesAt(host, start);
			if (!samePairs(last, now)) {
				last = now;
				value = parse(now);
			}
			return value;
		};
	};
	const placeOf = ({ session, on }: KeptAnswer) => answersKey + answerKey(session, on.id, on.digest);
	const read = () => chatOf(texts());
	const storesNothing = () => (browserStorage()?.length ?? 0) === 0;
	const home = () => parsed(Home, textAt(host, homeKey));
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
		keepDraft: (draft, home, ...from) =>
			write(byPage({ ...gone(from), ...draftOf(draft), [homeKey]: JSON.stringify(home) }), storesNothing),
		send: (sent, from) =>
			write(
				byPage({
					...gone(from.sent === undefined ? [] : [from.sent]),
					...(from.isDraft ? { [draftKey]: null } : {}),
					[sentKey + sent.id]: JSON.stringify(sent),
				}),
				storesNothing,
			),
		put: (sent) => write(byPage({ [sentKey + sent.id]: JSON.stringify(sent) })),
		remove: (sent) => write(byPage(gone([sent]))),
		home,
		setHome: (next) => write(byPage({ [homeKey]: next === undefined ? null : JSON.stringify(next) })),
		setAside: (next) => {
			const { keys, textOf } = seenBy(host);
			const isFree = (to: Keys) => !keys.some((key) => key === to.draftKey || key.startsWith(to.sentKey));
			let place = `${address}${ASIDE}${home()?.terminal ?? ""}`;
			// A tab that was away can have written for that terminal after its texts moved.
			while (!isFree(keysOf(person, place))) place += ASIDE;
			const to = keysOf(person, place);
			const values: Record<string, string | null> = { [homeKey]: JSON.stringify(next) };
			const move = (from: string, key: string) => {
				if (textOf(from) === "") return;
				values[key] = textOf(from);
				if (from !== homeKey) values[from] = null;
			};
			move(homeKey, to.homeKey);
			move(draftKey, to.draftKey);
			for (const key of keys) if (key.startsWith(sentKey)) move(key, to.sentKey + key.slice(sentKey.length));
			write(byPage(values));
		},
		texts,
		openSends: readerOf(sentKey, (entries) => {
			const open = parseSends(entries).filter(isOpen);
			return open.length === 0 ? EMPTY_SENDS : open;
		}),
		answers: readerOf(answersKey, parseAnswers),
		keepAnswer: (answer) => write(byOwner({ [placeOf(answer)]: JSON.stringify(answer) })),
		dropAnswer: (answer) => write(byOwner({ [placeOf(answer)]: null })),
		subscribe: (changed) => subscribeTo(host, changed),
	};
}

/** A place with texts that are not sent, or not known as sent. */
export type StoredChat = {
	/** Its name for `chatStore`: the address, or for texts of an earlier terminal a name of its own. */
	readonly place: string;
	readonly address: string;
	/** Whether another terminal had the address after the one of these texts. */
	readonly isAside: boolean;
	/** The terminal of these texts; `null` when nobody noted it. */
	readonly terminal: string | null;
};

/** Every place where `person` has texts on this device. */
export function useStoredChats(person: string): readonly StoredChat[] {
	const host = useHost();
	const subscribe = useCallback((changed: () => void) => subscribeTo(host, changed), [host]);
	const stored = useSyncExternalStore(subscribe, () => storedKeys(host, person));
	// biome-ignore lint/correctness/useExhaustiveDependencies: another list of keys is another list of places
	return useMemo(() => storedChats(host, person), [host, person, stored]);
}

/** The keys of all texts of `person` and of their terminals, as one text: it stays the same while the owner types. */
function storedKeys<P extends Principal>(host: Host<P>, person: string): string {
	const { keys, textOf } = seenBy(host);
	const starts = [DRAFT, SENT, HOME].map((start) => `${start}${VERSION}:${person}:`);
	const own = keys.filter((key) => starts.some((start) => key.startsWith(start)) && textOf(key) !== "");
	return JSON.stringify([own.map((key) => (key.startsWith(HOME) ? [key, textOf(key)] : key)), oldAddresses(person)]);
}

function storedChats<P extends Principal>(host: Host<P>, person: string): readonly StoredChat[] {
	const { keys, textOf } = seenBy(host);
	const own = keys.flatMap((key) => {
		const start = [DRAFT, SENT].map((kind) => `${kind}${VERSION}:${person}:`).find((each) => key.startsWith(each));
		// The key of a message goes on with its `id`.
		return start === undefined || textOf(key) === "" ? [] : [placeIn(key.slice(start.length).split(":")[0]!)];
	});
	return [...new Set([...own, ...oldAddresses(person)])].flatMap((place) => {
		const [address = "", aside] = place.split(ASIDE);
		if (!isAddress(address)) return [];
		const terminal = parsed(Home, textOf(keysOf(person, place).homeKey))?.terminal ?? null;
		return [{ place, address, isAside: aside !== undefined, terminal }];
	});
}

/** The addresses of the chats where `person` has kept answers on this device. */
export function answerAddresses<P extends Principal>(host: Host<P>, person: string): readonly string[] {
	const start = `${ANSWER}${VERSION}:${person}:`;
	const { keys, textOf } = seenBy(host, start);
	const own = keys.filter((key) => textOf(key) !== "").map((key) => placeIn(key.slice(start.length).split(":")[0]!));
	return [...new Set(own)].filter(isAddress);
}

/** The name of a place as a key has it; `""` for a key that this store did not write. */
function placeIn(text: string): string {
	try {
		return decodeURIComponent(text);
	} catch {
		return "";
	}
}

type Keys = {
	readonly draftKey: string;
	readonly sentKey: string;
	readonly homeKey: string;
	readonly answersKey: string;
};

/** The keys of the draft and the terminal of `place`, and the start of the key of each message and each answer there. */
function keysOf(person: string, place: string): Keys {
	const end = `${VERSION}:${person}:${encodeURIComponent(place)}`;
	return {
		draftKey: `${DRAFT}${end}`,
		sentKey: `${SENT}${end}:`,
		homeKey: `${HOME}${end}`,
		answersKey: `${ANSWER}${end}:`,
	};
}

/**
 * What the browser still has to store, without a removal of what is gone, a message that another tab settled, and an
 * answer that another tab typed or sent since: its stored one counts, so a sent one stays locked here too.
 */
function waitingIn<P extends Principal>(host: Host<P>): readonly Step[] {
	const raw = slotOf(host, PageSlot).read().waiting;
	if (raw.length === 0) return raw;
	return raw.map((step) =>
		Object.fromEntries(
			Object.entries(step).filter(([key, { value, over }]) => {
				const now = storedAt(key);
				if (now === null) return value !== null && (over === null || key.startsWith(DRAFT));
				return now === over || !key.startsWith(ANSWER);
			}),
		),
	);
}

/** What this page sees at one `key`, without enumerating unrelated browser storage keys. */
function textAt<P extends Principal>(host: Host<P>, key: string): string {
	const pending = waitingIn(host);
	for (let i = pending.length - 1; i >= 0; i -= 1) {
		const entry = pending[i]?.[key];
		if (entry !== undefined) return entry.value ?? "";
	}
	return storedAt(key) ?? "";
}

/** Stored texts, each with the end of its key. */
type Entries = readonly (readonly [id: string, text: string])[];

/** Sorted `[id, rawText]` pairs for every key under `start`, reading only keys of this chat. */
function entriesAt<P extends Principal>(host: Host<P>, start: string): Entries {
	const { keys, textOf } = seenBy(host, start);
	const entries = keys.map((key): readonly [string, string] => [key.slice(start.length), textOf(key)]);
	return entries.length > 1 ? entries.sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)) : entries;
}

/** Keys matching `prefix` and their texts as this page sees them: browser storage under what still waits for it. */
function seenBy<P extends Principal>(host: Host<P>, prefix = "") {
	const pending = waitingIn(host);
	const unstored: Step | undefined = pending.length === 0 ? undefined : Object.assign({}, ...pending);
	const stored = browserStorage();
	const keys: string[] = [];
	const seen = unstored === undefined ? undefined : new Set<string>();
	if (stored !== undefined) {
		const count = stored.length;
		for (let i = 0; i < count; i += 1) {
			const key = stored.key(i);
			if (key === null || (prefix !== "" && !key.startsWith(prefix))) continue;
			keys.push(key);
			seen?.add(key);
		}
	}
	if (unstored !== undefined) {
		for (const key of Object.keys(unstored)) {
			if ((prefix !== "" && !key.startsWith(prefix)) || seen?.has(key)) continue;
			keys.push(key);
		}
	}
	return {
		keys,
		textOf: (key: string) =>
			(unstored !== undefined && key in unstored ? unstored[key]?.value : stored?.getItem(key)) ?? "",
	};
}

/** Calls `changed` after each change of this page or of another tab. */
export function subscribeTo<P extends Principal>(host: Host<P>, changed: () => void): () => void {
	const leave = slotOf(host, PageSlot).subscribe(changed);
	window.addEventListener("storage", changed);
	// A page that the browser kept aside heard nothing meanwhile.
	window.addEventListener("pageshow", changed);
	return () => {
		leave();
		window.removeEventListener("storage", changed);
		window.removeEventListener("pageshow", changed);
	};
}

/** The store of the chat of `address`, and what is in it now. */
export function useChatStore(person: string, address: string): { readonly store: ChatStore; readonly chat: Chat } {
	const host = useHost();
	const store = useMemo(() => chatStore(host, person, address), [host, person, address]);
	const texts = useSyncExternalStore(store.subscribe, store.texts);
	return { store, chat: useMemo(() => chatOf(texts), [texts]) };
}

const EMPTY_SENDS: readonly Sent[] = [];

/** Unsettled sends of `address` only, staying referentially stable while nothing in its sends changed. */
export function useOpenSends(
	person: string,
	address: string,
): { readonly store: ChatStore; readonly sends: readonly Sent[] } {
	const host = useHost();
	const store = useMemo(() => chatStore(host, person, address), [host, person, address]);
	const sends = useSyncExternalStore(store.subscribe, store.openSends);
	return { store, sends };
}

/** The kept answers of the chat of `address`, and the store that changes them. */
export function useKeptAnswers(
	person: string,
	address: string,
): { readonly store: ChatStore; readonly answers: KeptAnswers } {
	const host = useHost();
	const store = useMemo(() => chatStore(host, person, address), [host, person, address]);
	return { store, answers: useSyncExternalStore(store.subscribe, store.answers) };
}

/** Whether `draft` holds nothing of the owner: no text, no picture and none on its way. */
export function isEmpty(draft: Draft): boolean {
	return draft.text === "" && draft.image === undefined && draft.adding === undefined;
}

/** What `texts` writes: the draft, then each message with the `id` that its key has. */
type Stored = readonly [draft: string, ...sent: Entries];

/** Reads the stored `texts`. A message whose own `id` is not that of its key is damaged: nothing could remove it. */
function chatOf(texts: string): Chat {
	// `texts` wrote it just now.
	const [draft, ...sent] = JSON.parse(texts) as Stored;
	return {
		draft: parsed(Draft, draft) ?? { text: "" },
		sends: parseSends(sent),
	};
}

function parseSends(entries: Entries): Sent[] {
	return entries
		.flatMap(([id, text]) => {
			const one = parsed(Sent, text);
			return one?.id === id ? [one] : [];
		})
		.sort((a, b) => a.at - b.at);
}

/** As for a message: one whose own question is not that of its key is damaged. */
function parseAnswers(entries: Entries): KeptAnswers {
	return Object.fromEntries(
		entries.flatMap(([key, text]) => {
			const one = parsed(KeptAnswer, text);
			return one !== undefined && answerKey(one.session, one.on.id, one.on.digest) === key ? [[key, one]] : [];
		}),
	);
}

function samePairs(a: Entries, b: Entries): boolean {
	if (a.length !== b.length) return false;
	for (let i = 0; i < a.length; i += 1) {
		if (a[i]![0] !== b[i]![0] || a[i]![1] !== b[i]![1]) return false;
	}
	return true;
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
