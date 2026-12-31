// The server side: the list for owners, read while a page shows it, and the calls that start, change and close.

import {
	type Context,
	contribute,
	defineFacet,
	type EpochMs,
	type FacetHost,
	method,
	oneOf,
	type PiRoamPrincipal,
	reportError,
	sleep,
} from "@earendil-works/pi-roam/v1";
import { admitOwner, ConfigFiles, configFile, ServerRuntime } from "@earendil-works/pi-roam/v1/server";
import { keptBoard, readBoard } from "./board.ts";
import { close, closeShell, closeTab, markSeen, move, pin, rename, renameTab } from "./changes.ts";
import { keepConfig, type ProgramSetting, programsOf, StartFile } from "./config.ts";
import { CoreLost, CoreRefusal, withCore } from "./core.ts";
import { Board, CALLS, HcStart, HcStartActions, Opened, type Programs } from "./own.ts";
import { shareExtension } from "./pi-extension.ts";
import { hcStartPlugin } from "./plugin.ts";
import { installedOn } from "./programs.ts";
import { Starts } from "./starts.ts";

/**
 * The one value of the reader's parameter. It names nothing: Chord keeps a `local` without parameters as long as the
 * server runs, and one with parameters ends with its last holder. So hc is not read while no page shows the list.
 */
const WHILE_HELD = { reads: "while-held" } as const;

/** The list, read once for all owners' pages. */
const Reader = hcStartPlugin.local("reader", {
	version: 2,
	params: { reads: oneOf(WHILE_HELD.reads) },
	members: { board: Board, refresh: method() },
});

/**
 * The programs, the starts and the changes. Without parameters, so it lives as long as the server. They are not part of
 * a page's object: an object that ends waits for its open calls, and the next page of the same owner waits for that end,
 * so a start that hc answers late would keep the list from it.
 */
const Desk = hcStartPlugin.local("desk", {
	version: 2,
	params: {},
	members: { ...CALLS, openFirst: method(undefined, Opened) },
});

/** How often the list is read while a page shows it. */
const AGAIN_MS = 2_000;

export default defineFacet((host: FacetHost<PiRoamPrincipal>, self) => {
	self.contribute(ConfigFiles, [StartFile]);
	keepConfig(host);
	contribute(host, hcStartPlugin.id("shared-extension"), (own) => {
		const { dataDir, stateDir } = own.registry(ServerRuntime).value;
		own.onLive((ctx) =>
			shareExtension(dataDir, stateDir).catch((error: unknown) =>
				reportError("hc-start: the shared extension for the chat of a Pi is not updated", error, ctx),
			),
		);
	});
	/** Makes the list new, if a page shows it, without waiting for it. */
	let kickReader: (() => void) | undefined;
	/** A start and a close by key answer before the list is new: `hc-window` has the terminal from its event stream. */
	const beforeList = async <T>(done: Promise<T>): Promise<T> => {
		const result = await done;
		kickReader?.();
		return result;
	};

	host.serve(Reader, (_params, own) => {
		const board = own.writable<Board>({ kind: "reading" });
		let reading: Promise<void> | undefined;
		let again = false;
		let alive = true;
		const readOnce = async () => {
			do {
				again = false;
				const next = await read(board.value);
				if (!alive) return;
				board.set(next);
			} while (again && alive);
		};
		const refresh = () => {
			reading ??= readOnce().finally(() => {
				reading = undefined;
			});
			return reading;
		};
		const kick = () => {
			if (!alive) return;
			again = true;
			void refresh().catch(() => {});
		};
		own.onLive(async (ctx) => {
			kickReader = kick;
			try {
				for (;;) {
					await refresh();
					await sleep(AGAIN_MS, ctx);
				}
			} finally {
				alive = false;
				if (kickReader === kick) kickReader = undefined;
			}
		});
		return {
			board: own.derive([board], ([now]) => now),
			refresh: async () => {
				// A read that is under way can be older than the change that asks for this one.
				again = true;
				await refresh();
				return null;
			},
		};
	});

	host.serve(Desk, (_params, own) => {
		const starts = new Starts();
		const installed = new Installed();
		const file = own.follow(configFile(own, StartFile).attach);
		const runtime = own.registry(ServerRuntime);
		const settings = () => programsOf(file.value);
		const programs = (machine: string | null) => installed.on(machine, settings());
		return {
			programs: ({ machine }) => programs(machine),
			start: (order) => starts.start(order, { settings: settings(), programs, dataDir: runtime.value.dataDir }),
			startShell: (order) => starts.startShell(order),
			openFirst: () => starts.openFirst(),
			rename,
			pin,
			markSeen,
			move,
			close,
			closeShell,
			renameTab,
			closeTab,
		};
	});

	host.serve(
		HcStartActions,
		(_params, _principal, _admitted, own) => {
			const desk = own.get(Desk, {});
			return {
				programs: (which, ctx) => desk.programs(which, ctx),
				start: (order, ctx) => beforeList(desk.start(order, ctx)),
				startShell: (order, ctx) => beforeList(desk.startShell(order, ctx)),
				openFirst: (ctx) => beforeList(desk.openFirst(ctx)),
				closeShell: (which, ctx) => beforeList(desk.closeShell(which, ctx)),
			};
		},
		{ admit: admitOwner },
	);

	host.serve(
		HcStart,
		(_params, _principal, _admitted, own) => {
			const reader = own.get(Reader, WHILE_HELD);
			const desk = own.get(Desk, {});
			/** The page has the new list when the call that changed it answers. */
			const then = async <T>(done: Promise<T>, ctx: Context) => {
				const result = await done;
				await reader.refresh(ctx);
				return result;
			};
			return {
				board: reader.board,
				programs: (which, ctx) => desk.programs(which, ctx),
				start: (order, ctx) => beforeList(desk.start(order, ctx)),
				startShell: (order, ctx) => beforeList(desk.startShell(order, ctx)),
				rename: (order, ctx) => then(desk.rename(order, ctx), ctx),
				pin: (order, ctx) => then(desk.pin(order, ctx), ctx),
				markSeen: (order, ctx) => then(desk.markSeen(order, ctx), ctx),
				move: (order, ctx) => then(desk.move(order, ctx), ctx),
				close: (order, ctx) => then(desk.close(order, ctx), ctx),
				closeShell: (which, ctx) => beforeList(desk.closeShell(which, ctx)),
				renameTab: (order, ctx) => then(desk.renameTab(order, ctx), ctx),
				closeTab: (order, ctx) => then(desk.closeTab(order, ctx), ctx),
			};
		},
		{ admit: admitOwner },
	);
});

/** The next state of the list after `before`. */
async function read(before: Board): Promise<Board> {
	try {
		return keptBoard(before, await withCore(readBoard));
	} catch (error) {
		if (!(error instanceof CoreLost || error instanceof CoreRefusal)) throw error;
		const why = error instanceof CoreLost ? error.why : "protocol";
		const since = before.kind === "lost" ? before.since : (Date.now() as EpochMs);
		return before.kind === "lost" && before.why === why ? before : { kind: "lost", why, since };
	}
}

/** How long a check of the installed programs counts, as in Herdr: it loads the owner's shell profile. */
const INSTALLED_MS = 60_000;

/** The installed programs of each machine, checked once at a time. */
class Installed {
	readonly #checks = new Map<
		string | null,
		{ readonly at: number; readonly settings: readonly ProgramSetting[]; readonly programs: Promise<Programs> }
	>();

	async on(machine: string | null, settings: readonly ProgramSetting[]): Promise<Programs> {
		const last = this.#checks.get(machine);
		if (last?.settings === settings && Date.now() - last.at < INSTALLED_MS) return await last.programs;
		const programs = withCore((call) => installedOn(call, machine, settings)).catch((error: unknown): Programs => {
			if (error instanceof CoreLost || error instanceof CoreRefusal)
				return { kind: "failed", detail: error.message };
			throw error;
		});
		const check = { at: Date.now(), settings, programs };
		this.#checks.set(machine, check);
		const ended = await programs;
		// A failed check does not count.
		if (ended.kind === "failed" && this.#checks.get(machine) === check) this.#checks.delete(machine);
		return ended;
	}
}
