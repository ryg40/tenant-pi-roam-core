// Where the chats of the phone come from: the local objects of `tenant.hc-chat` that its own page reads, and no other.

import {
	type Context,
	type Ctx,
	type FacetHost,
	listOf,
	method,
	type PiRoamPrincipal,
} from "@earendil-works/pi-roam/v1";
import type { DeskClock } from "./delivery.ts";
import { abortable, DialogThread, GET_OPTS, retryWatch, type ThreadEvent, watchThread, withRef } from "./dialogs.ts";
import {
	HcChatDesk,
	HcChatFollowedList,
	type HcChatInbox,
	HcChatInbox as HcChatInboxSchema,
	type HcChatListed,
	HcChatListed as HcChatListedSchema,
	type HcChatListMeta,
	HcChatListMeta as HcChatListMetaSchema,
	type HcChatOutcome,
} from "./joints.ts";
import { phoneDeskPlugin } from "./plugin.ts";

const LIST_SCOPE = { scope: "inbox" } as const;

/** Exposes the ordered `agents` of the list of `tenant.hc-chat` as a value to watch. */
const ChatList = phoneDeskPlugin.local("chat-list", {
	version: 1,
	params: {},
	members: {
		meta: HcChatListMetaSchema,
		agents: listOf(HcChatListedSchema),
		inbox: HcChatInboxSchema,
		again: method(),
	},
});

export type ListSnap = {
	readonly meta: HcChatListMeta;
	readonly agents: readonly HcChatListed[];
	readonly inbox: HcChatInbox;
};
export type ListEvent = { readonly kind: "snap"; readonly snap: ListSnap } | { readonly kind: "unavailable" | "drop" };

/** What `PhoneChats` takes from `tenant.hc-chat`. */
export type ChatSource = {
	followList(onEvent: (event: ListEvent) => void, signal: AbortSignal, ctx: Ctx): Promise<void>;
	followThread(address: string, onEvent: (event: ThreadEvent) => void, signal: AbortSignal, ctx: Ctx): Promise<void>;
	send(address: string, session: string, text: string, ctx: Ctx): Promise<HcChatOutcome>;
	stop(
		address: string,
		stopped: { readonly session: string; readonly turn: number; readonly coreTurn: number | null },
		ctx: Ctx,
	): Promise<HcChatOutcome>;
};

/** Serves the object that the list is read through. */
export function serveChatList(host: FacetHost<PiRoamPrincipal>): void {
	host.serve(ChatList, (_params, self) => {
		const list = self.get(HcChatFollowedList, LIST_SCOPE);
		return {
			meta: list.meta,
			agents: self.list("agents", list.agents).value,
			inbox: list.inbox,
			again: (ctx) => list.again(ctx),
		};
	});
}

/** The chats of `tenant.hc-chat` on this server. */
export const createChatSource = (clock: DeskClock): ChatSource => ({
	followList: (onEvent, signal, ctx) =>
		retryWatch(
			clock,
			signal,
			() => abortable(ctx.get(ChatList, {}, GET_OPTS), signal, (ref) => ref.release()),
			(ref) => watchList(ref, signal, ctx, (snap) => onEvent({ kind: "snap", snap })),
			(kind) => onEvent({ kind: kind === "absent" ? "unavailable" : "drop" }),
		),
	followThread: (address, onEvent, signal, ctx) =>
		retryWatch(
			clock,
			signal,
			() => abortable(ctx.get(DialogThread, { address }, GET_OPTS), signal, (ref) => ref.release()),
			(ref) => watchThread(ref, ctx, (snap) => onEvent({ kind: "snap", snap })),
			(kind) => onEvent({ kind: kind === "absent" ? "unavailable" : "drop" }),
		),
	send: (address, session, text, ctx) =>
		withRef(ctx.get(HcChatDesk, {}, GET_OPTS), (desk) => desk.send({ address, sent: { session, text } }, ctx)),
	stop: (address, stopped, ctx) =>
		withRef(ctx.get(HcChatDesk, {}, GET_OPTS), (desk) => desk.stop({ address, stopped }, ctx)),
});

type ListRef = Awaited<ReturnType<typeof listRef>>;
const listRef = (ctx: Ctx) => ctx.get(ChatList, {}, GET_OPTS);

/** Gives each state of the list until `signal` aborts. Throws when the watch ends. */
async function watchList(
	ref: ListRef,
	signal: AbortSignal,
	ctx: Context,
	onSnap: (snap: ListSnap) => void,
): Promise<void> {
	const stops: (() => Promise<unknown>)[] = [];
	const over = Promise.withResolvers<void>();
	const onAbort = () => over.resolve();
	signal.addEventListener("abort", onAbort, { once: true });
	const end = () => over.reject(new Error("the watch of the chat list ended"));
	try {
		const meta = await ref.meta.watch(ctx);
		stops.push(() => meta.stop());
		const agents = await ref.agents.watch(ctx);
		stops.push(() => agents.stop());
		const inbox = await ref.inbox.watch(ctx);
		stops.push(() => inbox.stop());
		let snap: ListSnap = { meta: meta.value, agents: agents.value.rows, inbox: inbox.value };
		const show = (part: Partial<ListSnap>) => {
			snap = { ...snap, ...part };
			if (!signal.aborted) onSnap(snap);
		};
		show({});
		meta.start(async (call) => (call.kind === "value" ? show({ meta: call.value }) : end()));
		agents.start(async (call) => (call.kind === "value" ? show({ agents: call.value.rows }) : end()));
		inbox.start(async (call) => (call.kind === "value" ? show({ inbox: call.value }) : end()));
		await over.promise;
	} finally {
		signal.removeEventListener("abort", onAbort);
		await Promise.allSettled(stops.map((stop) => stop()));
	}
}
