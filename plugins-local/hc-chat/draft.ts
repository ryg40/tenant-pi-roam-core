// The message box of one chat: the text and one picture that the owner writes, and what came of each message that left it.
// A press takes the message out of the draft into a record of its own (`chat-store.ts`). Its answer changes that record and
// no words: it goes when the message went in, and else it stays until the owner takes it back, sends it again or drops it. A
// send whose page or link went counts as not known, and only the owner sends it again. Another plugin can offer a text for
// the box: it goes in after what is there, and never while a send is not settled. A picture on its way to the Pi belongs to
// its chat, not to the component: the text waits for it also when the owner left and came back. The picture that is there
// stays until the new one is on the Pi, and the file of one that did not come stays, to be sent again. A text that another
// plugin sends (`to-coordinator.tsx`) goes the same way, beside the box.

import type { Context, EpochMs } from "@earendil-works/pi-roam/v1";
import {
	plugin,
	type SlotHandle,
	slotOf,
	useAction,
	useHeld,
	useHost,
	usePageSlot,
} from "@earendil-works/pi-roam/v1/web";
import { useEffect, useLayoutEffect, useRef } from "react";
import {
	type Chat,
	type ChatStore,
	chatStore,
	type Draft,
	type Home,
	isAfter,
	isEmpty,
	isOpen,
	type Sent,
	useChatStore,
	useOpenSends,
} from "./chat-store.ts";
import { withImage } from "./image-lines.ts";
import {
	HcImages,
	type Head,
	IMAGE_MAX,
	IMAGE_TYPES,
	type Sent as Message,
	type Outcome,
	type Row,
	TEXT_MAX,
	turnOf,
} from "./own.ts";
import { hcChatPlugin } from "./plugin.ts";
import type { HeldThread } from "./row-view.tsx";

const web = plugin(hcChatPlugin.name);

/**
 * The texts that other plugins offer for the box, the oldest first: they add one and open the chat (docs/for-plugins.md).
 * They know this slot by its name and shape alone.
 */
const OfferSlot = web.pageSlot<readonly string[]>("offer", { initial: [] });

/** What the box says of the last message of this page. One that is not settled says the rest itself (`LeftSend`). */
export type Said =
	| { readonly kind: "none" }
	| { readonly kind: "sending"; readonly id: string }
	| { readonly kind: "delivered" }
	/** The owner changes the text of a refused message. */
	| { readonly kind: "refused"; readonly outcome: Outcome }
	/** It did not go out, as the browser cannot keep its record. `from`: the earlier send that has its words, else the draft. */
	| { readonly kind: "noRoom"; readonly from: string | undefined };

/** Kept for the page's life: an answer that comes while another chat shows is not lost. */
const SaidSlot = web.pageSlot<Said>("last-send", { initial: { kind: "none" } });

/**
 * The message that the box of this page shows while the draft is empty, by its `id`: the one that it sent, or the newest
 * one that was there when the page opened the chat (`undefined`: not opened yet). One that another tab sends later never
 * comes into the box by itself: the owner can be about to type there.
 */
const ShownSlot = web.pageSlot<string | null | undefined>("shown-send", { initial: undefined });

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
	/** `id`: the upload whose file the box still has. `again`: the same file can come through another time. */
	| {
			readonly kind: "notAdded";
			readonly why: NotAdded;
			readonly id: string | undefined;
			readonly again: boolean;
	  };

/** Kept beside the draft for the page's life, as an upload goes on while another chat shows. */
const AddingSlot = web.pageSlot<Adding>("upload", { initial: { kind: "none" } });

/** The last upload that brought its picture into the draft, and the path of that picture. */
type Brought = { readonly id: string; readonly path: string };

const AddedSlot = web.pageSlot<Brought | undefined>("uploaded", { initial: undefined });

/**
 * The picture that the owner added last to a chat, for a tool that changes it (`picture-tool.ts`) and to send it again.
 * `id`: its upload. `note`: what the tool says of it; `undefined` when it is as the owner gave it.
 */
type OwnFile = { readonly id: string; readonly file: File; readonly note: string | undefined };

/** The files of the page by the address of their chat, one for each. A page slot holds no file. */
const ownFiles = new WeakMap<object, Map<string, OwnFile>>();

function filesOf(host: ReturnType<typeof useHost>): Map<string, OwnFile> {
	const files = ownFiles.get(host) ?? new Map<string, OwnFile>();
	ownFiles.set(host, files);
	return files;
}

/** Whether the picture of a chat is open in a tool (`picture-tool.ts`). */
export const InToolSlot = web.pageSlot<boolean>("in-tool", { initial: false });

/**
 * Whether only this page has what a person did to the picture of the chat of `address`: it is open in a tool, on its way
 * to the Pi, or did not come. Until it is on the Pi, the chat stays with its box, also when it has ended.
 */
export function isPictureInWork(host: ReturnType<typeof useHost>, address: string): boolean {
	const own = filesOf(host).get(address);
	const adding = slotOf(host, AddingSlot, address).read();
	const isHere = own?.note !== undefined && adding.kind !== "none" && adding.id === own.id;
	return isHere || slotOf(host, InToolSlot, address).read();
}

/** The same for a component, which draws again when it changes. */
export function usePictureInWork(address: string): boolean {
	usePageSlot(InToolSlot, address);
	usePageSlot(AddingSlot, address);
	return isPictureInWork(useHost(), address);
}

/** How long the bytes of a picture may take. */
const UPLOAD_MS = 2 * 60 * 1000;

/** The message of the chat of `address`, as the box shows it. */
export type MessageBox = {
	readonly text: string;
	/** The path of the picture beside the text. */
	readonly image: string | undefined;
	/** What a tool says of that picture, for the agent. */
	readonly note: string | undefined;
	/**
	 * Puts a picture beside the text, in place of the one there; `undefined` takes it away, also one on its way. Not while
	 * a press of Send runs, which locks the box.
	 */
	readonly setImage: (file: File | undefined) => void;
	/**
	 * Puts what a tool made of the picture in its place, also of one on its way. `note` stays with that picture. `over`:
	 * the path of the picture that was beside the text when the person opened the tool.
	 */
	readonly changeImage: (file: File, note: string, over: string | undefined) => void;
	/** Sends the picture that did not reach the Pi again, when the page still has its file. */
	readonly imageAgain: (() => void) | undefined;
	/** Whether a changed picture did not come: the message waits, or it would go with the one before the change. */
	readonly changeWaits: boolean;
	/** Whether a refused message with a picture can come back: the box has a place for one. */
	readonly takesPicture: boolean;
	/** Whether a picture is on its way to the Pi: the message waits for it. */
	readonly adding: boolean;
	/** Why the last picture did not come. */
	readonly notAdded: NotAdded | undefined;
	/** The picture that the owner added last: beside the text, on its way, or not added. Not after a reload. */
	readonly file: File | undefined;
	readonly edit: (text: string) => void;
	readonly said: Said;
	/** A held send, unlike a press of Send, leaves the box writable. */
	readonly releasing: boolean;
	/** The messages that are not settled, without the one that this page sends now. */
	readonly left: readonly LeftSend[];
	/** Whether the box has the text of a message that can have gone in: only "Send again" sends it. */
	readonly unsure: boolean;
	readonly tooLong: boolean;
	/** Whether a text of another plugin waits until the last message is settled. */
	readonly offered: boolean;
	readonly send: () => void;
	readonly hold: () => void;
	/** Changes a held message into an ordinary send once the agent rests. */
	readonly release: (sent: Sent) => void;
	readonly sendAgain: (sent: Sent) => void;
	/** Puts a refused message back into the box, after what is there. */
	readonly takeBack: (sent: Sent) => void;
	/** The owner looked, and wants the message gone. */
	readonly drop: (sent: Sent) => void;
};

/** A message that is not settled. */
export type LeftSend = {
	readonly sent: Sent;
	/** Whether the box has its text now. */
	readonly inBox: boolean;
};

/** What came of a command: one whose answer the page did not get can have reached the agent. */
export function outcomeOf(command: Promise<Outcome>): Promise<Outcome> {
	return command.catch(() => ({ result: "unconfirmed", why: "lost", reason: "" }));
}

/** Settles any unsettled send that the streamed transcript rows prove went in, without re-rendering the composer. */
export function useSettleSends(address: string, person: string, session: string, rows: readonly Row[]): void {
	const host = useHost();
	const { store, sends } = useOpenSends(person, address);
	const [said] = usePageSlot(SaidSlot, address);
	const sendingId = said.kind === "sending" ? said.id : undefined;
	useEffect(() => {
		if (sends.length === 0 || session === "") return;
		for (const sent of sends) {
			if (sent.id !== sendingId && sent.session === session && rows.some((row) => proves(row, sent))) {
				settle(host, store, address, sent, { result: "accepted", why: "bridge", reason: "" });
			}
		}
	}, [address, host, rows, sendingId, sends, session, store]);
}

/** The message box of the chat of `address` for `person`. */
export function useMessageBox(address: string, person: string, head: Head, plain: HeldThread["plain"]): MessageBox {
	const { store, chat } = useChatStore(person, address);
	const host = useHost();
	const [said] = usePageSlot(SaidSlot, address);
	const says = slotOf(host, SaidSlot, address);
	const [lastShown = chat.sends.at(-1)?.id ?? null, setShown] = usePageSlot(ShownSlot, address);
	// A draft takes its place for good: no older message comes into a box that another tab emptied.
	const shownId = isEmpty(chat.draft) ? lastShown : null;
	const offers = slotOf(host, OfferSlot, address);
	const [offer] = usePageSlot(OfferSlot, address);
	const action = useAction(plain);
	const pictures = useHeld(HcImages, {}, []);
	const images = pictures.kind === "ready" ? pictures.held : undefined;
	const upload = useAction(images);
	const [adding] = usePageSlot(AddingSlot, address);
	const adds = slotOf(host, AddingSlot, address);
	const [added] = usePageSlot(AddedSlot, address);
	const brings = slotOf(host, AddedSlot, address);
	const files = filesOf(host);
	const own = files.get(address);
	const { sending, shown, box, unsure } = boxOf(chat, said, shownId);
	const { text, image, note } = box;
	const message = withImage(box);
	// biome-ignore lint/correctness/useExhaustiveDependencies: `lastShown` can change alone
	useLayoutEffect(() => setShown(shownId), [shownId, lastShown, setShown]);
	// Another tab can have sent the text that it is about, or emptied the box.
	const isOver = isPast(said, chat);
	useLayoutEffect(() => {
		if (isOver) says.remove();
	}, [isOver, says]);
	const { showing, now, changeWith } = boxAt(host, store, address);
	/** Changes the box by the owner's hand. */
	const change = (to: (box: Draft) => Draft, ...taken: readonly Sent[]) => changeWith(store.writeDraft, to, ...taken);
	const { sends } = chat;
	const settled = !sends.some(isOpen);
	// A refusal can beat the update that shows the agent working. Do not try again on the same idle view.
	const tried = useRef<string | undefined>(undefined);
	// biome-ignore lint/correctness/useExhaustiveDependencies: a new turn permits another attempt
	useLayoutEffect(() => {
		tried.current = undefined;
	}, [head.state, head.coreTurn]);
	// biome-ignore lint/correctness/useExhaustiveDependencies: `changeWith` reads all of it anew
	useEffect(() => {
		// Read anew: an effect before this one can have changed the two.
		const open = store.read().sends.filter(isOpen);
		// At once: when a message of another tab went in, only that tab knows it. Until then its record keeps the words.
		for (const { text } of open) without(offers, text);
		if (open.length > 0 || offers.read().length === 0) return;
		changeWith(store.setDraft, (before) => ({ ...before, text: offers.read().reduce(withText, before.text) }));
		offers.remove();
	}, [offer, sends, store, offers]);
	/** Sends `what`, which `from` holds until then: the draft, or the record of an earlier send. */
	const start = (what: Draft, from: Sent | undefined, when: "now" | "hold" | "release") =>
		// Not `run`: after a drop, the message before this one can still wait for its answer.
		void action.overlap(async (ctx) => {
			const { session, turn } = head;
			const mine: Sent = {
				id: from?.held === undefined ? newId() : from.id,
				held: when === "hold" ? head.terminal : undefined,
				// Sent again, it still stands above the box: the draft can have the same words and another picture.
				released: when === "release" || from?.released,
				text: what.text,
				image: what.image,
				note: what.note,
				session,
				turn,
				at: Date.now() as EpochMs,
				outcome: null,
			};
			// Read anew: a text that another tab wrote just now stays.
			const isDraft = what !== from && isSame(store.read().draft, what);
			if (!store.send(mine, { isDraft, sent: from })) return says.set({ kind: "noRoom", from: from?.id });
			if (when === "hold") {
				showing.set(null);
				says.remove();
				return;
			}
			if (!mine.released) showing.set(mine.id);
			const outcome = await goOut(
				host,
				store,
				address,
				mine,
				plain,
				ctx,
				{ when: when === "release" ? "idle" : undefined },
				from,
			);
			const isOver = fileOf(files.get(address), adds.read(), brings.read(), store.read().draft.image) === undefined;
			if (outcome.result === "accepted" && isOver) files.delete(address);
		});
	const send = (when: "now" | "hold") => {
		const at = now();
		if (adds.read().kind === "adding" || at.sending !== undefined || at.unsure) return;
		if (isChangeLost(files.get(address), adds.read())) return;
		// The press was for what the page showed.
		if (at.box.text !== text || at.box.image !== image) return;
		adds.remove();
		start(at.shown ?? at.box, at.shown, when);
	};
	const sendAgain = (sent: Sent) => {
		const { sending: busy, box: draft, shown: kept } = now();
		if (busy !== undefined || head.commandWaits || newFor(sent) > 0 || !holds(store, sent)) return;
		// The owner can have given it another picture meanwhile, but only in the box.
		start(kept === undefined && isInDraft(draft, sent) ? draft : sent, sent, "now");
	};
	/** Whether a press of Send runs. A held message that goes out leaves the box to the owner. */
	const isLocked = () => {
		const { sending } = now();
		return sending !== undefined && sending.released !== true;
	};
	const setImage = (file: File | undefined) => {
		if (isLocked()) return;
		if (file === undefined) {
			adds.remove();
			files.delete(address);
			return change(({ text }) => ({ text }));
		}
		const last = adds.read();
		if (last.kind === "adding") adds.set({ ...last, second: true });
		else bring(file, undefined);
	};
	/** Sends `file` to the Pi, and then puts it into the draft with its `note`, in one step. Until then the draft stays. */
	const bring = (file: File, note: string | undefined) => {
		const last = adds.read();
		const type = IMAGE_TYPES.find((known) => known === file.type);
		if (type === undefined) {
			// No picture that can take the place of the one before: that one stays here.
			const kept = last.kind === "notAdded" ? last : { id: undefined, again: false };
			return adds.set({ kind: "notAdded", why: "imageKind", id: kept.id, again: kept.again });
		}
		const id = newId();
		files.set(address, { id, file, note });
		if (file.size > IMAGE_MAX) return adds.set({ kind: "notAdded", why: "imageLarge", id, again: false });
		adds.set({ kind: "adding", id, second: false });
		change((before) => ({ ...before, adding: id }));
		// Without a path the draft keeps its mark: a reload ends the upload as a failure, just before the page goes.
		const end = (path: string | undefined, why: NotAdded = "imageLost") => {
			// Taken away meanwhile, and perhaps another one is on its way now.
			const mine = adds.read();
			if (mine.kind !== "adding" || mine.id !== id) return;
			const { draft } = store.read();
			// Not to another message, when a tab sent this one without it or chose another picture.
			if (path === undefined || draft.adding !== id)
				return adds.set({ kind: "notAdded", why, id, again: why === "imageLost" });
			// First, so that the page never has the path without the file that it is of.
			brings.set({ id, path });
			store.setDraft({ text: draft.text, image: path, note: note || undefined });
			adds.set(
				mine.second ? { kind: "notAdded", why: "imageSecond", id: undefined, again: false } : { kind: "none" },
			);
		};
		void upload
			.overlap(async (ctx) => {
				const place = await images?.plain.add({ type }, ctx);
				if (place === undefined) return end(undefined);
				const signal = AbortSignal.timeout(UPLOAD_MS);
				const answer = await fetch(place.url, { method: "PUT", body: file, signal }).catch(() => undefined);
				if (answer?.ok) end(place.path);
				else end(undefined, answer?.status === 415 ? "imageKind" : "imageLost");
			})
			.then(({ kind }) => {
				if (kind === "failed") end(undefined);
			});
	};
	return {
		text,
		image,
		note,
		setImage,
		changeImage: (file, note, over) => {
			if (isLocked()) return;
			const before = files.get(address);
			// The marks of an earlier change are a part of the new picture too.
			const notes = note || before?.note || "";
			const { image } = now().box;
			const last = brings.read();
			// The person saw it, or it is the upload of this page that came through since.
			if (image === over || (last !== undefined && last.id === before?.id && last.path === image))
				return bring(file, notes);
			// Another tab changed the message, and nobody saw it here: only a press puts this one there.
			const id = newId();
			files.set(address, { id, file, note: notes });
			adds.set({ kind: "notAdded", why: "imageLost", id, again: true });
		},
		imageAgain:
			own !== undefined && adding.kind === "notAdded" && adding.again && adding.id === own.id
				? () => {
						if (!isLocked()) bring(own.file, own.note);
					}
				: undefined,
		changeWaits: isChangeLost(own, adding),
		takesPicture: adding.kind !== "adding" && besideOf(shown, box).image === undefined,
		adding: adding.kind === "adding",
		notAdded: notAddedOf(adding, box),
		file: sending !== undefined && !sending.released ? undefined : fileOf(own, adding, added, image),
		edit: (next) => {
			// An emptied box also forgets a picture that did not come, but not the work that is in a changed one.
			const last = adds.read();
			const isOver = next === "" && last.kind !== "adding" && !isChangeLost(files.get(address), last);
			if (isOver) adds.remove();
			change((before) => ({ ...before, text: next, adding: isOver ? undefined : before.adding }));
		},
		// Dropped in another tab, it is on its way for this one no more.
		said: said.kind === "sending" && sending === undefined ? { kind: "none" } : said,
		releasing: sending?.released === true,
		left: chat.sends
			.filter((sent) => sent !== sending)
			.map((sent) => ({ sent, inBox: sent === shown || (isOpen(sent) && isInDraft(box, sent)) })),
		unsure,
		tooLong: isTooLong(message),
		offered: offer.length > 0 && !settled,
		send: () => send("now"),
		hold: () => send("hold"),
		release: (sent) => {
			if (tried.current === sent.id) return;
			if (sent.session === head.session && sent.held === head.terminal && holds(store, sent)) {
				tried.current = sent.id;
				start(sent, sent, "release");
			}
		},
		sendAgain,
		takeBack: (sent) => {
			if (!holds(store, sent)) return;
			const { shown: kept, box: before } = now();
			const beside = besideOf(kept, before);
			// The page can have drawn the button before another tab added a picture.
			if (sent.image !== undefined && beside.image !== undefined) return;
			change(() => {
				const text = withText(beside.text, sent.text);
				const { image, note } = beside.image === undefined ? sent : beside;
				// The box has a place for one picture: the one that comes back, else one on its way.
				return image === undefined ? { text, adding: beside.adding } : { text, image, note };
			}, sent);
		},
		drop: (sent) => {
			if (!holds(store, sent)) return;
			if (says.read().kind === "noRoom") says.remove();
			// The words of a refused one can be a text that the owner writes anew.
			if (isOpen(sent)) leave(store, sent);
			else store.remove(sent);
		},
	};
}

/** The box of the chat of `address`, to read and to change at one moment. */
function boxAt(host: ReturnType<typeof useHost>, store: ChatStore, address: string) {
	const says = slotOf(host, SaidSlot, address);
	const showing = slotOf(host, ShownSlot, address);
	/** The box as it is at this moment: another view or another tab can have changed it since the page drew it. */
	const now = () => boxOf(store.read(), says.read(), showing.read() ?? null);
	/**
	 * Changes the box with `set`. A refused message in it is the draft from then on, and so is `taken`. Answers `false` when
	 * `set` does: then nothing changed.
	 */
	const changeWith = (
		set: ChatStore["setDraft"] | ((draft: Draft, ...from: readonly Sent[]) => boolean),
		to: (box: Draft) => Draft,
		...taken: readonly Sent[]
	): boolean => {
		const { shown, box: before } = now();
		const refused = shown?.outcome?.result === "refused" ? shown.outcome : undefined;
		const from = shown !== undefined && refused !== undefined ? [shown, ...taken] : taken;
		if (set(to(before), ...from) === false) return false;
		if (refused !== undefined) says.set({ kind: "refused", outcome: refused });
		else if (says.read().kind === "noRoom") says.remove();
		showing.set(null);
		return true;
	};
	return { showing, now, changeWith };
}

/**
 * What came of a text for a box. `put`: it stands there alone. `added`: below what was there. `there`: it stood there
 * already. The others did not put it in. `unsettled`: a message is on its way or not known. `noRoom`: the browser cannot keep
 * it. `otherTerminal`: the box has a text for a newer terminal with this address.
 */
export type Added = "put" | "added" | "there" | "unsettled" | "noRoom" | "otherTerminal";

/**
 * Puts `text` into the box of the chat of `address` as a paragraph of its own, for the terminal `home`, also when no page
 * shows that chat.
 */
export function addToBox(
	host: ReturnType<typeof useHost>,
	person: string,
	address: string,
	home: Home,
	text: string,
): Added {
	const store = chatStore(host, person, address);
	const kept = isBlank(store.read()) ? undefined : store.home();
	if (kept !== undefined && kept.terminal !== home.terminal) {
		if (!isAfter(home, kept)) return "otherTerminal";
		// What `KeptFor` does when this chat shows.
		store.setAside(home);
	}
	if (store.read().sends.some(isOpen)) return "unsettled";
	const { now, changeWith } = boxAt(host, store, address);
	const before = now().box.text;
	const after = withText(before, text.trim());
	if (after === before) return "there";
	// The list can lack the name of the agent for a moment.
	const noted = kept?.terminal === home.terminal && kept.name !== "" ? kept : home;
	const keep = (draft: Draft, ...from: readonly Sent[]) => store.keepDraft(draft, noted, ...from);
	if (!changeWith(keep, (box) => ({ ...box, text: after }))) return "noRoom";
	return before.trim() === "" ? "put" : "added";
}

/** Whether `message` has more bytes than the bridge takes. */
export function isTooLong(message: string): boolean {
	return message.length > TEXT_MAX / 4 && new TextEncoder().encode(message).length > TEXT_MAX;
}

/**
 * Sends `mine`, whose record is stored, and takes over what came of it. `only`: what must hold as it goes in. `from`: the
 * earlier send that it was made from.
 */
async function goOut(
	host: ReturnType<typeof useHost>,
	store: ChatStore,
	address: string,
	mine: Sent,
	plain: HeldThread["plain"],
	ctx: Context,
	only: Pick<Message, "when" | "to">,
	from?: Sent,
): Promise<Outcome> {
	slotOf(host, SaidSlot, address).set({ kind: "sending", id: mine.id });
	const outcome = await outcomeOf(plain.send({ session: mine.session, text: withImage(mine), ...only }, ctx));
	settle(host, store, address, mine, outcome, from);
	return outcome;
}

/**
 * Sends `text` to a coordinator, exactly as it is, as a message that never was in the box: what the owner types there
 * meanwhile stays. One that is not known keeps its record above the box. A refused one leaves none, as its text still
 * stands where it came from.
 * `undefined`: the browser had no room for the record, and nothing went. The chat of `address` must be blank (`isBlank`).
 */
export async function sendBeside(
	host: ReturnType<typeof useHost>,
	person: string,
	address: string,
	home: Home,
	{ session, turn }: Head,
	text: string,
	plain: HeldThread["plain"],
	ctx: Context,
): Promise<Outcome | undefined> {
	const store = chatStore(host, person, address);
	const mine: Sent = { id: newId(), released: true, text, session, turn, at: Date.now() as EpochMs, outcome: null };
	// No chat has to be on the page that could note it.
	store.setHome(home);
	if (!store.send(mine, { isDraft: false, sent: undefined })) return undefined;
	const outcome = await goOut(host, store, address, mine, plain, ctx, { to: "coordinator" });
	if (outcome.result === "refused") store.remove(mine);
	return outcome;
}

/** What the box of a page shows of `chat`. */
function boxOf(chat: Chat, said: Said, shownId: string | null) {
	const { draft, sends } = chat;
	/** The message that this page sends now. */
	const sending = said.kind === "sending" ? sends.find(({ id }) => id === said.id) : undefined;
	/** The message in the box, in place of the draft. */
	const last = sending ?? (isEmpty(draft) ? sends.find(({ id }) => id === shownId) : undefined);
	const shown = last?.held === undefined && !last?.released ? last : undefined;
	const box: Draft = shown === undefined ? draft : { text: shown.text, image: shown.image, note: shown.note };
	return {
		sending,
		shown,
		box,
		unsure: sends.some((sent) => sent !== sending && isOpen(sent) && isSameText(box, sent)),
	};
}

/** Whether `said` is about words that `chat` has no more. */
function isPast(said: Said, { draft, sends }: Chat): boolean {
	switch (said.kind) {
		case "refused":
			return isEmpty(draft);
		case "noRoom":
			return said.from === undefined ? isEmpty(draft) : !sends.some(({ id }) => id === said.from);
		default:
			return false;
	}
}

/** What a message comes back to: not the text of one that can have gone in, as that one keeps its own record. */
function besideOf(shown: Sent | undefined, box: Draft): Draft {
	return shown !== undefined && isOpen(shown) ? { text: "" } : box;
}

/** Whether `sent` still has its record: another tab can have settled, dropped or taken it. */
function holds(store: ChatStore, sent: Sent): boolean {
	return store.read().sends.some(({ id, held }) => id === sent.id && held === sent.held);
}

/** How long a message without an answer counts as new: the Pi tells the other tabs of it only once it has it. */
const NEW_MS = 5000;

/** How many milliseconds `sent` is still new, so that it can be on its way from another tab; 0 when it is not. */
export function newFor({ at, outcome, held }: Sent): number {
	const left = held === undefined && outcome === null ? at + NEW_MS - Date.now() : 0;
	// More than that: the clock was set back.
	return left > 0 && left <= NEW_MS ? left : 0;
}

/** Whether `draft` would send the words of `sent` once more, or, where both have none, its picture. */
function isSameText(draft: Draft, sent: Sent): boolean {
	const text = draft.text.trim();
	return text === sent.text.trim() && (text !== "" || draft.image === sent.image);
}

/** Whether `draft` is the message `sent` itself. One that went out by itself never came from this draft. */
function isInDraft(draft: Draft, sent: Sent): boolean {
	return !sent.released && isSameText(draft, sent);
}

/** Whether `draft` is exactly `message`, its picture too: each path has one note. */
function isSame(draft: Draft, message: Draft | Sent): boolean {
	return draft.text === message.text && draft.image === message.image;
}

/** Random, not counted: an apply starts a counter again, and each tab has its own. `randomUUID` needs https. */
function newId(): string {
	return crypto.getRandomValues(new Uint32Array(4)).join("-");
}

/** Why the newest picture is not with the message, if one is not. */
function notAddedOf(adding: Adding, draft: Draft): NotAdded | undefined {
	switch (adding.kind) {
		case "none":
			return draft.adding === undefined ? undefined : "imageLeft";
		case "adding":
			return adding.second ? "imageSecond" : undefined;
		case "notAdded":
			return adding.why;
	}
}

/** The file of `own`, as long as the box is about it: another view or tab can have changed the draft. */
function fileOf(
	own: OwnFile | undefined,
	adding: Adding,
	added: Brought | undefined,
	image: string | undefined,
): File | undefined {
	if (own === undefined) return undefined;
	const isNewest = adding.kind !== "none" && adding.id === own.id;
	const isThere = added?.id === own.id && added.path === image;
	return isNewest || isThere ? own.file : undefined;
}

/** Whether `own` is a changed picture that did not come. */
function isChangeLost(own: OwnFile | undefined, adding: Adding): boolean {
	return own?.note !== undefined && adding.kind === "notAdded" && adding.id === own.id;
}

/** The text `before` with `text` as a paragraph of its own after it, one time. */
export function withText(before: string, text: string): string {
	const start = before.trimEnd();
	if (text === "") return before;
	if (start === "") return text;
	return start === text || start.endsWith(`\n\n${text}`) ? before : `${start}\n\n${text}`;
}

/** Takes the texts that the message `sent` had out of the waiting ones: it went in, and they would go a second time. */
function without(offers: SlotHandle<readonly string[]>, sent: string): void {
	const message = sent.trim();
	const waiting = offers.read();
	const others = waiting.filter((text) => withText(message, text) !== message);
	if (others.length < waiting.length) offers.set(others);
}

/**
 * Takes `outcome` of `mine`. It changes only the record of that message: one that the owner dropped meanwhile stays gone.
 */
function settle(
	host: ReturnType<typeof useHost>,
	store: ChatStore,
	address: string,
	mine: Sent,
	outcome: Outcome,
	from?: Sent,
): void {
	const isKept = holds(store, mine);
	if (outcome.result === "accepted") {
		// Also after a drop: a text that went in does not go a second time.
		without(slotOf(host, OfferSlot, address), mine.text);
		if (isKept) leave(store, mine);
	} else if (isKept) {
		// Only this refusal proves that a new turn beat the release and no text went in.
		if (from?.held !== undefined && outcome.result === "refused" && outcome.why === "other_turn") store.put(from);
		else store.put({ ...mine, outcome });
	}
	const says = slotOf(host, SaidSlot, address);
	const said = says.read();
	const isShown = slotOf(host, ShownSlot, address).read() === mine.id;
	// Of a newer message of this page, the older one says nothing.
	if (said.kind === "sending" ? said.id !== mine.id : !isShown || !isKept) return;
	says.set({ kind: outcome.result === "accepted" ? "delivered" : "none" });
}

/** Takes `sent` away, and a draft that is exactly this message. Each other draft stays whole. */
function leave(store: ChatStore, sent: Sent): void {
	store.remove(sent);
	if (sent.released) return;
	const { draft } = store.read();
	if (draft.adding === undefined && isSame(draft, sent)) store.setDraft({ text: "" });
}

/** Whether `chat` holds nothing of the owner: no draft, and no message that is not settled. */
export function isBlank({ draft, sends }: Chat): boolean {
	return isEmpty(draft) && sends.length === 0;
}

/** Drops all of the chat of `address`: the draft, each message, a picture on its way and what came of the last send. */
export function dropChat(host: ReturnType<typeof useHost>, person: string, address: string): void {
	const store = chatStore(host, person, address);
	slotOf(host, AddingSlot, address).remove();
	filesOf(host).delete(address);
	slotOf(host, SaidSlot, address).remove();
	for (const sent of store.read().sends) store.remove(sent);
	store.setDraft({ text: "" });
}

/** What goes with `chat`: the draft and each message as they would go out, and the number of pictures. */
export function partsOf({ draft, sends }: Chat): { readonly texts: readonly string[]; readonly pictures: number } {
	const paths = new Set([draft, ...sends].map(({ image }) => image).filter((path) => path !== undefined));
	const others = sends.filter((sent) => !isSame(draft, sent));
	return {
		texts: [draft, ...others].map(withImage).filter((text) => text.trim() !== ""),
		pictures: paths.size + (draft.adding === undefined ? 0 : 1),
	};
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
		item.text.trim() === withImage(sent).trim()
	);
}
