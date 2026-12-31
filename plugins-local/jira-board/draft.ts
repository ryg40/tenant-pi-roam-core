// The text that a person typed for Jira, until Jira has it: a field of a ticket, a comment, all of a new ticket.
// It stays on this device through a refusal, a lost link, another ticket and a reload. Only a confirmed save or the
// person takes it away. All tabs of the browser have the same draft, with the press that is on its way for it: each
// change goes to the others, which a page slot alone does not do (`useOtherTabs`).

import { arr, bool, EpochMs, lit, nullable, obj, opt, type Static, str, union } from "@earendil-works/pi-roam/v1";
import { slotOf, useAction, useHost, useMe, useMessages, usePageSlot } from "@earendil-works/pi-roam/v1/web";
import { useCallback, useEffect, useState } from "react";
import { type HeldBoard, type HeldTicket, slots, useOnline } from "./hold.ts";
import { messages } from "./messages.ts";
import { type Audience, Choice, type Edit, type Outcome } from "./own.ts";
import { jiraBoardPlugin } from "./plugin.ts";
import { type Ended, isUnknown, sendEdit, siteSeen, useWrite, whyNot } from "./use-write.ts";

/** What stands in a field of a new ticket. Empty: the person took out what the settings fill in. */
const Entered = union([
	/** As it was typed, also while it is no value yet. */
	obj({ kind: lit("typed"), text: str() }),
	obj({ kind: lit("picked"), picked: arr(Choice) }),
]);

/** What stands in a field of a new ticket. */
export type Entered = Static<typeof Entered>;

/** A description that a person typed. `from`: the text of the type that it began with. */
const Typed = obj({ text: str(), from: str() });

const Draft = obj({
	/** The name of its field, when only the ticket has it: the page shows it when the field is gone. */
	name: opt(str()),
	/** The value that the editor started from: it goes to Jira as the old one. */
	was: str(),
	text: str(),
	/** What went to Jira and has no known end; `null`: nothing. A comment: also one that Jira did not take. */
	sent: nullable(str()),
	/** Why the last press did not do it, `""`: nothing to say. */
	why: str(),
	/** The press that is on its way, in one of the tabs. After `until` nobody waits for it: its tab can be gone. */
	sender: opt(obj({ press: str(), until: EpochMs })),
	/** A comment: of the last one, as `Outcome` has it, until the next press. */
	isPublic: opt(bool()),
	/** A new ticket: the title before this one that Jira has, or can have, and the words for it. */
	older: opt(obj({ sent: str(), why: str() })),
	/** A new ticket: the proposal of the chat that filled it in, by its question and its place in the answer. */
	chat: opt(str()),
	/** A new ticket: the id that its last press gave to Jira. */
	id: opt(str()),
	/** A new ticket: what the person chose, by its `id`; the epic by its key, `""` for none. */
	type: opt(str()),
	column: opt(str()),
	epic: opt(str()),
	/** A new ticket: its description; none while it is still the text of its type. */
	description: opt(Typed),
	/** A new ticket: the description that gave way to the text of a type, by a press. */
	replaced: opt(Typed),
	/** A new ticket: the fields that the person changed, also those that only another type has. */
	entered: opt(arr(obj({ id: str(), value: Entered }))),
});

/** A text that is not in Jira yet. */
export type Draft = Static<typeof Draft>;

/** What changes of a draft; `null`: it is gone. Only this goes to the other tabs, so a text and an answer can cross. */
export type Change = Partial<Draft> | null;

const DraftSlot = slots.pageSlot<Draft | null>("draft", {
	initial: null,
	stored: { version: 1, schema: nullable(Draft), evict: "last" },
});

/** The fields of one ticket with a draft that has the name of its field: a draft alone can not be found. */
const NamedSlot = slots.pageSlot<readonly { readonly part: string; readonly name: string }[]>("named-drafts", {
	initial: [],
	stored: { version: 1, schema: arr(obj({ part: str(), name: str() })), evict: "last" },
});

/** The ticket of a draft: `part` without its field. */
const ticketOfPart = (part: string) => part.slice(0, part.lastIndexOf(":"));

const EMPTY: Draft = { was: "", text: "", sent: null, why: "" };

/** Longer than the server takes for the slowest press, a new ticket: six steps of at most 30 s. */
const SEND_MAX_MS = 200_000;

/** One change on its way to the other tabs. */
type Told = { readonly part: string; readonly change: Change };

/** The other tabs of this person. One channel for the page: it does not hear itself. */
let tabs: BroadcastChannel | undefined;

const changed = (now: Draft | null, change: Change): Draft | null =>
	change === null ? null : { ...(now ?? EMPTY), ...change };

/** Makes `change` in this tab, also in the list of the named drafts. */
function keep(host: ReturnType<typeof useHost>, part: string, change: Change): void {
	slotOf(host, DraftSlot, part).set((now) => changed(now, change));
	const named = slotOf(host, NamedSlot, ticketOfPart(part));
	const name = change?.name;
	const isNamed = named.read().some((one) => one.part === part);
	if (change === null && isNamed) named.set((all) => all.filter((one) => one.part !== part));
	else if (name !== undefined && !isNamed) named.set((all) => [...all, { part, name }]);
}

/** The drafts of the ticket `ticket`, `<board>:<key>`, that have the name of their field. */
export const useNamedDrafts = (ticket: string) => usePageSlot(NamedSlot, ticket)[0];

/** Follows the drafts of the other tabs while the page is open, also those that it does not show. */
export function useOtherTabs(): void {
	const host = useHost();
	const me = useMe();
	const person = me?.kind === "person" ? me.person : undefined;
	useEffect(() => {
		if (person === undefined) return;
		const channel = new BroadcastChannel(`${jiraBoardPlugin.id("drafts")}:${person}`);
		channel.onmessage = ({ data }: MessageEvent<Told>) => {
			keep(host, data.part, data.change);
		};
		tabs = channel;
		return () => {
			channel.close();
			if (tabs === channel) tabs = undefined;
		};
	}, [host, person]);
}

/** The draft of `part` in all tabs, and the one way to send it. */
export function useDraft(part: string) {
	const host = useHost();
	const slot = slotOf(host, DraftSlot, part);
	const [draft] = usePageSlot(DraftSlot, part);
	const sender = draft?.sender;
	const change = useCallback(
		(next: Change) => {
			keep(host, part, next);
			tabs?.postMessage({ part, change: next } satisfies Told);
		},
		[host, part],
	);
	/** Takes the draft away in this tab only: each tab finds out for itself that it is done. */
	const drop = useCallback(() => keep(host, part, null), [host, part]);

	// Each tab ends the wait for itself. A clock that was set back does not make it longer.
	useEffect(() => {
		if (sender === undefined) return;
		const end = () => slot.set((now) => (now?.sender?.press === sender.press ? { ...now, sender: undefined } : now));
		const timer = setTimeout(end, Math.min(sender.until - Date.now(), SEND_MAX_MS));
		return () => clearTimeout(timer);
	}, [slot, sender]);

	/** Sends what `mine` says, unless a tab does it already (`undefined`); `after` is what the answer changes. */
	const press = async (
		mine: Partial<Draft> & { readonly sent: string },
		send: () => Promise<Ended<Outcome>>,
		after: (ended: Ended<Outcome>, now: Draft) => Change,
	): Promise<Ended<Outcome> | undefined> => {
		if (slot.read()?.sender !== undefined) return undefined;
		const own = { press: String(Math.random()), until: (Date.now() + SEND_MAX_MS) as EpochMs };
		const leave = () => {
			if (slot.read()?.sender?.press === own.press) change({ sender: undefined });
		};
		change({ ...mine, sender: own });
		window.addEventListener("pagehide", leave);
		const ended = await send();
		window.removeEventListener("pagehide", leave);
		const now = slot.read();
		// The person can have gone on with the text, here or in another tab: then it is theirs.
		if (now?.sent !== mine.sent || (now.sender ?? own).press !== own.press) {
			leave();
			return ended;
		}
		const next = after(ended, now);
		change(next === null ? null : { ...next, sender: undefined });
		return ended;
	};
	return { draft, isSending: sender !== undefined, change, drop, press };
}

/** One field of a ticket that is changed by typing. Each value is a text here, `""`: none. */
export type TypedField = {
	/** Its name, when only the ticket has it. */
	readonly name?: string;
	/** The value in Jira now. */
	readonly value: string;
	/** What stands in a new editor. */
	readonly start: string;
	/** Whether the value in Jira now has what the person typed. */
	readonly has: (text: string) => boolean;
	/** What a press writes: the edit, nothing new, or why this can not be sent. */
	readonly edit: (
		was: string,
		text: string,
	) => Edit | { readonly kind: "same" } | { readonly kind: "wrong"; why: string };
};

/** The editor of one typed field as the page shows it. */
export type FieldDraft = {
	/** `null`: it is closed. */
	readonly text: string | null;
	readonly isSending: boolean;
	readonly why: string | undefined;
	/** Whether the value in Jira is not the one that the editor started from. */
	readonly isChanged: boolean;
	/** Whether the person opened it just now: then it takes the focus. */
	readonly isOpened: boolean;
	/** Counts the saves that Jira took. */
	readonly taken: number;
	readonly open: () => void;
	readonly type: (text: string) => void;
	/** Sends nothing and says why: the input holds something that is no value yet. */
	readonly refuse: (why: string) => void;
	readonly cancel: () => void;
	/** Closes an editor in which nothing was typed. */
	readonly leave: () => void;
	readonly save: () => void;
	/** Saves over the value that Jira has now and that the person sees beside the draft. */
	readonly saveAnyway: () => void;
};

/** The editor of one typed field of the ticket `key`, which `read` has as it was read last. */
export function useFieldDraft(
	held: HeldBoard,
	read: HeldTicket,
	key: string,
	part: string,
	field: TypedField,
): FieldDraft {
	const { t } = useMessages(messages);
	const write = useWrite(held);
	const { draft, isSending, change, drop, press } = useDraft(part);
	const [isOpened, setOpened] = useState(false);
	const [taken, setTaken] = useState(0);
	const { name, value } = field;
	const isSame = (was: string, text: string) => field.edit(was, text.trim()).kind === "same";

	// Only a press without a known end is closed by the value in Jira, and only by one that was read after it: the one
	// that this tab has can be old. Every other draft waits for a save or for the person.
	const isOnline = useOnline();
	const { overlap } = useAction(read);
	const { plain } = read;
	const { now } = read.data;
	const readAt = now.kind === "ticket" ? now.at : null;
	const isUnclear = draft !== null && !isSending && draft.sent !== null;
	/** The read that this tab had when it heard of the unknown end. */
	const [oldRead, setOldRead] = useState<{ readonly at: number | null }>();
	if (isUnclear !== (oldRead !== undefined)) setOldRead(isUnclear ? { at: readAt } : undefined);
	useEffect(() => {
		if (isUnclear && isOnline) void overlap((ctx) => plain.again(ctx));
	}, [isUnclear, isOnline, overlap, plain]);
	const isDone = isUnclear && oldRead !== undefined && oldRead.at !== readAt && field.has(draft.text.trim());
	useEffect(() => {
		if (isDone) drop();
	}, [isDone, drop]);

	const saveOver = async (was: string) => {
		if (draft === null || isSending) return;
		const text = draft.text.trim();
		const edit = field.edit(was, text);
		if (edit.kind === "same") return change(null);
		if (edit.kind === "wrong") return change({ why: edit.why });
		setTaken(0);
		await press(
			{ name, was, text, sent: text, why: "" },
			() => sendEdit(write, held, read, key, edit),
			(ended) => {
				const why = whyNot(ended, t);
				if (why !== undefined) return { sent: isUnknown(ended) ? text : null, why };
				setTaken((count) => count + 1);
				return null;
			},
		);
	};

	return {
		text: draft?.text ?? null,
		isSending,
		why:
			draft === null || isSending ? undefined : draft.why || (draft.sent === null ? undefined : t("ticketUnknown")),
		isChanged: draft !== null && !isSending && draft.was !== value,
		isOpened,
		taken,
		open: () => {
			setTaken(0);
			setOpened(true);
			if (draft === null) change({ ...EMPTY, name, was: value, text: field.start });
		},
		type: (text) => {
			// `was` too: another tab can have closed the editor just now.
			if (draft !== null && !isSending) change({ name, was: draft.was, text, sent: null, why: "" });
		},
		refuse: (why) => {
			if (draft !== null && !isSending) change({ why });
		},
		cancel: () => {
			if (!isSending) change(null);
		},
		leave: () => {
			if (draft !== null && !isSending && draft.why === "" && draft.sent === null && isSame(draft.was, draft.text))
				change(null);
		},
		save: () => void (draft !== null && saveOver(draft.was)),
		// The value here can be old: when it is the text already, Jira says whether it has it.
		saveAnyway: () => void (draft !== null && saveOver(isSame(value, draft.text) ? draft.was : value)),
	};
}

/**
 * The comment of the ticket `key`, which `read` has as it was read last: what was sent leaves the box at the press, and comes back when Jira did not take it.
 * It comes back only for the eye: in the draft the two texts stay apart until the person types or sends, so the tab
 * that sent never tells the others a text of which it can have an old copy. Nothing keeps who reads it: each press says
 * that.
 */
export function useCommentDraft(held: HeldBoard, read: HeldTicket, key: string, part: string) {
	const { t } = useMessages(messages);
	const write = useWrite(held);
	const { draft, isSending, change, press } = useDraft(part);
	const kept = draft ?? EMPTY;
	/** Jira did not take it, or its tab was closed before the answer. */
	const isBack = kept.sent !== null && !isSending;
	const { text, sent, why } = isBack ? returned(kept, t("ticketUnknown")) : kept;

	const send = async (audience: Audience) => {
		const words = text.trim();
		if (words === "" || isSending) return;
		await press(
			{ ...EMPTY, sent: words, isPublic: undefined },
			() => write.send((ctx) => held.plain.comment({ site: siteSeen(read), key, text: words, audience }, ctx)),
			(ended) => {
				const reason = whyNot(ended, t);
				if (reason !== undefined) return { why: reason };
				const isPublic = ended.kind === "done" && ended.value.kind === "done" ? ended.value.isPublic : undefined;
				return { sent: null, isPublic };
			},
		);
	};
	return {
		text,
		/** The comment that is on its way. */
		sent,
		why,
		isPublic: kept.isPublic,
		type: (next: string) => {
			// An empty box is no reason to delete the draft: another tab can have sent its words just now.
			if (next === "") change({ text: "", why: "", ...(isBack && { sent: null }) });
			else change(isBack ? { text: next, sent: null, why } : { text: next });
		},
		send: (audience: Audience) => void send(audience),
	};
}

/** `draft` with the text that was sent before the one that was typed after it; `unknown`: the words for no answer. */
const returned = ({ sent, text, why }: Draft, unknown: string): Draft => ({
	...EMPTY,
	text: [sent ?? "", text].filter((one) => one !== "").join("\n\n"),
	why: why || unknown,
});
