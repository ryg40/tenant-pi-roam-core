// Takes over what version 0.2.2 of the core edition left in a chat: its unsent text and picture, and a message whose answer
// never came. Delete this file, its call in `chat-store.ts` and its case in `test/draft.test.tsx` once nobody updates from
// 0.2.2 any more.
//
// 0.2.2 had all of it in one record, that of its page slot `draft`. This reads the record itself, by the key that the base
// gave it. A declaration of that slot cannot do it with two tabs: each page keeps its own copy of the value, also over an
// update of the plugin, so a second tab would take over words again that the first one moved, and perhaps sent.

import { bool, checkValue, EpochMs, int, lit, nullable, obj, opt, type Static, str } from "@earendil-works/pi-roam/v1";
import { type Chat, type Draft, isEmpty, type Sent, type Values } from "./chat-store.ts";
import { splitImages, withImage } from "./image-lines.ts";
import { hcChatPlugin } from "./plugin.ts";

const OldRecord = obj({
	version: lit(2),
	lastUse: EpochMs,
	evict: lit("last"),
	value: obj({
		text: str(),
		image: opt(str()),
		adding: opt(bool()),
		/** The message that was on its way or not known. Its text is as it went out, with the line of its picture. */
		sent: nullable(obj({ text: str(), session: str(), turn: int(), at: EpochMs })),
	}),
});

/**
 * Moves the old record of the chat of `address` to the keys of the new store, one time. `read` tells what is there now.
 * All of it takes the place of the old record in one step, else nothing changes. The ids come from the record, so two tabs
 * that move it at the same moment write the same.
 */
export function takeOldDraft(
	person: string,
	address: string,
	read: () => Chat,
	stores: (values: Values) => boolean,
	keyOf: { readonly draft: string; readonly sent: (id: string) => string },
): void {
	const oldKey = recordOf(person) + address;
	try {
		const raw = window.localStorage.getItem(oldKey);
		if (raw === null) return;
		const record: unknown = JSON.parse(raw);
		// A trust boundary: the browser's storage holds whatever any page wrote.
		if (checkValue(OldRecord, record) !== undefined) return;
		// Checked just now.
		const { lastUse, value } = record as Static<typeof OldRecord>;
		const { sent, adding, ...rest } = value;
		// The upload ended with its page: no other one has this name.
		const box: Draft = adding ? { ...rest, adding: "0.2.2" } : rest;
		const values: Record<string, string | null> = { [oldKey]: null };
		const put = (one: Sent) => {
			values[keyOf.sent(one.id)] = JSON.stringify(one);
		};
		if (sent !== null) put({ ...sent, ...partsOf(sent.text), id: `old-sent-${sent.at}`, outcome: null });
		const draft = sent === null ? box : withoutSent(box, sent.text);
		const now = read().draft;
		if (!isEmpty(draft)) {
			if (isEmpty(now)) values[keyOf.draft] = JSON.stringify(draft);
			// Beside a newer draft it is a message that did not go out: the owner puts it into the box, or drops it.
			else if (!isEmpty({ ...draft, adding: undefined }) && (now.text !== draft.text || now.image !== draft.image))
				put({
					id: `old-draft-${lastUse}`,
					text: draft.text,
					image: draft.image,
					session: "",
					turn: 0,
					at: lastUse,
					outcome: { result: "refused", why: "bridge", reason: "" },
				});
		}
		stores(values);
	} catch {
		// No JSON, or a storage that is refused: the record stays as it is, for the next time.
	}
}

/** The records of version 0.2.2 that no chat took over yet. */
export function oldRecords(person: string): readonly (readonly [key: string, value: string])[] {
	try {
		return Object.entries(window.localStorage).filter(([key]) => key.startsWith(recordOf(person)));
	} catch {
		return [];
	}
}

/** The addresses of these records. */
export function oldAddresses(person: string): readonly string[] {
	return oldRecords(person).map(([key]) => key.slice(recordOf(person).length));
}

/** The key of an old record, without the address. */
function recordOf(person: string): string {
	return `pi.page-slot:${person}:${hcChatPlugin.id("draft")}:`;
}

/** The text and the picture of the message `sent`, where both make exactly that message again; else all of it as text. */
function partsOf(sent: string): Pick<Sent, "text" | "image"> {
	const { text, images } = splitImages(sent);
	const parts = { text, image: images[0] };
	return withImage(parts) === sent ? parts : { text: sent };
}

/** 0.2.2 left the message in the box until its answer came: `draft` without the words and the picture of `sent`. */
function withoutSent(draft: Draft, sent: string): Draft {
	const { text, images } = splitImages(sent);
	return {
		...draft,
		text: draft.text === sent || draft.text.trim() === text.trim() ? "" : draft.text,
		image: draft.image !== undefined && images.includes(draft.image) ? undefined : draft.image,
	};
}
