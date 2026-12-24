// The server side: the spaces, tokens and models for owners, read while a page shows them, and their sets and starts.

import {
	arr,
	BACKGROUND_CONTEXT,
	type Context,
	defineFacet,
	type EpochMs,
	type FacetHost,
	int,
	isChordError,
	method,
	obj,
	oneOf,
	type PiRoamPrincipal,
	reportError,
	type Static,
	sleep,
} from "@earendil-works/pi-roam/v1";
import { admitOwner } from "@earendil-works/pi-roam/v1/server";
import { Accounts } from "./accounts.ts";
import { keptBoard, readSpaces } from "./board.ts";
import { CoreLost, CoreRefusal } from "./core.ts";
import { runHelper } from "./helper.ts";
import { modelsOf, tokensOf } from "./models.ts";
import { type Cause, causeAfter, causeOf, sameCause } from "./next.ts";
import {
	AccountChange,
	AccountChanged,
	Board,
	HcNext,
	HcRoles,
	Machine,
	Next,
	Previewed,
	PreviewId,
	QuestionId,
	SpaceId,
	Started,
	Told,
} from "./own.ts";
import { hcRolesPlugin } from "./plugin.ts";
import { Starts } from "./starts.ts";
import { Store, serveStore } from "./store.ts";
import { Turns } from "./turns.ts";

/**
 * The one value of the reader's parameter. It names nothing: Chord keeps a `local` without parameters as long as the
 * server runs, and one with parameters ends with its last holder. So nothing is read while no page shows it.
 */
const WHILE_HELD = { reads: "while-held" } as const;

/** The reads, once for all owners' pages. */
const Reader = hcRolesPlugin.local("reader", {
	version: 1,
	params: { reads: oneOf(WHILE_HELD.reads) },
	members: {
		board: Board,
		told: arr(Told),
		refresh: method(),
	},
});

/** The changes of an account that ended on a machine. */
const Changes = obj({ machine: Machine, count: int() });

/** The previews and starts, and the changes of accounts. Without parameters, so it lives as long as the server: a start outlives its page. */
const Desk = hcRolesPlugin.local("desk", {
	version: 1,
	params: {},
	members: {
		/** How many changes of an account ended on each machine. The reader follows it: a change outlives its page too. */
		changes: arr(Changes),
		preview: method(obj({ space: SpaceId, revision: int() }), Previewed),
		start: method(obj({ preview: PreviewId }), Started),
		askAccount: method(AccountChange, QuestionId),
		changeAccount: method(obj({ question: QuestionId }), AccountChanged),
	},
});

/** The preview of a space, once for all owners' pages. With a parameter, so it ends with the last page that shows it. */
const Plans = hcRolesPlugin.local("plans", {
	version: 1,
	params: { space: SpaceId },
	members: { next: Next, again: method(undefined, Next) },
});

/**
 * How often the spaces are read while a page shows them, and what the helper says. The model table seldom changes, and
 * the helper needs some seconds for it. A preview is read again when something that it names changes; `next` is for the
 * rest, for example the tokens of the coordinator.
 */
const AGAIN_MS = { board: 5_000, tokens: 60_000, models: 300_000, next: 300_000 } as const;

/** How long the helper may take to count, and to list the models. */
const HELPER_MS = { tokens: 30_000, models: 30_000 } as const;

export default defineFacet((host: FacetHost<PiRoamPrincipal>) => {
	serveStore(host);

	host.serve(Desk, (_params, own) => {
		const store = own.get(Store, {});
		const busy = new Set<string>();
		const starts = new Starts(store, busy);
		const changes = own.writable<Static<typeof Changes>[]>([]);
		const accounts = new Accounts(busy, (machine) => {
			const count = changes.value.find((one) => one.machine === machine)?.count ?? 0;
			changes.set([...changes.value.filter((one) => one.machine !== machine), { machine, count: count + 1 }]);
		});
		own.onLive(() => starts.ready());
		return {
			changes: own.derive([changes], ([now]) => now),
			preview: ({ space, revision }) => starts.preview(space, revision),
			start: ({ preview }, ctx) => starts.start(preview, ctx),
			askAccount: async (change) => accounts.ask(change),
			changeAccount: ({ question }) => accounts.change(question),
		};
	});

	host.serve(Reader, (_params, own) => {
		const board = own.writable<Board>({ kind: "reading" });
		const told = own.writable<Told[]>([]);
		const tell = (machine: string, news: Partial<Told>) => {
			const last = told.value.find((one) => one.machine === machine) ?? { machine, ...NOTHING_YET };
			told.set([...told.value.filter((one) => one !== last), { ...last, ...news }]);
		};
		const turns = new Turns<void>();
		const readTokens = (machine: string) => {
			const key = `tokens ${machine}`;
			return turns.take(key, key, async () => {
				// Of before the read: a coordinator that begins during it gets no count of the one before it.
				const spaces = board.value.kind === "live" ? board.value.spaces : [];
				const ran = await runHelper(["--coordinator-tokens"], HELPER_MS.tokens, machine);
				tell(machine, { tokens: tokensOf(ran, machine, spaces) });
			});
		};
		const readModels = (machine: string) => {
			const key = `models ${machine}`;
			return turns.take(key, key, async () => {
				const models = modelsOf(await runHelper(["--models"], HELPER_MS.models, machine));
				// A read that waits was asked for after this one began, maybe because of a change.
				if (!turns.waits(key)) tell(machine, { models });
			});
		};
		const readAll = (machine: string) => Promise.all([readTokens(machine), readModels(machine)]);
		const readBoard = () =>
			turns.take("board", "board", async () => {
				board.set(await boardAfter(board.value));
				const there = connectedOf(board.value);
				// A machine that comes back can have another model table.
				if (told.value.some(({ machine }) => machine !== "" && !there.includes(machine)))
					told.set(told.value.filter(({ machine }) => machine === "" || there.includes(machine)));
			});
		own.onLive(async (ctx) => {
			for (;;) {
				await readBoard();
				// Not awaited: a slow machine must not hold up the spaces.
				for (const machine of ["", ...connectedOf(board.value)])
					if (!told.value.some((one) => one.machine === machine)) {
						tell(machine, {});
						void readAll(machine).catch(unlessReleased);
					}
				await sleep(AGAIN_MS.board, ctx);
			}
		});
		const again = (everyMs: number, read: (machine: string) => Promise<void>) =>
			own.onLive(async (ctx) => {
				for (;;) {
					await sleep(everyMs, ctx);
					await Promise.all(told.value.map(({ machine }) => read(machine)));
				}
			});
		again(AGAIN_MS.tokens, readTokens);
		again(AGAIN_MS.models, readModels);
		// The first call has the changes of before the first read.
		let known: ReadonlyMap<string, number> | undefined;
		own.on(own.get(Desk, {}).changes, ({ value }) => {
			const before = known;
			known = new Map(value.map(({ machine, count }) => [machine, count]));
			for (const { machine, count } of value) {
				if (before === undefined || before.get(machine) === count) continue;
				// Until the new table is there, no old one shows. Not awaited: another machine can change meanwhile.
				tell(machine, { models: { kind: "reading" } });
				void readModels(machine).catch(unlessReleased);
			}
		});
		return {
			board: own.derive([board], ([now]) => now),
			told: own.derive([told], ([now]) => now),
			refresh: async () => {
				await readBoard();
				await Promise.all(["", ...connectedOf(board.value)].map(readAll));
				return null;
			},
		};
	});

	host.serve(Plans, ({ space }, own) => {
		const next = own.writable<Next>({ kind: "reading" });
		const store = own.get(Store, {});
		const desk = own.get(Desk, {});
		const reader = own.get(Reader, WHILE_HELD);
		let last = 0;
		const ask = async (ctx: Context): Promise<Next> => {
			last += 1;
			const mine = last;
			let answer: Static<typeof Previewed>;
			do {
				const { revision } = await store.set(space, ctx);
				answer = await desk.preview({ space, revision }, ctx);
			} while (answer.kind === "changed");
			// A later question has the newer answer.
			if (mine === last) next.set(answer);
			return answer;
		};
		// Not in the context of the object: its end would count as a failed check.
		const askAlone = () =>
			ask(BACKGROUND_CONTEXT).catch((error) => {
				unlessReleased(error);
				if (!isReleased(error)) next.set({ kind: "failed", detail: "the check ended with an error" });
			});
		let cause: Cause | undefined;
		const causes = own.derive([store.sets, store.runs, reader.board, reader.told], ([sets, runs, board, told]) =>
			causeOf(space, sets, runs, board, told),
		);
		own.on(causes, ({ value }) => {
			// Nothing to ask about yet, or no link to hc: the pages show no space then.
			if (value === null) return;
			const before = cause;
			cause = causeAfter(before, value);
			if (before !== undefined && sameCause(before, cause)) return;
			// What it said before is not for this set, coordinator or account.
			next.set({ kind: "reading" });
			void askAlone();
		});
		own.onLive(async (ctx) => {
			for (;;) {
				await sleep(AGAIN_MS.next, ctx);
				if (cause !== undefined) await askAlone();
			}
		});
		return { next: own.derive([next], ([now]) => now), again: ask };
	});

	host.serve(
		HcNext,
		({ space }, _principal, _admitted, own) => {
			const plans = own.get(Plans, { space });
			return { next: plans.next, again: (ctx) => plans.again(ctx) };
		},
		{ admit: admitOwner },
	);

	host.serve(
		HcRoles,
		(_params, _principal, _admitted, own) => {
			const reader = own.get(Reader, WHILE_HELD);
			const desk = own.get(Desk, {});
			const store = own.get(Store, {});
			return {
				board: reader.board,
				told: reader.told,
				sets: store.sets,
				runs: store.runs,
				favorites: store.favorites,
				save: (set, ctx) => store.save(set, ctx),
				start: (args, ctx) => desk.start(args, ctx),
				favorite: (args, ctx) => store.favorite(args, ctx),
				askAccount: (args, ctx) => desk.askAccount(args, ctx),
				changeAccount: (args, ctx) => desk.changeAccount(args, ctx),
				refresh: (ctx) => reader.refresh(ctx),
			};
		},
		{ admit: admitOwner },
	);
});

/** A read can end after the last page left: then there is nobody to tell. */
function unlessReleased(error: unknown): void {
	if (!isReleased(error)) reportError("hc-roles: a read of a machine failed", error, BACKGROUND_CONTEXT);
}

const isReleased = (error: unknown) => isChordError(error) && error.code === "released";

/** What is known of a machine before its helper answers. */
const NOTHING_YET = { tokens: { kind: "reading" }, models: { kind: "reading" } } as const;

/** The other machines that can be read now. */
const connectedOf = (board: Board) =>
	board.kind === "live" ? board.machines.filter(({ state }) => state !== "away").map(({ name }) => name) : [];

/** The next state of the spaces after `before`. */
async function boardAfter(before: Board): Promise<Board> {
	try {
		return keptBoard(before, await readSpaces());
	} catch (error) {
		if (!(error instanceof CoreLost || error instanceof CoreRefusal)) throw error;
		const why = error instanceof CoreLost ? error.why : "protocol";
		if (before.kind === "lost" && before.why === why) return before;
		return { kind: "lost", why, since: before.kind === "lost" ? before.since : (Date.now() as EpochMs) };
	}
}
