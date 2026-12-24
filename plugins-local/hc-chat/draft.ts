// The owner's message to one agent: the text of the box and one picture, kept per person and chat on this device, and what
// came of the last send. They leave the box only when the bridge or the chat proves that they went in. A send that was
// under way when the page or its link went counts as not known, and only the owner sends it again. Another plugin can
// offer a text for the box: it goes in after what is there, and never while the last send is not settled. A picture on its
// way to the Pi belongs to its chat, not to the component: the text waits for it also when the owner left and came back.

import { bool, EpochMs, int, nullable, obj, opt, type Static, str } from "@earendil-works/pi-roam/v1";
import {
	plugin,
	type SlotHandle,
	slotOf,
	useAction,
	useHeld,
	useHost,
	usePageSlot,
} from "@earendil-works/pi-roam/v1/web";
import { useEffect } from "react";
import { splitImages, withImage } from "./image-lines.ts";
import { HcImages, IMAGE_MAX, IMAGE_TYPES, type Outcome, type Row, TEXT_MAX, turnOf } from "./own.ts";
import { hcChatPlugin } from "./plugin.ts";
import type { HeldThread } from "./row-view.tsx";

const web = plugin(hcChatPlugin.name);

const Draft = obj({
	text: str(),
	/** The path of the picture that goes with the text. The Pi has its bytes already. */
	image: opt(str()),
	/** Set from the start of an upload until a picture came or the message went: a page that opens later tells of it. */
	adding: opt(bool()),
	/** The message that is on its way or of which nobody knows: its session, the newest turn there, and the time. */
	sent: nullable(obj({ text: str(), session: str(), turn: int(), at: EpochMs })),
});

type Draft = Static<typeof Draft>;

type Sent = NonNullable<Draft["sent"]>;

const DraftSlot = web.pageSlot<Draft>("draft", {
	initial: { text: "", sent: null },
	stored: { version: 2, schema: Draft, evict: "last" },
});

/**
 * The texts that other plugins offer for the box, the oldest first: they add one and open the chat (README, "Addresses").
 * They know this slot by its name and shape alone.
 */
const OfferSlot = web.pageSlot<readonly string[]>("offer", { initial: [] });

/** A command of this page: none yet, one on its way, or what came of the last one. */
export type Said =
	| { readonly kind: "none" }
	| { readonly kind: "sending" }
	| { readonly kind: "said"; readonly outcome: Outcome };

/** Kept beside the draft for the page's life: an answer that comes while another chat shows is not lost. */
const SaidSlot = web.pageSlot<Said>("said", { initial: { kind: "none" } });

/**
 * Why a picture is not with the message. `imageSecond`: another one was on its way. `imageLeft`: it had not come when this
 * page opened.
 */
export type NotAdded = "imageKind" | "imageLarge" | "imageSecond" | "imageLost" | "imageLeft";

/** The newest picture of the owner: none under way, one on its way to the Pi, or why it did not come. */
type Adding =
	| { readonly kind: "none" }
	/** `id`: another one for each upload. `second`: the owner gave another one meanwhile, which was not taken. */
	| { readonly kind: "adding"; readonly id: string; readonly second: boolean }
	| { readonly kind: "notAdded"; readonly why: NotAdded };

/** Kept beside the draft for the page's life, as an upload goes on while another chat shows. */
const AddingSlot = web.pageSlot<Adding>("upload", { initial: { kind: "none" } });

/** How long the bytes of a picture may take. */
const UPLOAD_MS = 2 * 60 * 1000;

/** The message of the chat of `address`, as the box shows it. */
export type MessageBox = {
	readonly text: string;
	/** The path of the picture beside the text. */
	readonly image: string | undefined;
	/**
	 * Puts a picture beside the text, in place of the one there; `undefined` takes it away, also one on its way. Not while
	 * a send runs.
	 */
	readonly setImage: (file: File | undefined) => void;
	/** Whether a picture is on its way to the Pi: the message waits for it. */
	readonly adding: boolean;
	/** Why the last picture did not come. */
	readonly notAdded: NotAdded | undefined;
	readonly edit: (text: string) => void;
	readonly said: Said;
	/** Whether nobody knows if the last message went in. */
	readonly unsure: boolean;
	readonly tooLong: boolean;
	/** Whether a text of another plugin waits until the last message is settled. */
	readonly offered: boolean;
	readonly send: () => void;
	/** The owner looked, and wants the message gone. */
	readonly drop: () => void;
};

/** What came of a command: one whose answer the page did not get can have reached the agent. */
export function outcomeOf(command: Promise<Outcome>): Promise<Outcome> {
	return command.catch(() => ({ result: "unconfirmed", why: "lost", reason: "" }));
}

/** The message box of the chat of `address`. */
export function useMessageBox(address: string, held: HeldThread): MessageBox {
	const [draft] = usePageSlot(DraftSlot, address);
	const slot = slotOf(useHost(), DraftSlot, address);
	const [said, setSaid] = usePageSlot(SaidSlot, address);
	const offers = slotOf(useHost(), OfferSlot, address);
	const [offer] = usePageSlot(OfferSlot, address);
	const action = useAction(held);
	const { head, list } = held.data;
	const { text, image, sent } = draft;
	const message = withImage(text, image);
	const pictures = useHeld(HcImages, {}, []);
	const store = pictures.kind === "ready" ? pictures.held : undefined;
	const upload = useAction(store);
	const [adding] = usePageSlot(AddingSlot, address);
	const adds = slotOf(useHost(), AddingSlot, address);
	const unsure = sent !== null && said.kind !== "sending";
	// The chat itself can prove a message whose answer got lost.
	const arrived = unsure && head.session === sent.session && list.rows.some((row) => proves(row, sent));
	useEffect(() => {
		if (!arrived) return;
		const now = slot.read();
		if (now.sent !== null) {
			const had = splitImages(now.sent.text);
			without(offers, had.text);
			// What the owner changed since then stays. The picture that went in goes, also beside another text.
			const same = now.text === now.sent.text || now.text.trim() === had.text.trim();
			const gone = now.image !== undefined && had.images.includes(now.image);
			keep(slot, { ...now, text: same ? "" : now.text, image: gone ? undefined : now.image, sent: null });
		}
		setSaid({ kind: "said", outcome: { result: "accepted", why: "bridge", reason: "" } });
	}, [arrived, slot, offers, setSaid]);
	const settled = sent === null;
	useEffect(() => {
		if (offer.length === 0 || !settled) return;
		// Read anew: an effect before this one can have changed the two.
		const now = slot.read();
		if (now.sent !== null) return;
		keep(slot, { ...now, text: offers.read().reduce(withText, now.text) });
		offers.remove();
	}, [offer, settled, slot, offers]);
	const send = () => {
		// Read anew: a paste can come just before the press.
		if (adds.read().kind === "adding") return;
		void action.run(async (ctx) => {
			adds.remove();
			const { session, turn } = head;
			keep(slot, { text, image, sent: { text: message, session, turn, at: Date.now() as EpochMs } });
			setSaid({ kind: "sending" });
			const outcome = await outcomeOf(held.plain.send({ session, text: message }, ctx));
			setSaid({ kind: "said", outcome });
			if (outcome.result === "accepted") {
				without(offers, text);
				const now = slot.read();
				keep(slot, { ...now, text: "", image: now.image === image ? undefined : now.image, sent: null });
			} else if (outcome.result === "refused") keep(slot, { ...slot.read(), sent: null });
		});
	};
	const setImage = (file: File | undefined) => {
		if (said.kind === "sending") return;
		if (file === undefined) {
			adds.remove();
			return keep(slot, { ...slot.read(), image: undefined, adding: undefined });
		}
		const now = adds.read();
		if (now.kind === "adding") return adds.set({ ...now, second: true });
		const type = IMAGE_TYPES.find((known) => known === file.type);
		if (type === undefined) return adds.set({ kind: "notAdded", why: "imageKind" });
		if (file.size > IMAGE_MAX) return adds.set({ kind: "notAdded", why: "imageLarge" });
		// Random, not counted: an apply starts a counter again while an upload goes on. `randomUUID` needs https.
		const id = crypto.getRandomValues(new Uint32Array(4)).join("-");
		adds.set({ kind: "adding", id, second: false });
		keep(slot, { ...slot.read(), adding: true });
		// Without a path the draft keeps its mark: a reload ends the upload as a failure, just before the page goes.
		const end = (path: string | undefined, after: Adding) => {
			// Taken away meanwhile, and perhaps another one is on its way now.
			const mine = adds.read();
			if (mine.kind !== "adding" || mine.id !== id) return;
			if (path !== undefined) keep(slot, { ...slot.read(), image: path, adding: undefined });
			adds.set(after.kind === "none" && mine.second ? { kind: "notAdded", why: "imageSecond" } : after);
		};
		void upload
			.overlap(async (ctx) => {
				const place = await store?.plain.add({ type }, ctx);
				if (place === undefined) return end(undefined, { kind: "notAdded", why: "imageLost" });
				const signal = AbortSignal.timeout(UPLOAD_MS);
				const answer = await fetch(place.url, { method: "PUT", body: file, signal }).catch(() => undefined);
				if (answer?.ok) end(place.path, { kind: "none" });
				else end(undefined, { kind: "notAdded", why: answer?.status === 415 ? "imageKind" : "imageLost" });
			})
			.then(({ kind }) => {
				if (kind === "failed") end(undefined, { kind: "notAdded", why: "imageLost" });
			});
	};
	return {
		text,
		image,
		setImage,
		adding: adding.kind === "adding",
		notAdded: notAddedOf(adding, draft),
		edit: (next) => keep(slot, { ...slot.read(), text: next }),
		said,
		unsure,
		tooLong: message.length > TEXT_MAX / 4 && new TextEncoder().encode(message).length > TEXT_MAX,
		offered: offer.length > 0 && !settled,
		send,
		drop: () => {
			adds.remove();
			keep(slot, { text: "", sent: null });
			setSaid({ kind: "none" });
		},
	};
}

/** Why the newest picture is not with the message, if one is not. */
function notAddedOf(adding: Adding, draft: Draft): NotAdded | undefined {
	switch (adding.kind) {
		case "none":
			return draft.adding === true ? "imageLeft" : undefined;
		case "adding":
			return adding.second ? "imageSecond" : undefined;
		case "notAdded":
			return adding.why;
	}
}

/** The text `before` with `text` as a paragraph of its own after it, one time. */
function withText(before: string, text: string): string {
	const start = before.trimEnd();
	if (start === "") return text;
	return start === text || start.endsWith(`\n\n${text}`) ? before : `${start}\n\n${text}`;
}

/** Takes the texts that the message `sent` had out of the waiting ones: it went in, and they would go a second time. */
function without(offers: SlotHandle<readonly string[]>, sent: string): void {
	const message = sent.trim();
	offers.set((waiting) => waiting.filter((text) => withText(message, text) !== message));
}

/** Keeps `draft` on this device. One with nothing in it leaves no record there. */
function keep(slot: SlotHandle<Draft>, draft: Draft): void {
	if (draft.text === "" && draft.image === undefined && !draft.adding && draft.sent === null) slot.remove();
	else slot.set(draft);
}

/**
 * Whether `row` is the prompt that `sent` made. The turn alone does not say it: the row of an earlier send of the same
 * text can come after this send. The clocks of this device and of the agent's machine must agree for it; a row with no
 * time proves nothing.
 */
function proves({ key, at, item }: Row, sent: Sent): boolean {
	return (
		item.kind === "prompt" &&
		turnOf(key) > sent.turn &&
		at !== null &&
		at >= sent.at &&
		item.text.trim() === sent.text.trim()
	);
}
