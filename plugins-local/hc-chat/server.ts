// The server side: the inbox, the threads with the commands to their agents, and the timelines, for owners only. A thread
// is one object for all pages that show it, so it has one child program; the object ends with its last page. The inbox
// serves both the legacy `HcInbox` (for plugins such as `todos`) and the diffed `HcList` (sending only changed
// entries, carrying coordinator links and open questions, and answering an open question via the thread's own checks).

import {
	type Context,
	type Ctx,
	defineFacet,
	type FacetHost,
	type FollowObserver,
	method,
	nullable,
	type OrderedValueObserver,
	type OrderedValueOp,
	obj,
	ordered,
	type PiRoamPrincipal,
	type Reference,
	sortedSplices,
	str,
	until,
	withAbortSignal,
} from "@earendil-works/pi-roam/v1";
import { admitOwner } from "@earendil-works/pi-roam/v1/server";
import { Commands } from "./commands.ts";
import { Follower, UNREAD } from "./follow.ts";
import { serveImages } from "./images.ts";
import { followInbox, readTerminals, sameTimes, type Waker } from "./inbox.ts";
import {
	Address,
	type ChangeTime,
	HcInbox,
	HcList,
	HcTerminals,
	HcThread,
	HcTimeline,
	HcTimes,
	type Head,
	Inbox,
	type InboxAnswer,
	type ListedAgent,
	ListedAgentOrder,
	ListMeta,
	LiveHead,
	Outcome,
	RequestAnswer,
	Row,
	Sent,
	Stopped,
	Timeline,
} from "./own.ts";
import { hcChatPlugin } from "./plugin.ts";
import { originHere, serveServrAddress } from "./servr-address.ts";
import { History, Thread } from "./thread.ts";
import { followTimeline, UNREAD as UNREAD_TIMELINE } from "./timeline.ts";

/** The rows of a thread that a page gets at first, and with each `more`. */
const PAGE = 60;

/** How long an in-place inbox answer waits for the terminal's stream to reach `live`. */
const INBOX_ANSWER_CONNECT_MS = 12_000;

/**
 * One shared inbox follower for `HcList` and `HcInbox`. Carries one parameter so Chord gives it reference lifetime
 * rather than host lifetime: it polls `hc` only while at least one page holds `HcList` or `HcInbox`.
 */
const FollowedList = hcChatPlugin.local("followed-list", {
	version: 2,
	params: { scope: str() },
	members: {
		meta: ListMeta,
		agents: ListedAgentOrder,
		inbox: Inbox,
		again: method(),
	},
});

const LIST_SCOPE = { scope: "inbox" } as const;

/** One thread for all its pages. It lives while one of them holds it. */
const FollowedThread = hcChatPlugin.local("followed-thread", {
	version: 3,
	params: { address: Address },
	members: {
		head: LiveHead,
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
	version: 3,
	params: {},
	members: {
		send: method(obj({ address: Address, sent: Sent }), Outcome),
		stop: method(obj({ address: Address, stopped: Stopped }), Outcome),
		answer: method(obj({ address: Address, answer: RequestAnswer }), Outcome),
	},
});

/** The answer to a command for a terminal that no page shows. */
const NOT_LIVE: Outcome = { result: "refused", why: "not_live", reason: "" };

const refused = (why: Extract<Outcome, { result: "refused" }>["why"]): Outcome => ({
	result: "refused",
	why,
	reason: "",
});

const answerKey = (address: string, session: string, request: string, digest: string) =>
	`${address}\0${session}\0${request}\0${digest}`;

export default defineFacet((host: FacetHost<PiRoamPrincipal>) => {
	serveImages(host);
	serveServrAddress(host, originHere);
	/** The times of the last list that any page had read, and who shows them. */
	let times: ChangeTime[] = [];
	const clocks = new Set<(now: ChangeTime[]) => void>();
	const showTimes = (now: ChangeTime[]) => {
		if (sameTimes(times, now)) return;
		times = now;
		for (const clock of clocks) clock(now);
	};
	/** Latest live listed agents by address, for verifying in-place inbox answers before starting a stream. */
	const currentRows = new Map<string, ListedAgent>();
	/** Addresses currently running an in-place inbox answer (prevents concurrent answers). */
	const answering = new Set<string>();
	/** Questions already dispatched from the inbox and not refused (pruned once absent from the list). */
	const alreadyAnswered = new Set<string>();
	const listWaker: Waker = { wake: undefined, pending: false };
	/** Wakes the follower only when idle between reads; a page's `again` during an active read does nothing. */
	const wakeIfWaiting = () => {
		listWaker.wake?.();
	};
	/** Wakes the follower after an inbox answer outcome, queueing one read if a read already runs. */
	const wakeAfterAnswer = () => {
		if (listWaker.wake !== undefined) listWaker.wake();
		else listWaker.pending = true;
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
	host.serve(FollowedList, (_params, self) => {
		const meta = self.writable<ListMeta>({ kind: "reading" });
		const inbox = self.writable<Inbox>({ kind: "reading" });
		let rows: ListedAgent[] = [];
		const readers = new Set<FollowObserver<ListedAgent[]>>();
		let live: Context;
		self.onLive(async (ctx) => {
			live = ctx;
			try {
				await followInbox(
					(update) => {
						if (update.kind === "failed") {
							const prevMeta = meta.value;
							meta.set(
								prevMeta.kind === "list"
									? { ...prevMeta, problem: update.problem }
									: { kind: "failed", problem: update.problem },
							);
							const prevInbox = inbox.value;
							inbox.set(
								prevInbox.kind === "list"
									? { ...prevInbox, problem: update.problem }
									: { kind: "failed", problem: update.problem },
							);
							return;
						}
						const ops = sortedSplices(rows, update.rows, ListedAgentOrder);
						rows = update.rows;
						currentRows.clear();
						const openKeys = new Set<string>();
						for (const row of rows) {
							currentRows.set(row.address, row);
							if (row.question !== null) {
								openKeys.add(
									answerKey(row.address, row.question.session, row.question.id, row.question.digest),
								);
							}
						}
						for (const key of alreadyAnswered) if (!openKeys.has(key)) alreadyAnswered.delete(key);
						if (ops.length > 0) {
							for (const reader of readers)
								reader.advance({ kind: "value", value: rows, ops, retired: false }, live);
						}
						meta.set({ kind: "list", at: update.at, count: rows.length, problem: null });
						inbox.set({ kind: "list", at: update.at, agents: update.agents, problem: null });
						showTimes(update.times);
					},
					listWaker,
					ctx,
				);
			} finally {
				currentRows.clear();
				alreadyAnswered.clear();
				listWaker.pending = false;
			}
		});
		return {
			meta: self.derive([meta], ([now]) => now),
			agents: self.ordered(async (reader: FollowObserver<ListedAgent[]>) => {
				readers.add(reader);
				return { value: rows, detach: () => void readers.delete(reader) };
			}),
			inbox: self.derive([inbox], ([now]) => now),
			again: async () => {
				wakeIfWaiting();
				return null;
			},
		};
	});
	host.serve(
		HcInbox,
		(_params, _principal, _admitted, self) => {
			const followed = self.get(FollowedList, LIST_SCOPE);
			return {
				inbox: followed.inbox,
				again: (ctx) => followed.again(ctx),
			};
		},
		{ admit: admitOwner },
	);
	host.serve(HcTerminals, () => ({ read: (_args, ctx) => readTerminals(ctx) }), { admit: admitOwner });
	/** The commands of the last thread of each terminal, while it is shown or one of them waits. */
	const desks = new Map<string, Commands>();
	host.serve(Desk, () => ({
		send: async ({ address, sent }) => (await desks.get(address)?.send(sent)) ?? NOT_LIVE,
		stop: async ({ address, stopped }) => (await desks.get(address)?.stop(stopped)) ?? NOT_LIVE,
		answer: async ({ address, answer }) => (await desks.get(address)?.answer(answer)) ?? NOT_LIVE,
	}));
	/**
	 * Answers an open question shown on an inbox row without holding a stream per row: verifies the listed question key and
	 * one-time guard first, then opens (or reuses) `FollowedThread` for that single terminal, verifies session, non-guess,
	 * request id and digest on the live stream, and dispatches through `Desk`.
	 */
	async function answerFromInbox(
		args: InboxAnswer,
		desk: Reference<typeof Desk>,
		ctx: Ctx<PiRoamPrincipal>,
	): Promise<Outcome> {
		const matchesInbox = () => {
			const listed = currentRows.get(args.address);
			const q = listed?.question;
			return (
				q !== null &&
				q !== undefined &&
				q.id === args.request &&
				q.session === args.session &&
				q.digest === args.digest &&
				args.decision === "accept"
			);
		};
		const finish = (outcome: Outcome): Outcome => {
			if (
				outcome.result === "accepted" ||
				(outcome.result === "refused" && (outcome.why === "gone" || outcome.why === "other_session"))
			) {
				wakeAfterAnswer();
			}
			return outcome;
		};
		if (!matchesInbox()) return finish(refused("gone"));
		const key = answerKey(args.address, args.session, args.request, args.digest);
		if (answering.has(args.address) || desks.get(args.address)?.waits) return refused("waits");
		if (alreadyAnswered.has(key)) return finish(refused("gone"));
		answering.add(args.address);
		try {
			const thread = await ctx.get(FollowedThread, { address: args.address });
			const late = AbortSignal.timeout(INBOX_ANSWER_CONNECT_MS);
			const signal = ctx.abortSignal === undefined ? late : AbortSignal.any([ctx.abortSignal, late]);
			let head: LiveHead;
			try {
				head = await until(thread.head, (now) => now.link !== "connecting", withAbortSignal(signal, ctx));
			} catch {
				return refused("not_live");
			}
			if (head.link !== "live") return refused("not_live");
			if (head.guessed) return refused("guessed");
			if (head.session !== args.session) return finish(refused("other_session"));
			const liveReq = head.requests.find(
				(each) => each.id === args.request && each.digest === args.digest && each.decisions.includes(args.decision),
			);
			if (liveReq === undefined || !matchesInbox() || alreadyAnswered.has(key)) return finish(refused("gone"));
			if (desks.get(args.address)?.waits) return refused("waits");
			const outcome = await desk.answer(
				{
					address: args.address,
					answer: {
						session: args.session,
						request: liveReq.id,
						rev: liveReq.rev,
						decision: args.decision,
						answers: args.answers,
					},
				},
				ctx,
			);
			if (outcome.result !== "refused") alreadyAnswered.add(key);
			return finish(outcome);
		} finally {
			answering.delete(args.address);
		}
	}
	host.serve(
		HcList,
		(_params, _principal, _admitted, self) => {
			const followed = self.get(FollowedList, LIST_SCOPE);
			const desk = self.get(Desk, {});
			return {
				meta: followed.meta,
				agents: self.list("agents", followed.agents).value,
				again: (ctx) => followed.again(ctx),
				answer: (args, ctx) => answerFromInbox(args, desk, ctx),
			};
		},
		{ admit: admitOwner },
	);
	// Private to the chat page. The live thread shared with phone-desk carries neither old rows nor commands for them.
	const histories = new Map<string, History>();
	host.serve(FollowedThread, ({ address }, self) => {
		const earlier = desks.get(address);
		const head = self.writable<Head>({ ...UNREAD, commandWaits: earlier?.waits ?? false });
		/** Another object for each start of the thread. */
		const started = self.writable({});
		const readers = new Set<OrderedValueObserver<Row>>();
		const change = (part: Partial<Head>) => {
			const next = { ...head.value, ...part };
			if (next.terminal !== head.value.terminal || part.hasParent === false) histories.delete(address);
			if (part.hasParent && !histories.has(address)) histories.set(address, new History(address, next.terminal));
			head.set(next);
		};
		const thread: Thread = new Thread({
			head: change,
			rows: (made) => {
				// A page's list that is empty takes every row that comes. A new start gives it a first page instead.
				if (made.kind === "start") return started.set({});
				const ops: OrderedValueOp<Row>[] =
					made.kind === "again"
						? [["r", thread.rows]]
						: made.splices.map(({ at, removed, rows }) => ["p", [], at, removed, rows] as const);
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
			try {
				await follower.run(ctx);
			} finally {
				if (desks.get(address) === commands) histories.delete(address);
			}
			over = true;
			void commands.settled().then(() => {
				if (desks.get(address) === commands) desks.delete(address);
			});
		});
		return {
			head: self.derive([head], ([{ hasParent: _private, ...now }]) => now),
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
				head: self.derive([thread.head], ([now]) => ({
					...now,
					hasParent: histories.get(address)?.terminal === now.terminal,
				})),
				list: list.value,
				more: async (before, ctx) => {
					if (before === null) return list.more(ctx);
					const history = histories.get(address);
					if (history?.terminal !== before.terminal) return { rows: [], more: false };
					return history.page(before.offset, PAGE, ctx);
				},
				body: async (args, ctx) => (await histories.get(address)?.body(args.key, ctx)) ?? thread.body(args, ctx),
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
