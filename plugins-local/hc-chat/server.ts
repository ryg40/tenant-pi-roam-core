// The server side: the inbox, the threads with the commands to their agents, and the timelines, for owners only. A thread is one object
// for all pages that show it, so it has one child program; the object ends with its last page.

import {
	type Context,
	defineFacet,
	type FacetHost,
	method,
	nullable,
	type OrderedValueObserver,
	type OrderedValueOp,
	obj,
	ordered,
	type PiRoamPrincipal,
	str,
} from "@earendil-works/pi-roam/v1";
import { admitOwner } from "@earendil-works/pi-roam/v1/server";
import { Commands } from "./commands.ts";
import { Follower, UNREAD } from "./follow.ts";
import { serveImages } from "./images.ts";
import { followInbox, type Waker } from "./inbox.ts";
import {
	Address,
	type ChangeTime,
	HcInbox,
	HcThread,
	HcTimeline,
	HcTimes,
	Head,
	type Inbox,
	Outcome,
	RequestAnswer,
	Row,
	Sent,
	Stopped,
	Timeline,
} from "./own.ts";
import { hcChatPlugin } from "./plugin.ts";
import { Thread } from "./thread.ts";
import { followTimeline, UNREAD as UNREAD_TIMELINE } from "./timeline.ts";

/** The rows of a thread that a page gets at first, and with each `more`. */
const PAGE = 60;

/** One thread for all its pages. It lives while one of them holds it. */
const FollowedThread = hcChatPlugin.local("followed-thread", {
	version: 1,
	params: { address: Address },
	members: {
		head: Head,
		rows: ordered(Row, { key: ["key"], order: ["n"], direction: "desc" }),
		body: method(obj({ key: str() }), nullable(str())),
		again: method(),
	},
});

/** The timeline of one terminal for all its pages. It lives while one of them holds it. */
const FollowedTimeline = hcChatPlugin.local("followed-timeline", {
	version: 1,
	params: { address: Address },
	members: { timeline: Timeline },
});

/**
 * The commands of the owners, for as long as the server runs. They are not in the thread: an object ends only after its
 * open calls, and the next page would wait for that.
 */
const Desk = hcChatPlugin.local("desk", {
	version: 1,
	params: {},
	members: {
		send: method(obj({ address: Address, sent: Sent }), Outcome),
		stop: method(obj({ address: Address, stopped: Stopped }), Outcome),
		answer: method(obj({ address: Address, answer: RequestAnswer }), Outcome),
	},
});

/** The answer to a command for a terminal that no page shows. */
const NOT_LIVE: Outcome = { result: "refused", why: "not_live", reason: "" };

export default defineFacet((host: FacetHost<PiRoamPrincipal>) => {
	serveImages(host);
	/** The times of the last list that any page had read, and who shows them. */
	let times: ChangeTime[] = [];
	const clocks = new Set<(now: ChangeTime[]) => void>();
	const showTimes = (now: ChangeTime[]) => {
		times = now;
		for (const clock of clocks) clock(now);
	};
	host.serve(
		HcTimes,
		(_params, _principal, _admitted, self) => {
			const shown = self.writable<ChangeTime[]>(times);
			self.onLive((ctx) => {
				const clock = (now: ChangeTime[]) => shown.set(now);
				clock(times);
				clocks.add(clock);
				ctx.abortSignal?.addEventListener("abort", () => clocks.delete(clock), { once: true });
			});
			return { times: self.derive([shown], ([now]) => now) };
		},
		{ admit: admitOwner },
	);
	host.serve(
		HcInbox,
		(_params, _principal, _admitted, self) => {
			const inbox = self.writable<Inbox>({ kind: "reading" });
			const waker: Waker = { wake: undefined };
			self.onLive((ctx) => followInbox((now) => inbox.set(now), showTimes, waker, ctx));
			return {
				inbox: self.derive([inbox], ([now]) => now),
				again: async () => {
					waker.wake?.();
					return null;
				},
			};
		},
		{ admit: admitOwner },
	);
	/** The commands of the last thread of each terminal, while it is shown or one of them waits. */
	const desks = new Map<string, Commands>();
	host.serve(Desk, () => ({
		send: async ({ address, sent }) => (await desks.get(address)?.send(sent.session, sent.text)) ?? NOT_LIVE,
		stop: async ({ address, stopped }) => (await desks.get(address)?.stop(stopped)) ?? NOT_LIVE,
		answer: async ({ address, answer }) => (await desks.get(address)?.answer(answer)) ?? NOT_LIVE,
	}));
	host.serve(FollowedThread, ({ address }, self) => {
		const earlier = desks.get(address);
		const head = self.writable<Head>({ ...UNREAD, commandWaits: earlier?.waits ?? false });
		/** Another object for each start of the thread. */
		const started = self.writable({});
		const readers = new Set<OrderedValueObserver<Row>>();
		const change = (part: Partial<Head>) => head.set({ ...head.value, ...part });
		const thread: Thread = new Thread({
			head: change,
			rows: (made) => {
				// A page's list that is empty takes every row that comes. A new start gives it a first page instead.
				if (made.kind === "start") return started.set({});
				const ops: OrderedValueOp<Row>[] =
					made.kind === "again" ? [["r", thread.rows]] : [["p", [], made.at, made.removed, made.rows]];
				for (const reader of readers)
					reader.advance({ kind: "value", value: thread.rows, ops, retired: false }, live);
			},
		});
		let over = false;
		const commands: Commands = new Commands(
			() => thread.now,
			(commandWaits) => {
				// A command can end after the last page closed: then nobody reads the head, and it takes no change.
				if (!over) change({ commandWaits });
			},
			earlier?.waits ? earlier : undefined,
		);
		const follower = new Follower({ address, thread, commands, head: change });
		let live: Context;
		self.onLive(async (ctx) => {
			live = ctx;
			desks.set(address, commands);
			await follower.run(ctx);
			over = true;
			void commands.settled().then(() => {
				if (desks.get(address) === commands) desks.delete(address);
			});
		});
		return {
			head: self.derive([head], ([now]) => now),
			rows: self.ordered(
				started,
				async (_start, reader: OrderedValueObserver<Row>) => {
					readers.add(reader);
					return { value: thread.rows, detach: () => void readers.delete(reader) };
				},
				{ project: (row: Row) => row },
			),
			body: async ({ key }) => thread.body(key),
			again: async () => {
				follower.again(live);
				return null;
			},
		};
	});
	host.serve(
		HcThread,
		({ address }, _principal, _admitted, self) => {
			const thread = self.get(FollowedThread, { address });
			const desk = self.get(Desk, {});
			const list = self.list("rows", thread.rows, { first: PAGE });
			return {
				head: thread.head,
				list: list.value,
				more: (ctx) => list.more(ctx),
				body: (args, ctx) => thread.body(args, ctx),
				again: (ctx) => thread.again(ctx),
				send: (sent, ctx) => desk.send({ address, sent }, ctx),
				stop: (stopped, ctx) => desk.stop({ address, stopped }, ctx),
				answer: (answer, ctx) => desk.answer({ address, answer }, ctx),
			};
		},
		{ admit: admitOwner },
	);
	host.serve(FollowedTimeline, ({ address }, self) => {
		const timeline = self.writable<Timeline>(UNREAD_TIMELINE);
		self.onLive((ctx) => followTimeline(address, (now) => timeline.set(now), ctx));
		return { timeline: self.derive([timeline], ([now]) => now) };
	});
	host.serve(
		HcTimeline,
		({ address }, _principal, _admitted, self) => ({ timeline: self.get(FollowedTimeline, { address }).timeline }),
		{ admit: admitOwner },
	);
});
