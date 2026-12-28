// Unit tests for Walkr's state modules (per-person storage isolation, per-(sessionId, actionId) pending queue,
// debounced drafts, Compare/Feedback/note/Splice reconciliation, place sync) and compiled-page draft safety checks.

import assert from "node:assert/strict";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, describe, it } from "node:test";
import { pathToFileURL } from "node:url";
import { JSDOM } from "jsdom";
import { DRAFT_STORAGE_ERROR } from "../walkr-ui/src/compare-flow.ts";
import { createDraftManager } from "../walkr-ui/src/drafts.ts";
import { actionRequestOf, createPendingStore } from "../walkr-ui/src/pending.ts";
import { createPlaceSync } from "../walkr-ui/src/place.ts";
import {
	CUSTOM_PICK,
	FEEDBACK_ROUND,
	noteMatches,
	reconcileCompareDraft,
	reconcileFeedbackItem,
	reconcileFeedbackNote,
	reconcileSpliceDraft,
} from "../walkr-ui/src/reconcile.ts";
import { createPersonStore, hostThemeOf } from "../walkr-ui/src/store.ts";
import {
	type FramePassAnswer,
	type FramePassRequest,
	type UnsentEntry,
	WALKR_HOST_KEY,
	type WalkrBootHandle,
	type WalkrHost,
	type WalkrSendFinish,
	type WalkrSendMeta,
	type WalkrShown,
} from "../walkr-ui/src/types.ts";
import { WALKR_FILES, WALKR_HTML } from "../walkr-ui/walkr-ui.mjs";

function makeMemoryStorage() {
	const data = new Map<string, string>();
	const storage: Storage = {
		get length() {
			return data.size;
		},
		key(index: number) {
			return [...data.keys()][index] ?? null;
		},
		getItem(key: string) {
			return data.get(key) ?? null;
		},
		setItem(key: string, value: string) {
			data.set(key, String(value));
		},
		removeItem(key: string) {
			data.delete(key);
		},
		clear() {
			data.clear();
		},
	};
	return { storage, data };
}

function makeFakeWindow() {
	const local = makeMemoryStorage();
	const session = makeMemoryStorage();
	let nextTimer = 1;
	const timers = new Map<number, { fn: () => void; ms: number }>();
	const win = {
		localStorage: local.storage,
		sessionStorage: session.storage,
		setTimeout(fn: () => void, ms: number) {
			const id = nextTimer++;
			timers.set(id, { fn, ms });
			return id;
		},
		clearTimeout(id: number) {
			timers.delete(id);
		},
	} as unknown as Window;
	return { win, local: local.data, session: session.data };
}

describe("createPersonStore", () => {
	it("isolates localStorage and sessionStorage keys by encoded person ID", () => {
		const { win, local, session } = makeFakeWindow();
		const alice = createPersonStore(win, "person:a");
		const bob = createPersonStore(win, "person:b");

		alice.local.setItem("walkr-compare:renderer", "a2ui");
		alice.session.setItem("walkr-feedback:splice:s1", '{"selected":"a"}');
		bob.local.setItem("walkr-compare:renderer", "current");

		assert.equal(alice.local.getItem("walkr-compare:renderer"), "a2ui");
		assert.equal(bob.local.getItem("walkr-compare:renderer"), "current");
		assert.equal(bob.session.getItem("walkr-feedback:splice:s1"), null);
		assert.ok([...local.keys()].every((key) => key.includes("person%3Aa") || key.includes("person%3Ab")));
		assert.ok([...session.keys()].every((key) => key.includes("person%3Aa")));

		alice.local.removeItem("walkr-compare:renderer");
		assert.equal(alice.local.getItem("walkr-compare:renderer"), null);
		assert.equal(bob.local.getItem("walkr-compare:renderer"), "current");
	});
});

describe("hostThemeOf", () => {
	it("is Torch Light on a dark device, and Torch Dark only with the Theme Dark", () => {
		const themeWith = (colorScheme: string | undefined) =>
			hostThemeOf({
				parent: { document: { documentElement: { dataset: { colorScheme } } } },
				matchMedia: () => ({ matches: true }),
			} as unknown as Window);
		assert.equal(themeWith(undefined), "torch-light");
		assert.equal(themeWith("light"), "torch-light");
		assert.equal(themeWith("dark"), "torch-dark");

		const alone = { matchMedia: () => ({ matches: true }) } as unknown as { parent: unknown };
		alone.parent = alone;
		assert.equal(hostThemeOf(alone as unknown as Window), "torch-light");
		const foreign = {
			get parent(): never {
				throw new DOMException("blocked", "SecurityError");
			},
		};
		assert.equal(hostThemeOf(foreign as unknown as Window), "torch-light");
	});
});

describe("createPendingStore", () => {
	it("keys entries by (sessionId, actionId), never locks another session, and advances after settle", () => {
		const { win } = makeFakeWindow();
		const store = createPersonStore(win, "p1");
		const pending = createPendingStore(store);

		const x1 = { mode: "compare", op: "submit", sessionId: "s-x", body: { actionId: "a1" }, savedAt: 1 };
		const x2 = { mode: "compare", op: "submit", sessionId: "s-x", body: { actionId: "a2" }, savedAt: 2 };
		const y1 = { mode: "feedback", op: "respond", sessionId: "s-y", body: { actionId: "b1" }, savedAt: 3 };
		const legacy = { mode: "compare", op: "rate", sessionId: "s-z", body: { actionId: "r1" }, savedAt: 1 };

		pending.save(x1);
		pending.save(x2);
		pending.save(y1);
		pending.save(legacy);

		assert.equal(pending.read("s-x")?.body?.actionId, "a1");
		assert.equal(pending.read("s-y")?.body?.actionId, "b1");
		assert.equal(pending.read("s-other"), null);
		assert.equal(pending.read("s-z"), null);

		// Settling X leaves Y intact and surfaces X's next pending action.
		pending.remove(x1);
		assert.equal(pending.read("s-x")?.body?.actionId, "a2");
		assert.equal(pending.read("s-y")?.body?.actionId, "b1");
	});
});

describe("createDraftManager", () => {
	it("snapshots (sessionId, draft) on mutation, flushes on switch/submit, and removes only on remove", () => {
		const { win } = makeFakeWindow();
		const store = createPersonStore(win, "p1");
		const drafts = createDraftManager(win, store, () => true);

		const empty = { pick: null, none: false, next: "", chose: false, note: "", comments: {}, pickr: [] };
		const edited = { ...empty, pick: "a", note: "Keep margin", comments: { a: "Looks good" } };
		drafts.touch("s1", edited);

		// Mutating the caller object after touch must not alter the captured snapshot.
		edited.note = "mutated";
		drafts.flush("s1");
		assert.equal(drafts.load("s1")?.note, "Keep margin");

		// A fresh edit flushed before submit stays stored until explicitly removed after confirmation.
		drafts.touch("s2", { ...empty, note: "Before submit" });
		drafts.flush("s2");
		assert.equal(drafts.load("s2")?.note, "Before submit");
		drafts.remove("s2");
		assert.equal(drafts.load("s2"), null);

		// Shared debounced scheduler flushes Feedback/Splice callbacks on demand.
		let flushedValue = "";
		drafts.schedule("fb", () => {
			flushedValue = "saved";
		});
		drafts.flush();
		assert.equal(flushedValue, "saved");
	});

	it("reconciles Compare drafts including next-round suggestions after Walkr cleanup", () => {
		const unsent: UnsentEntry[] = [];
		const emit = (entry: UnsentEntry) => {
			unsent.push(entry);
			return true;
		};

		reconcileCompareDraft(
			"cmp-1",
			{
				pick: null,
				none: true,
				next: "sug-1",
				chose: true,
				note: "  same note  ",
				comments: { a: "  same  ", b: "  extra  " },
				pickr: [
					{ optionId: "a", component: "h2", path: "h2", comment: " matched " },
					{ optionId: "b", component: "p", path: "p", comment: " lost mark " },
				],
			},
			{
				sessionId: "cmp-1",
				title: "Card choice",
				options: [
					{ optionId: "a", label: "Alpha" },
					{ optionId: "b", label: "Beta" },
				],
				nextRounds: [{ roundId: "sug-1", label: "Try compact" }],
			},
			{
				pick: null,
				note: "same note",
				comments: { a: "same" },
				pickr: [{ optionId: "a", component: "h2", path: "h2", comment: "matched" }],
			},
			emit,
		);
		const texts = unsent.flatMap((entry) => entry.parts.map((part) => part.text));
		assert.ok(texts.includes("Try compact"));
		assert.ok(texts.includes("extra"));
		assert.ok(texts.includes("lost mark"));
		assert.ok(!texts.includes("same note"));
		assert.ok(!texts.includes("same"));
		assert.ok(!texts.includes("matched"));

		// A Submit (done) body has `next: ""` so an unsubmitted suggestion is not emitted.
		unsent.length = 0;
		reconcileCompareDraft(
			"cmp-2",
			{ pick: "a", none: false, next: "", chose: true, note: "", comments: {}, pickr: [] },
			{ sessionId: "cmp-2", options: [{ optionId: "a", label: "Alpha" }] },
			{ pick: "a", note: "", comments: {}, pickr: [] },
			emit,
		);
		assert.equal(unsent.length, 0);

		// A Next round body requesting FEEDBACK_ROUND against a Submit (done) result emits the asked next round;
		// when Walkr already holds FEEDBACK_ROUND, nothing is emitted.
		reconcileCompareDraft(
			"cmp-3",
			{ pick: "a", none: false, next: FEEDBACK_ROUND, chose: true, note: "", comments: {}, pickr: [] },
			{ sessionId: "cmp-3", options: [{ optionId: "a", label: "Alpha" }] },
			{ pick: "a", note: "", comments: {}, pickr: [] },
			emit,
		);
		assert.ok(unsent.some((entry) => entry.sessionId === "cmp-3" && entry.parts.some((p) => p.text.trim() !== "")));
		unsent.length = 0;
		reconcileCompareDraft(
			"cmp-3",
			{ pick: "a", none: false, next: FEEDBACK_ROUND, chose: true, note: "", comments: {}, pickr: [] },
			{ sessionId: "cmp-3", options: [{ optionId: "a", label: "Alpha" }] },
			{ pick: "a", nextRound: FEEDBACK_ROUND, note: "", comments: {}, pickr: [] },
			emit,
		);
		assert.equal(unsent.length, 0);
	});

	it("reconciles Feedback item drafts including CUSTOM_PICK normalization", () => {
		const unsent: UnsentEntry[] = [];
		const emit = (entry: UnsentEntry) => {
			unsent.push(entry);
			return true;
		};
		reconcileFeedbackItem(
			{ pick: CUSTOM_PICK, comment: "  matched  ", pickr: [] },
			{ itemId: "i1", title: "Header", options: [{ optionId: "x", label: "X" }] },
			1,
			{ pick: null, comment: "matched", pickr: [] },
			{ sessionId: "fb-1", title: "Review" },
			emit,
		);
		assert.equal(unsent.length, 0);

		reconcileFeedbackItem(
			{ pick: "x", comment: "unheld words", pickr: [{ component: "btn", path: "btn", comment: "fix pad" }] },
			{ itemId: "i1", title: "Header", options: [{ optionId: "x", label: "Option X" }] },
			1,
			{ pick: null, comment: "other", pickr: [] },
			{ sessionId: "fb-1", title: "Review" },
			emit,
		);
		const texts = unsent.flatMap((entry) => entry.parts.map((part) => part.text));
		assert.ok(texts.includes("Option X"));
		assert.ok(texts.includes("unheld words"));
		assert.ok(texts.includes("fix pad"));
		assert.ok(!texts.includes("other"));
	});

	it("reconciles Feedback batch notes on paragraph boundaries", () => {
		assert.equal(noteMatches("  hi  ", "hi"), true);
		assert.equal(noteMatches("edited", "hi"), false);

		const unsent: UnsentEntry[] = [];
		const emit = (entry: UnsentEntry) => {
			unsent.push(entry);
			return true;
		};
		reconcileFeedbackNote("part", "other\n\npart\n\nmore", { sessionId: "fb-1", title: "Review" }, emit);
		assert.equal(unsent.length, 0);

		reconcileFeedbackNote("missing note", "other\n\npart", { sessionId: "fb-1", title: "Review" }, emit);
		const texts = unsent.flatMap((entry) => entry.parts.map((part) => part.text));
		assert.ok(texts.includes("missing note"));
	});

	it("reconciles Splice drafts against held requests and marks", () => {
		const unsent: UnsentEntry[] = [];
		const emit = (entry: UnsentEntry) => {
			unsent.push(entry);
			return true;
		};
		reconcileSpliceDraft(
			"v1/1",
			{
				comment: "missed splice",
				pickr: [{ component: "hero", path: "hero", comment: "held mark" }],
			},
			{
				sessionId: "sp-1",
				title: "Splice",
				items: [{ itemId: "v1", title: "Variant A", rounds: [] }],
				relay: {
					requests: [
						{
							actionId: "act-1",
							proof: { itemId: "v1", round: 1 },
							comment: "something else",
							pickr: [{ component: "hero", path: "hero", comment: "held mark" }],
						},
					],
				},
			},
			emit,
		);
		const texts = unsent.flatMap((entry) => entry.parts.map((part) => part.text));
		assert.ok(texts.includes("missed splice"));
		assert.ok(!texts.includes("held mark"));
	});

	it("keeps a Splice draft edited after send when pruning by actionId", () => {
		const { win } = makeFakeWindow();
		const store = createPersonStore(win, "p1");
		const drafts = createDraftManager(win, store, () => true);
		const key = "walkr-feedback:splice:s1";
		const edited = ["d1/1", { comment: "sent text and more", pickr: [], target: "design", sent: null }];
		const unchanged = ["d2/1", { comment: "unchanged", pickr: [], target: "design", sent: "act-1" }];
		store.session.setItem(key, JSON.stringify({ selected: "d1", drafts: [edited, unchanged] }));
		drafts.pruneFeedbackDraft("s1", {
			actionId: "act-1",
			responses: [
				{ itemId: "d1", round: 1 },
				{ itemId: "d2", round: 1 },
			],
		});
		assert.deepEqual((JSON.parse(store.session.getItem(key) ?? "{}") as { drafts?: unknown }).drafts, [edited]);
	});
});

describe("createPlaceSync", () => {
	it("preserves initial place, tracks which of archive/session changed, replaces on delete/missing, and silences host moves", () => {
		const emitted: Array<{ place: WalkrShown; replace: boolean }> = [];
		const sync = createPlaceSync({ kind: "session", id: "s1" }, (place, replace) => emitted.push({ place, replace }));

		assert.deepEqual(sync.initial(), { archiveView: false, selected: "s1" });
		sync.afterRender(false, "s1");
		assert.equal(emitted.length, 0);

		// Delete replaces the missing session in history.
		sync.markReplace();
		sync.afterRender(false, null);
		assert.deepEqual(emitted.pop(), { place: { kind: "listed" }, replace: true });

		// Switching to Archive pushes archive; opening an archived session pushes session.
		sync.afterRender(true, null);
		assert.deepEqual(emitted.pop(), { place: { kind: "archive" }, replace: false });
		sync.afterRender(true, "s-arch");
		assert.deepEqual(emitted.pop(), { place: { kind: "session", id: "s-arch" }, replace: false });

		// A host move calling both setArchiveView and select emits nothing back.
		sync.runFromHost(() => {
			sync.afterRender(false, "s-arch");
			sync.afterRender(false, null);
		});
		assert.equal(emitted.length, 0);
	});
});

describe("compiled Walkr page draft safety", () => {
	const X = "20260101T000000Z-aaaaaaaaaaaa";
	const Y = "20260101T000000Z-bbbbbbbbbbbb";
	const F = "20260101T000000Z-cccccccccccc";
	async function waitFor<T>(read: () => T | null | undefined | false, timeoutMs = 2500): Promise<T> {
		const deadline = Date.now() + timeoutMs;
		while (Date.now() < deadline) {
			const val = read();
			if (val) return val;
			await new Promise((resolve) => setTimeout(resolve, 10));
		}
		throw new Error("timed out waiting for expected page state");
	}
	const makeSession = (id: string) => ({
		sessionId: id,
		ref: id,
		type: "compare",
		workflow: "compare",
		title: `T${id.slice(-1)}`,
		status: "open",
		revision: 1,
		createdAt: "2026-01-01T00:00:00Z",
		updatedAt: "2026-01-01T00:00:00Z",
		isNew: false,
		result: null as Record<string, unknown> | null,
		clarifications: [],
		brief: "b",
		question: "q",
		options: [
			{ optionId: "a", label: "A", format: "text", content: "a" },
			{ optionId: "b", label: "B", format: "text", content: "b" },
		],
	});
	const makeFeedbackSession = (id: string) => ({
		sessionId: id,
		ref: id,
		type: "feedback",
		workflow: "grill-me",
		layout: "list",
		title: "Feedback review",
		status: "open",
		revision: 1,
		createdAt: "2026-01-01T00:00:00Z",
		updatedAt: "2026-01-01T00:00:00Z",
		isNew: false,
		clarifications: [] as unknown[],
		brief: "b",
		question: "q",
		answeredCount: 0,
		actionableCount: 1,
		pendingExpands: [] as unknown[],
		responseActions: [] as unknown[],
		items: [
			{
				itemId: "i1",
				kind: "decision",
				title: "Old topic",
				status: "open",
				actions: "submit-revise",
				recommended: "a",
				options: [
					{ optionId: "a", label: "Original Alpha", summary: "First" },
					{ optionId: "b", label: "Original Beta", summary: "Second" },
				],
				rounds: [] as Record<string, unknown>[],
				response: null as Record<string, unknown> | null,
			},
		],
	});

	let bundleDir = "";
	let bootSeq = 0;

	before(async () => {
		bundleDir = await mkdtemp(join(tmpdir(), "walkr-page-"));
		for (const [name, file] of Object.entries(WALKR_FILES)) {
			await writeFile(join(bundleDir, name), file.body);
		}
		await writeFile(join(bundleDir, "package.json"), '{"type":"module"}');
	});

	after(async () => {
		if (bundleDir !== "") await rm(bundleDir, { recursive: true, force: true });
	});

	type AnyView = Record<string, unknown>;

	async function bootPage(
		onPost: (req: FramePassRequest, views: Record<string, AnyView>) => FramePassAnswer | Promise<FramePassAnswer>,
		opts: {
			readonly initialId?: string;
			readonly views?: Record<string, AnyView>;
			readonly refuseWrites?: boolean;
			readonly storage?: ReturnType<typeof makeMemoryStorage>;
			readonly pendingPosts?: readonly WalkrSendMeta[];
		} = {},
	) {
		const dom = new JSDOM(WALKR_HTML, { url: "http://localhost/x/", pretendToBeVisual: true });
		const w = dom.window;
		const views: Record<string, AnyView> = opts.views ?? { [X]: makeSession(X), [Y]: makeSession(Y) };
		const unsent: UnsentEntry[] = [];
		const unsaved: UnsentEntry[] = [];
		const posts: FramePassRequest[] = [];
		const results: WalkrSendFinish[] = [];
		let refuseWrites = opts.refuseWrites === true;
		const rawStore = opts.storage ?? makeMemoryStorage();
		const guardedStorage: Storage = {
			get length() {
				return rawStore.storage.length;
			},
			key: (i) => rawStore.storage.key(i),
			getItem: (k) => rawStore.storage.getItem(k),
			removeItem: (k) => rawStore.storage.removeItem(k),
			clear: () => rawStore.storage.clear(),
			setItem: (k, v) => {
				if (refuseWrites) throw new w.DOMException("Quota exceeded", "QuotaExceededError");
				rawStore.storage.setItem(k, v);
			},
		};
		Object.defineProperty(w, "localStorage", { configurable: true, get: () => guardedStorage });

		let unsentSeq = 0;
		const tryPersistUnsent = (entry: UnsentEntry) => {
			try {
				w.localStorage.setItem(`tenant.servr.unsent:p:${++unsentSeq}`, JSON.stringify(entry));
				return true;
			} catch {
				return false;
			}
		};

		let handle: WalkrBootHandle | undefined;
		const initialId = opts.initialId ?? X;
		const host: WalkrHost = {
			personId: "p",
			initialPlace: { kind: "session", id: initialId },
			whenVisible: async () => {},
			onPlace() {},
			onUnsent: (entry) => {
				unsent.push(entry);
				if (tryPersistUnsent(entry)) return true;
				unsaved.push(entry);
				return false;
			},
			retryUnsent: () => {
				const kept = unsaved.filter((entry) => !tryPersistUnsent(entry));
				unsaved.length = 0;
				unsaved.push(...kept);
				return unsaved.length === 0;
			},
			result: {
				begin() {},
				finish: (_request, _title, outcome) => {
					results.push(outcome);
				},
				select() {},
				pendingPosts: () => opts.pendingPosts ?? [],
			},
			onBoot: (h) => {
				handle = h;
			},
			pass: async (req) => {
				const m = /sessions\/([^/]+)(?:\/(\w+))?$/.exec(req.path);
				if (req.method === "POST") {
					posts.push(req);
					return await onPost(req, views);
				}
				if (m) return { kind: "answer", status: 200, body: { view: structuredClone(views[m[1]!]) } };
				return {
					kind: "answer",
					status: 200,
					body: { rows: Object.values(views).map((v) => ({ ...v, options: undefined, items: undefined })) },
				};
			},
		};
		const fe = w.document.createElement("iframe") as HTMLIFrameElement & { [WALKR_HOST_KEY]?: WalkrHost };
		fe[WALKR_HOST_KEY] = host;

		const keys = ["window", "document", "MutationObserver", "HTMLElement", "Node", "Event"] as const;
		const saved = new Map<string, PropertyDescriptor | undefined>();
		const g = globalThis as Record<string, unknown>;
		for (const k of keys) saved.set(k, Object.getOwnPropertyDescriptor(globalThis, k));
		g.document = w.document;
		g.MutationObserver = w.MutationObserver;
		g.HTMLElement = w.HTMLElement;
		g.Node = w.Node;
		g.Event = w.Event;
		g.window = new Proxy(w, {
			get(target, prop) {
				if (prop === "frameElement") return fe;
				const value = Reflect.get(target, prop, target) as unknown;
				return typeof value === "function" && !/^[A-Z]/.test(String(prop))
					? (value as (...args: unknown[]) => unknown).bind(target)
					: value;
			},
		});
		Object.defineProperty(w, "matchMedia", {
			configurable: true,
			value: () => ({ matches: false, addEventListener() {}, removeEventListener() {} }),
		});

		const restoreGlobals = () => {
			handle?.close();
			w.close();
			for (const [k, desc] of saved) {
				if (desc === undefined) delete g[k];
				else Object.defineProperty(globalThis, k, desc);
			}
		};

		try {
			// Dynamic import stays here so each test evaluates the compiled `app.js` bundle freshly inside its own JSDOM window.
			await import(`${pathToFileURL(join(bundleDir, "app.js")).href}?${++bootSeq}`);
			await waitFor(
				() =>
					w.document.querySelector("#decision textarea") ??
					w.document.querySelector("#feedbackWork [data-a2ui-id]"),
			);
		} catch (err) {
			restoreGlobals();
			throw err;
		}
		const d = w.document;
		const note = () => d.querySelector<HTMLTextAreaElement>("#decision textarea")!;
		return {
			w,
			d,
			unsent,
			posts,
			results,
			views,
			handle: handle!,
			note,
			setRefuseWrites(flag: boolean) {
				refuseWrites = flag;
			},
			type(text: string) {
				const el = note();
				el.value = text;
				el.dispatchEvent(new w.Event("input", { bubbles: true }));
			},
			pick(val: string) {
				const input = [
					...d.querySelectorAll<HTMLInputElement>("#decision input[type=radio],#decision input[type=checkbox]"),
				].find((i) => i.value === val);
				assert.ok(input !== undefined, `pick ${val}`);
				input.click();
			},
			submit() {
				const btn = d.querySelector<HTMLButtonElement>('#decision [data-a2ui-id="submit"]');
				assert.ok(btn !== null && !btn.disabled, "submit button");
				btn.click();
			},
			stored(id: string): string | null {
				const k = [...rawStore.data.keys()].find((key) => key.includes(`draft:${id}`));
				if (k === undefined) return null;
				const raw = rawStore.data.get(k);
				return raw === undefined ? null : ((JSON.parse(raw) as { note?: string }).note ?? null);
			},
			alertVisible: () => !d.getElementById("alert")!.hidden,
			alert: () => d.getElementById("alertText")?.textContent ?? "",
			cleanup: restoreGlobals,
		};
	}

	it("keeps the last words when leaving inside 300 ms", async () => {
		const page = await bootPage(() => ({ kind: "answer", status: 200, body: {} }));
		try {
			page.type("old");
			await waitFor(() => page.stored(X) === "old");
			page.type("old and new words");
			page.handle.close();
			assert.equal(page.stored(X), "old and new words");
		} finally {
			page.cleanup();
		}
	});

	it("keeps the last words after a refused Submit inside 300 ms, switching sessions and back", async () => {
		const page = await bootPage(() => ({
			kind: "answer",
			status: 400,
			body: { error: { code: "INVALID_REQUEST", message: "no" } },
		}));
		try {
			page.pick("a");
			page.type("old");
			await waitFor(() => page.stored(X) === "old");
			page.type("old and new words");
			page.submit();
			await waitFor(() => page.results.some((r) => r.kind === "failed" && r.message.includes("no")));
			assert.equal(page.stored(X), "old and new words");
			page.handle.applyPlace({ kind: "session", id: Y });
			await waitFor(() => page.note()?.value === "");
			page.handle.applyPlace({ kind: "session", id: X });
			await waitFor(() => page.note()?.value === "old and new words");
			assert.equal(page.note().value, "old and new words");
		} finally {
			page.cleanup();
		}
	});

	it("moves unheld words to the strip, clears the stored draft, and keeps the storage warning when the store refuses writes", async () => {
		const page = await bootPage((_req, views) => {
			const x = views[X]!;
			x.status = "submitted";
			x.revision = 2;
			x.updatedAt = "2026-01-01T00:01:00Z";
			x.result = { actionId: "other", pick: "b", comments: {}, note: "other note", submittedAt: x.updatedAt };
			return {
				kind: "answer",
				status: 200,
				body: {
					view: structuredClone(x),
					result: { outcome: "already-submitted", replay: true, result: x.result },
				},
			};
		});
		try {
			page.pick("a");
			page.type("precious words");
			await waitFor(() => page.stored(X) === "precious words");
			page.setRefuseWrites(true);
			page.submit();
			await waitFor(
				() =>
					page.unsent.length > 0 &&
					page.alertVisible() &&
					page.alert().includes(DRAFT_STORAGE_ERROR) &&
					page.results.some((r) => r.kind === "failed" && r.message.includes("already submitted")),
			);
			assert.equal(page.stored(X), null);
			assert.ok(page.unsent.some((entry) => entry.parts.some((p) => p.text === "precious words")));
			page.handle.applyPlace({ kind: "session", id: Y });
			await waitFor(() => page.note()?.value === "" && page.alert().trim() === DRAFT_STORAGE_ERROR);
			assert.equal(page.alertVisible(), true);
		} finally {
			page.cleanup();
		}
	});

	it("drops round-1 Feedback words from the round-2 form and outgoing POST while labeling the strip from round 1 when storage refuses writes", async () => {
		const fb = makeFeedbackSession(F);
		const page = await bootPage(
			(_req, views) => {
				const v = views[F] as ReturnType<typeof makeFeedbackSession>;
				return {
					kind: "answer",
					status: 200,
					body: { view: structuredClone(v), result: { outcome: "submitted", replay: false } },
				};
			},
			{ initialId: F, views: { [F]: fb, [Y]: makeSession(Y) }, refuseWrites: true },
		);
		try {
			const i1Card = () => page.d.querySelector<HTMLElement>('#feedbackWork .a2ui-host[data-item="i1"]')!;
			await waitFor(
				() => i1Card()?.querySelector<HTMLInputElement>('input[value="a"]') && i1Card()?.querySelector("textarea"),
			);
			i1Card().querySelector<HTMLInputElement>('input[value="a"]')!.click();
			const ta1 = i1Card().querySelector<HTMLTextAreaElement>("textarea")!;
			ta1.value = "round one only";
			ta1.dispatchEvent(new page.w.Event("input", { bubbles: true }));

			// Switch away (flushing the round-1 draft against a refusing store), advance i1 to round 2, and return.
			page.handle.applyPlace({ kind: "session", id: Y });
			await waitFor(() => page.note() !== null);
			const v = page.views[F] as ReturnType<typeof makeFeedbackSession>;
			v.revision = 2;
			v.updatedAt = "2026-01-01T00:01:00Z";
			const i1 = v.items[0]!;
			i1.rounds = [
				{
					round: 1,
					title: i1.title,
					options: structuredClone(i1.options),
					response: { decision: "another-round", pick: "b", comment: "other person" },
				},
			];
			i1.title = "New topic";
			i1.options = [
				{ optionId: "a", label: "Revised Alpha", summary: "First v2" },
				{ optionId: "b", label: "Revised Beta", summary: "Second v2" },
			];
			i1.response = null;
			page.handle.applyPlace({ kind: "session", id: F });

			await waitFor(() => page.d.body.textContent?.includes("Revised Alpha") && page.unsent.length > 0);
			assert.equal(i1Card().querySelector<HTMLTextAreaElement>("textarea")!.value, "");
			assert.equal(i1Card().querySelector<HTMLButtonElement>('[data-a2ui-id="act-submit"]')!.disabled, true);
			assert.equal(page.alertVisible(), true);
			const parts = page.unsent.flatMap((entry) => entry.parts);
			assert.ok(
				parts.some((p) => p.label.includes("Old topic") && p.label.includes("r1") && p.text === "Original Alpha"),
			);
			assert.ok(
				parts.some((p) => p.label.includes("Old topic") && p.label.includes("r1") && p.text === "round one only"),
			);
			assert.ok(!parts.some((p) => p.label.includes("New topic") || p.text === "Revised Alpha"));

			// Submit round 2 and verify no word or pick from round 1 leaks into the outgoing body.
			i1Card().querySelector<HTMLInputElement>('input[value="b"]')!.click();
			const ta2 = i1Card().querySelector<HTMLTextAreaElement>("textarea")!;
			ta2.value = "round two words";
			ta2.dispatchEvent(new page.w.Event("input", { bubbles: true }));
			await waitFor(() => !i1Card().querySelector<HTMLButtonElement>('[data-a2ui-id="act-submit"]')!.disabled);
			i1Card().querySelector<HTMLButtonElement>('[data-a2ui-id="act-submit"]')!.click();

			await waitFor(() => page.posts.length === 1);
			const sent = JSON.stringify(page.posts[0]!.body);
			assert.ok(sent.includes('"round":2'));
			assert.ok(sent.includes("round two words"));
			assert.ok(!sent.includes("round one only"));
			assert.ok(!sent.includes('"pick":"a"'));
		} finally {
			page.cleanup();
		}
	});

	it("moves this tab's batch note to the strip and keeps another tab's note on already-submitted with an open session", async () => {
		const fb = makeFeedbackSession(F);
		fb.items.push(
			{ ...structuredClone(fb.items[0]!), itemId: "i2", title: "Second topic" },
			{ ...structuredClone(fb.items[0]!), itemId: "i3", title: "Third topic" },
		);
		fb.actionableCount = 3;
		let settle!: (answer: FramePassAnswer) => void;
		const page = await bootPage(
			() =>
				new Promise<FramePassAnswer>((resolve) => {
					settle = resolve;
				}),
			{ initialId: F, views: { [F]: fb, [Y]: makeSession(Y) } },
		);
		try {
			const batchNote = () => page.d.querySelector<HTMLTextAreaElement>('[data-a2ui-id="batch-note"] textarea')!;
			const batchSubmit = () => page.d.querySelector<HTMLButtonElement>('[data-a2ui-id="batch-submit"]')!;
			await waitFor(
				() => page.d.querySelector('#feedbackWork .a2ui-host[data-item="i1"] input[value="a"]') && batchNote(),
			);
			page.d.querySelector<HTMLInputElement>('#feedbackWork .a2ui-host[data-item="i1"] input[value="a"]')!.click();
			batchNote().value = "tab A note";
			batchNote().dispatchEvent(new page.w.Event("input", { bubbles: true }));
			await waitFor(() => !batchSubmit().disabled);
			batchSubmit().click();
			await waitFor(() => page.posts.length === 1);

			// Switch away while the POST is in flight; another tab writes different words to the shared store.
			page.handle.applyPlace({ kind: "session", id: Y });
			await waitFor(() => page.note() !== null);
			page.w.localStorage.setItem(
				`roam:walkr:p:walkr-feedback:draft:${F}`,
				JSON.stringify({ items: {}, note: "tab B note" }),
			);

			const v = page.views[F] as ReturnType<typeof makeFeedbackSession>;
			v.status = "partial";
			v.revision = 2;
			v.updatedAt = "2026-01-01T00:01:00Z";
			v.items[0]!.response = { decision: "submit", pick: "b", comment: "other person" };
			settle({
				kind: "answer",
				status: 200,
				body: {
					view: structuredClone(v),
					result: { outcome: "already-submitted", replay: true, status: "partial", itemIds: [] },
				},
			});
			await waitFor(() => page.unsent.length > 0);
			assert.ok(page.unsent.some((entry) => entry.parts.some((p) => p.text === "tab A note")));
			assert.equal(page.stored(F), "tab B note");
			page.handle.applyPlace({ kind: "session", id: F });
			await waitFor(() => batchNote()?.value === "tab B note");
			assert.equal(batchNote().value, "tab B note");
		} finally {
			page.cleanup();
		}
	});

	it("moves another tab's stored Compare words to the strip when this tab's submit is accepted", async () => {
		const page = await bootPage((req, views) => {
			const x = views[X]!;
			const body = req.body as Record<string, unknown>;
			x.status = "submitted";
			x.revision = 2;
			x.updatedAt = "2026-01-01T00:01:00Z";
			x.result = {
				actionId: body.actionId,
				pick: body.pick,
				comments: body.comments ?? {},
				note: body.note ?? null,
				submittedAt: x.updatedAt,
			};
			return {
				kind: "answer",
				status: 200,
				body: {
					view: structuredClone(x),
					result: { outcome: "submitted", replay: false, result: x.result },
				},
			};
		});
		try {
			page.pick("a");
			page.type("tab A words");
			await waitFor(() => page.stored(X) === "tab A words");
			page.w.localStorage.setItem(
				`roam:walkr:p:walkr-compare:draft:${X}`,
				JSON.stringify({
					pick: "b",
					none: false,
					next: "",
					chose: true,
					note: "tab B words",
					comments: {},
					pickr: [],
				}),
			);
			page.submit();
			await waitFor(() => page.stored(X) === null && page.posts.length === 1);
			const texts = page.unsent.flatMap((entry) => entry.parts.map((part) => part.text));
			assert.ok(texts.includes("tab B words"));
			assert.ok(texts.includes("B"));
			assert.ok(!texts.includes("tab A words"));
		} finally {
			page.cleanup();
		}
	});

	it("keeps a newer stored Compare draft when a remounted frame joins an in-flight submit", async () => {
		const storage = makeMemoryStorage();
		const views: Record<string, AnyView> = { [X]: makeSession(X), [Y]: makeSession(Y) };
		let settle!: (answer: FramePassAnswer) => void;
		const postPromise = new Promise<FramePassAnswer>((resolve) => {
			settle = resolve;
		});
		const pageA = await bootPage(() => postPromise, { views, storage });
		let sentBody: Record<string, unknown>;
		try {
			pageA.pick("a");
			pageA.type("tab A words");
			pageA.submit();
			await waitFor(() => pageA.posts.length === 1);
			sentBody = pageA.posts[0]!.body as Record<string, unknown>;
		} finally {
			pageA.cleanup();
		}

		// Another tab saves newer words while this frame is away.
		storage.data.set(
			`roam:walkr:p:walkr-compare:draft:${X}`,
			JSON.stringify({
				pick: "b",
				none: false,
				next: "",
				chose: true,
				note: "tab B words",
				comments: {},
				pickr: [],
			}),
		);

		const req = actionRequestOf({ mode: "compare", op: "submit", sessionId: X, body: sentBody })!;
		const pageB = await bootPage(() => postPromise, {
			views,
			storage,
			pendingPosts: [{ request: req, title: "Ta", isRetry: false }],
		});
		try {
			await waitFor(() => pageB.posts.length === 1);
			const x = views[X]!;
			x.status = "submitted";
			x.revision = 2;
			x.updatedAt = "2026-01-01T00:01:00Z";
			x.result = {
				actionId: sentBody.actionId,
				pick: sentBody.pick,
				comments: sentBody.comments ?? {},
				note: sentBody.note ?? null,
				submittedAt: x.updatedAt,
			};
			settle({
				kind: "answer",
				status: 200,
				body: {
					view: structuredClone(x),
					result: { outcome: "submitted", replay: false, result: x.result },
				},
			});
			await waitFor(() => pageB.results.some((r) => r.kind === "sent") && pageB.stored(X) === null);
			const texts = pageB.unsent.flatMap((entry) => entry.parts.map((part) => part.text));
			assert.ok(texts.includes("tab B words"));
			assert.ok(texts.includes("B"));
			assert.ok(!texts.includes("tab A words"));
		} finally {
			pageB.cleanup();
		}
	});

	it("moves refused off-screen Feedback words to the strip while keeping another tab's stored draft", async () => {
		const fb = makeFeedbackSession(F);
		const fbKey = `roam:walkr:p:walkr-feedback:draft:${F}`;
		let settle!: (answer: FramePassAnswer) => void;
		const page = await bootPage(
			() =>
				new Promise<FramePassAnswer>((resolve) => {
					settle = resolve;
				}),
			{ initialId: F, views: { [F]: fb, [Y]: makeSession(Y) } },
		);
		try {
			const i1Card = () => page.d.querySelector<HTMLElement>('#feedbackWork .a2ui-host[data-item="i1"]')!;
			await waitFor(
				() => i1Card()?.querySelector<HTMLInputElement>('input[value="a"]') && i1Card()?.querySelector("textarea"),
			);
			i1Card().querySelector<HTMLInputElement>('input[value="a"]')!.click();
			const ta = i1Card().querySelector<HTMLTextAreaElement>("textarea")!;
			ta.value = "tab A words";
			ta.dispatchEvent(new page.w.Event("input", { bubbles: true }));
			await waitFor(() => page.w.localStorage.getItem(fbKey)?.includes("tab A words"));

			// A second tab overwrites the shared store with its own words before tab A submits and leaves.
			page.w.localStorage.setItem(
				fbKey,
				JSON.stringify({
					items: { i1: { pick: "a", comment: "tab B words", includeBatch: false, pickr: [], round: 1 } },
					note: "",
				}),
			);
			await waitFor(() => !i1Card().querySelector<HTMLButtonElement>('[data-a2ui-id="act-submit"]')!.disabled);
			i1Card().querySelector<HTMLButtonElement>('[data-a2ui-id="act-submit"]')!.click();
			await waitFor(() => page.posts.length === 1);

			page.handle.applyPlace({ kind: "session", id: Y });
			await waitFor(() => page.note() !== null);
			settle({
				kind: "answer",
				status: 400,
				body: { error: { code: "INVALID_REQUEST", message: "refused" } },
			});
			await waitFor(() => page.results.some((r) => r.kind === "failed" && r.message.includes("refused")));

			const texts = page.unsent.flatMap((entry) => entry.parts.map((part) => part.text));
			assert.ok(texts.includes("tab A words"));
			assert.ok(!texts.includes("tab B words"));
			const stored = page.w.localStorage.getItem(fbKey);
			assert.ok(stored?.includes("tab B words") && !stored.includes("tab A words"));
		} finally {
			page.cleanup();
		}
	});

	it("leaves the strip empty after a normal Compare Submit with a selected suggestion card", async () => {
		const cmpKey = `roam:walkr:p:walkr-compare:draft:${X}`;
		const withSuggestions = {
			...makeSession(X),
			round: 1,
			nextRounds: [
				{ roundId: "s1", label: "Try s1", summary: "First suggestion" },
				{ roundId: "s2", label: "Try s2", summary: "Second suggestion" },
			],
		};
		const page = await bootPage(
			(req, views) => {
				const x = views[X]!;
				const body = req.body as Record<string, unknown>;
				x.status = "submitted";
				x.revision = 2;
				x.updatedAt = "2026-01-01T00:01:00Z";
				x.result = {
					actionId: body.actionId,
					pick: body.pick,
					comments: body.comments ?? {},
					note: body.note ?? null,
					...(typeof body.nextRound === "string" ? { nextRound: body.nextRound } : {}),
					submittedAt: x.updatedAt,
				};
				return {
					kind: "answer",
					status: 200,
					body: {
						view: structuredClone(x),
						result: { outcome: "submitted", replay: false, result: x.result },
					},
				};
			},
			{ initialId: X, views: { [X]: withSuggestions, [Y]: makeSession(Y) } },
		);
		try {
			page.pick("a");
			page.type("my note");
			await waitFor(() =>
				[...page.d.querySelectorAll<HTMLInputElement>("#decision input")].some((el) => el.value === "s1"),
			);
			page.pick("s1");
			await waitFor(() => page.w.localStorage.getItem(cmpKey)?.includes('"next":"s1"'));
			page.submit();
			await waitFor(() => page.posts.length === 1 && page.stored(X) === null);
			assert.equal(page.unsent.length, 0);
		} finally {
			page.cleanup();
		}
	});
});
