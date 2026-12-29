// Page behavior tests in jsdom over real `configuratr-ui.js` and `pageStandIns`:
// mixed-list UI lock, isolated concurrent mounts, draft + unknown-save survival across offline, and live push after "already in file".

import assert from "node:assert/strict";
import { afterEach, describe, it } from "node:test";
import {
	allow,
	type ConnectionState,
	constant,
	BACKGROUND_CONTEXT as context,
	contribute,
	defineFacet,
	type EpochMs,
	type PiRoamPrincipal,
	type PluginFacet,
} from "@earendil-works/pi-roam/v1";
import { ids } from "@earendil-works/pi-roam/v1/testing";
import { type PageStandIns, pageStandIns, type StandIn, standInValue } from "@earendil-works/pi-roam/v1/testing/page";
import { appView, PageConnection, plugin, slotOf, useHeld } from "@earendil-works/pi-roam/v1/web";
import { InHostedView } from "@earendil-works/pi-roam/v1/web/kit";
import { waitFor } from "@testing-library/dom";
import { eachHarness } from "../harnesses.ts";
import { SetupApp } from "../hold.ts";
import {
	type Accounts,
	AgentSetup,
	type Change,
	type Copy,
	type Failure,
	KitModules,
	type KnownList,
	type Modules,
	type Review,
	type Saved,
	type Setup,
} from "../own.ts";
import { ServrConfiguratr } from "../servr-configuratr.tsx";
import { SetupView } from "../setup-view.tsx";

const ROUTE = { value: "matrix" as const, inner: [] as const, go: () => {}, replace: () => {} };
const WindowApp = plugin("tenant.hc-window").app("window");
const BesideShown = plugin("tenant.hc-window").pageSlot<string | null>("beside-shown", { initial: null });

function shimShadowDom() {
	if (typeof CSSStyleSheet !== "undefined" && typeof CSSStyleSheet.prototype.replaceSync !== "function") {
		CSSStyleSheet.prototype.replaceSync = () => {};
	}
	if (typeof HTMLElement !== "undefined" && typeof HTMLElement.prototype.scrollIntoView !== "function") {
		HTMLElement.prototype.scrollIntoView = () => {};
	}
	if (typeof HTMLDialogElement !== "undefined" && typeof HTMLDialogElement.prototype.show !== "function") {
		HTMLDialogElement.prototype.show = function show(this: HTMLDialogElement) {
			this.setAttribute("open", "");
		};
		HTMLDialogElement.prototype.close = function close(this: HTMLDialogElement) {
			this.removeAttribute("open");
		};
	}
}

function makeSetup(overrides?: { readonly level?: string; readonly theme?: string }): Setup {
	const level = overrides?.level ?? "medium";
	const theme = overrides?.theme ?? "light";
	return {
		host: "test-host",
		note: "",
		catalog: "ok",
		harnesses: [{ id: "pi", short: "Pi", levels: ["low", "medium", "high"], lowest: null }],
		settings: [
			{
				harness: "pi",
				label: "Pi",
				path: "~/.pi/profiles/tenant-pi/settings.json",
				state: "ok",
				keys: [
					{ key: "defaultThinkingLevel", valueJson: JSON.stringify(level), explain: "x-core" },
					{ key: "theme", valueJson: JSON.stringify(theme), explain: "x-core" },
					{
						key: "enabledModels",
						valueJson: JSON.stringify(["openai/luna", { id: "custom" }]),
						explain: "x-core",
					},
				],
				controls: [
					{ key: "defaultThinkingLevel", explain: "x-core", kind: "choice", choices: ["low", "medium", "high"] },
					{ key: "theme", explain: "x-core", kind: "choice", choices: ["system", "dark", "light"] },
					{ key: "enabledModels", explain: "x-core", kind: "list" },
				],
			},
		],
		skills: [
			{
				name: "one",
				description: "Test skill",
				path: "skills/one",
				explain: "x-core",
				links: eachHarness(() => false),
				locks: eachHarness(() => null),
				hints: eachHarness(() => null),
			},
		],
		skillsEditable: true,
		skillsOff: null,
		models: [],
		modelsFile: { path: "~/.config/herdr-skill/models.json", state: "ok", current: [] },
		choices: { levels: ["low", "medium", "high"], herdrRoles: ["worker"], herdrHarnesses: ["pi"], herdrSlots: ["1"] },
		explanations: [{ id: "x-core", name: "core", title: "Core" }],
		hooks: [],
		unread: [],
	};
}

let page: PageStandIns;
afterEach(() => page?.close(context));

type SetupReadState =
	| { readonly kind: "reading" }
	| { readonly kind: "failed"; readonly failure: Failure }
	| { readonly kind: "read"; readonly value: Setup; readonly failure: Failure | null };

type ModulesReadState =
	| { readonly kind: "reading" }
	| { readonly kind: "failed"; readonly failure: Failure }
	| { readonly kind: "read"; readonly value: Modules; readonly failure: Failure | null };

async function openPage(opts?: {
	readonly review?: (change: Change) => Promise<Review>;
	readonly save?: (ticket: string) => Promise<Saved>;
	readonly copies?: () => Promise<Copy[]>;
	readonly onRefresh?: () => void;
	readonly serveModules?: boolean;
	readonly setup?: Setup;
	readonly known?: KnownList[];
}) {
	let clock = Date.now();
	const nextAt = () => ++clock as EpochMs;
	const setupState = standInValue<{ readonly read: SetupReadState; readonly readAt: EpochMs | null }>({
		read: { kind: "read", value: opts?.setup ?? makeSetup(), failure: null },
		readAt: nextAt(),
	});
	const accountsVal = standInValue<{ readonly kind: "read"; readonly value: Accounts[]; readonly failure: null }>({
		kind: "read",
		value: [],
		failure: null,
	});
	const modulesVal = standInValue<ModulesReadState>({
		kind: "read",
		value: { catalog: "ok", groups: [], error: null },
		failure: null,
	});
	const modulesAtVal = standInValue<EpochMs | null>(nextAt());
	const knownVal = standInValue<KnownList[] | null>(opts?.known ?? []);
	let connSetter: ((next: ConnectionState) => void) | undefined;
	const connFacet: PluginFacet<PiRoamPrincipal> = {
		// Sorts before `pi.page-connection` so `PageConnection` (`compose: ([first])`) reflects test online/offline flips.
		name: "a.conn",
		facet: defineFacet((host, self) => {
			contribute(host, "a.conn", (own) => {
				const state = own.writable<ConnectionState>("connected");
				connSetter = (next) => state.set(next);
				own.contribute(PageConnection, state);
			});
			appView(self, {
				id: WindowApp,
				title: { namespace: "test", key: "w", params: [] },
				icon: () => null,
				component: () => null,
				listed: false,
			});
		}),
	};
	const standIn: StandIn = {
		serve: (host) => {
			host.serve(
				AgentSetup,
				(_params, _principal, _admitted, self) => {
					const watched = setupState.watch(self);
					return {
						read: self.derive([watched], ([now]) => now.read),
						readAt: self.derive([watched], ([now]) => now.readAt),
						accounts: accountsVal.watch(self),
						refresh: async () => {
							opts?.onRefresh?.();
							const cur = setupState.value;
							if (cur.read.kind === "read" && cur.read.failure === null) {
								setupState.set({ read: cur.read, readAt: nextAt() });
							}
							const latest = setupState.value;
							return {
								readAt: latest.readAt,
								failure: latest.read.kind === "reading" ? null : latest.read.failure,
							};
						},
						explanation: async () => null,
						review: async (change) =>
							opts?.review
								? opts.review(change)
								: {
										ticket: `t-${change.kind}`,
										path: "settings.json",
										changed: true,
										lines: [{ sign: "+", text: "changed" }],
										rest: false,
									},
						copies: async () => (opts?.copies ? opts.copies() : []),
						save: async ({ ticket }) =>
							opts?.save
								? opts.save(ticket)
								: {
										path: "settings.json",
										changed: true,
										diff: [],
										backup: "bak",
										notDone: [],
										failed: [],
										error: null,
										read: { readAt: setupState.value.readAt, failure: null },
									},
					};
				},
				{ admit: () => constant(allow({})) },
			);
			if (opts?.serveModules !== false) {
				host.serve(
					KitModules,
					(_params, _principal, _admitted, self) => ({
						read: modulesVal.watch(self),
						readAt: modulesAtVal.watch(self),
						known: knownVal.watch(self),
						refresh: async () => null,
					}),
					{ admit: () => constant(allow({})) },
				);
			}
		},
	};
	page = await pageStandIns(
		{
			as: { person: ids.person("owner"), name: "Owner", owner: true },
			serve: [standIn],
			facets: [connFacet],
		},
		context,
	);
	slotOf(page.host, BesideShown).set(SetupApp);
	shimShadowDom();
	return {
		pushKnown: (lists: KnownList[] | null) => knownVal.set(lists),
		pushSetup: (setup?: Setup, at?: EpochMs) => {
			const read: SetupReadState =
				setup !== undefined ? { kind: "read", value: setup, failure: null } : setupState.value.read;
			setupState.set({ read, readAt: at ?? nextAt() });
		},
		setSetupRead: (next: SetupReadState) => setupState.set({ read: next, readAt: setupState.value.readAt }),
		setConnection: (next: ConnectionState) => connSetter?.(next),
		setShown: (shown: boolean) => slotOf(page.host, BesideShown).set(shown ? SetupApp : null),
	};
}

function shadowOf(index = 0): ShadowRoot {
	const hosts = [...document.querySelectorAll("[data-configuratr-ui]")];
	const root = hosts[index]?.shadowRoot;
	assert.ok(root, `expected shadow root at index ${index}`);
	return root;
}

function cellIn(root: ShadowRoot, prefix: string): HTMLButtonElement {
	const found = [...root.querySelectorAll<HTMLButtonElement>("button.cfm-cell")].find((button) =>
		button.getAttribute("aria-label")?.startsWith(prefix),
	);
	assert.ok(found, `expected cell starting with ${prefix}`);
	return found;
}

function TwoPanes({
	onReview,
	onSave,
}: {
	readonly onReview: (pane: "A" | "B", change: Change) => Review;
	readonly onSave: (pane: "A" | "B", ticket: string) => Saved;
}) {
	const setupHold = useHeld(AgentSetup, {}, ["read", "readAt", "accounts"]);
	const modulesHold = useHeld(KitModules, {}, ["read", "readAt", "known"]);
	if (setupHold.kind !== "ready" || setupHold.held.data.read.kind !== "read") return null;
	const { read, readAt, accounts } = setupHold.held.data;
	const modules = modulesHold.kind === "ready" ? modulesHold.held.data.read : ({ kind: "reading" } as const);
	const modulesAt = modulesHold.kind === "ready" ? modulesHold.held.data.readAt : null;
	const known = modulesHold.kind === "ready" ? (modulesHold.held.data.known ?? []) : [];
	const wrapHeld = (pane: "A" | "B") => ({
		...setupHold.held,
		plain: {
			...setupHold.held.plain,
			review: async (change: Change) => onReview(pane, change),
			save: async ({ ticket }: { readonly ticket: string }) => onSave(pane, ticket),
		},
	});
	return (
		<>
			<ServrConfiguratr
				accounts={accounts}
				held={wrapHeld("A") as typeof setupHold.held}
				initialSection={null}
				known={known}
				modules={modules}
				modulesAt={modulesAt}
				modulesHeld={modulesHold.kind === "ready" ? modulesHold.held : null}
				setup={read.value}
				setupAt={readAt ?? 0}
				setupFailure={read.failure}
			/>
			<ServrConfiguratr
				accounts={accounts}
				held={wrapHeld("B") as typeof setupHold.held}
				initialSection={null}
				known={known}
				modules={modules}
				modulesAt={modulesAt}
				modulesHeld={modulesHold.kind === "ready" ? modulesHold.held : null}
				setup={read.value}
				setupAt={readAt ?? 0}
				setupFailure={read.failure}
			/>
		</>
	);
}

describe("Configuratr page behavior", () => {
	it("two pages in one tab each save their own change", async () => {
		const saved: Partial<Record<"A" | "B", string>> = {};
		await openPage();
		page.render(
			<TwoPanes
				onReview={(pane, change) => ({
					ticket: `ticket-${pane}-${change.kind === "setting" ? change.key : change.kind}`,
					path: "settings.json",
					changed: true,
					lines: [{ sign: "+", text: `${pane}` }],
					rest: false,
				})}
				onSave={(pane, ticket) => {
					saved[pane] = ticket;
					return {
						path: "settings.json",
						changed: true,
						diff: [],
						backup: "bak",
						notDone: [],
						failed: [],
						error: null,
						read: { readAt: null, failure: null },
					};
				}}
			/>,
		);
		await waitFor(() =>
			assert.ok(shadowOf(0).querySelector(".cfm-table") && shadowOf(1).querySelector(".cfm-table")),
		);
		const rootA = shadowOf(0);
		const rootB = shadowOf(1);

		// Pane A edits defaultThinkingLevel -> high.
		cellIn(rootA, "defaultThinkingLevel for Pi").click();
		await waitFor(() => assert.ok(rootA.querySelector(".cfm-pop select")));
		const selA = rootA.querySelector<HTMLSelectElement>(".cfm-pop select")!;
		selA.value = "high";
		selA.dispatchEvent(new Event("change", { bubbles: true }));
		await waitFor(() => assert.ok(rootA.querySelector(".cfm-pop .cfm-diff")));

		// Pane B edits theme -> dark.
		cellIn(rootB, "theme for Pi").click();
		await waitFor(() => assert.ok(rootB.querySelector(".cfm-pop select")));
		const selB = rootB.querySelector<HTMLSelectElement>(".cfm-pop select")!;
		selB.value = "dark";
		selB.dispatchEvent(new Event("change", { bubbles: true }));
		await waitFor(() => assert.ok(rootB.querySelector(".cfm-pop .cfm-diff")));

		// Pressing "Save now" in Pane A saves Pane A's ticket without touching Pane B.
		rootA.querySelector<HTMLButtonElement>(".cfm-pop .cfm-main")!.click();
		await waitFor(() => assert.equal(saved.A, "ticket-A-defaultThinkingLevel"));
		assert.equal(saved.B, undefined);

		// Pressing "Save now" in Pane B saves Pane B's ticket.
		rootB.querySelector<HTMLButtonElement>(".cfm-pop .cfm-main")!.click();
		await waitFor(() => assert.equal(saved.B, "ticket-B-theme"));
	});

	it("keeps an open draft and an unknown save after a lost connection and dropped hold", async () => {
		const pendingSave = Promise.withResolvers<Saved>();
		const { pushSetup, setConnection, setShown } = await openPage({
			save: () => pendingSave.promise,
		});
		page.render(
			<InHostedView>
				<SetupView focus={null} path={[]} root={null} route={ROUTE} />
			</InHostedView>,
		);
		await waitFor(() => assert.ok(shadowOf().querySelector(".cfm-table")));
		const root = shadowOf();

		// Leave a draft open on theme.
		cellIn(root, "theme for Pi").click();
		await waitFor(() => assert.ok(root.querySelector(".cfm-pop select")));
		const selTheme = root.querySelector<HTMLSelectElement>(".cfm-pop select")!;
		selTheme.value = "dark";
		selTheme.dispatchEvent(new Event("change", { bubbles: true }));
		await waitFor(() => assert.ok(root.querySelector(".cfm-pop .cfm-diff")));

		// Start a save on defaultThinkingLevel, then lose connection and drop the hold before it answers.
		cellIn(root, "defaultThinkingLevel for Pi").click();
		await waitFor(() => assert.ok(root.querySelector(".cfm-pop select")));
		const selLevel = root.querySelector<HTMLSelectElement>(".cfm-pop select")!;
		selLevel.value = "high";
		selLevel.dispatchEvent(new Event("change", { bubbles: true }));
		await waitFor(() => assert.ok(root.querySelector(".cfm-pop .cfm-diff")));
		root.querySelector<HTMLButtonElement>(".cfm-pop .cfm-main")!.click();

		setConnection("waiting");
		setShown(false);
		pendingSave.reject(new Error("connection lost"));
		await waitFor(() => assert.ok(document.querySelector("[data-setup-offline]")));
		assert.ok(
			document.querySelector("[data-configuratr-ui]")?.hasAttribute("inert"),
			"must stay mounted and inert while offline and unheld",
		);
		await waitFor(() =>
			assert.equal(
				cellIn(root, "defaultThinkingLevel for Pi").querySelector(".cfm-text")?.textContent,
				"?",
				"unknown save mark must appear while kept mounted offline",
			),
		);

		// Reconnect and re-acquire the hold with a fresh read: drafts and `?` stay, and Reload resolves cleanly.
		setShown(true);
		setConnection("connected");
		pushSetup(makeSetup());
		await waitFor(() => assert.equal(document.querySelector("[data-configuratr-ui]")?.hasAttribute("inert"), false));
		const afterRoot = shadowOf();
		assert.ok(
			cellIn(afterRoot, "theme for Pi").classList.contains("cfm-draft"),
			"theme draft must survive reconnect",
		);
		assert.equal(
			cellIn(afterRoot, "defaultThinkingLevel for Pi").querySelector(".cfm-text")?.textContent,
			"?",
			"unknown save mark must survive reconnect",
		);
		const reloadBtn = afterRoot.querySelector<HTMLButtonElement>("button.cfm-reload");
		assert.ok(reloadBtn, "Reload button must appear next to unknown save");
		reloadBtn.click();
		await waitFor(() => {
			assert.ok(afterRoot.querySelector("button.cfm-reload") === null);
			assert.equal(cellIn(afterRoot, "defaultThinkingLevel for Pi").querySelector(".cfm-text")?.textContent, "high");
		});
	});

	it("locks a list containing a non-text object", async () => {
		await openPage();
		page.render(<SetupView focus={null} path={[]} root={null} route={ROUTE} />);
		await waitFor(() => assert.ok(shadowOf().querySelector(".cfm-table")));
		const root = shadowOf();
		const cell = cellIn(root, "enabledModels for Pi");
		assert.ok(cell.classList.contains("cfm-locked"), "mixed list must be locked");
		cell.click();
		await waitFor(() => assert.ok(root.querySelector(".cfm-pop")));
		assert.ok(root.querySelector(".cfm-pop .cfm-control") === null);
		assert.ok(root.querySelector(".cfm-pop .cfm-main") === null);
	});

	it("settles a confirmed value on the next good read, even with the same data", async () => {
		const { pushSetup } = await openPage({
			review: async () => ({
				ticket: "t-same",
				path: "settings.json",
				changed: false,
				lines: [],
				rest: false,
			}),
		});
		page.render(<SetupView focus={null} path={[]} root={null} route={ROUTE} />);
		await waitFor(() => assert.ok(shadowOf().querySelector(".cfm-table")));
		const root = shadowOf();

		// Preview reports unchanged (no save button enabled), setting confirmed to "high".
		const cell = cellIn(root, "defaultThinkingLevel for Pi");
		cell.click();
		await waitFor(() => assert.ok(root.querySelector(".cfm-pop select")));
		const sel = root.querySelector<HTMLSelectElement>(".cfm-pop select")!;
		sel.value = "high";
		sel.dispatchEvent(new Event("change", { bubbles: true }));
		await waitFor(() => {
			assert.equal(cell.querySelector(".cfm-text")?.textContent, "high");
			assert.equal(cell.classList.contains("cfm-draft"), false);
			assert.equal(root.querySelector(".cfm-pop .cfm-main")?.getAttribute("aria-disabled"), "true");
		});
		root.querySelector<HTMLButtonElement>(".cfm-pop .cfm-actions button:not(.cfm-main)")!.click();
		await waitFor(() => assert.ok(root.querySelector(".cfm-pop") === null));

		// Next good read advances only readAt (same setup object, as server.ts does for unchanged reads): confirmed must settle to "medium".
		pushSetup();
		await waitFor(() =>
			assert.equal(cellIn(root, "defaultThinkingLevel for Pi").querySelector(".cfm-text")?.textContent, "medium"),
		);
	});

	it("makes a new preview when a read brings another value for an open draft", async () => {
		let fileLevel = "medium";
		let savedTicket: string | undefined;
		const { pushSetup } = await openPage({
			review: async (change) => {
				const value = change.kind === "setting" ? String(change.value) : "";
				return {
					ticket: `t-${fileLevel}-${value}`,
					path: "settings.json",
					changed: true,
					lines: [
						{ sign: "-", text: `defaultThinkingLevel: "${fileLevel}"` },
						{ sign: "+", text: `defaultThinkingLevel: "${value}"` },
					],
					rest: false,
				};
			},
			save: async (ticket) => {
				savedTicket = ticket;
				return {
					path: "settings.json",
					changed: true,
					diff: [],
					backup: "bak",
					notDone: [],
					failed: [],
					error: null,
					read: { readAt: null, failure: null },
				};
			},
		});
		page.render(<SetupView focus={null} path={[]} root={null} route={ROUTE} />);
		await waitFor(() => assert.ok(shadowOf().querySelector(".cfm-table")));
		const root = shadowOf();

		cellIn(root, "defaultThinkingLevel for Pi").click();
		await waitFor(() => assert.ok(root.querySelector(".cfm-pop select")));
		const sel = root.querySelector<HTMLSelectElement>(".cfm-pop select")!;
		sel.value = "high";
		sel.dispatchEvent(new Event("change", { bubbles: true }));
		await waitFor(() =>
			assert.match(root.querySelector(".cfm-pop .cfm-diff")?.textContent ?? "", /defaultThinkingLevel: "medium"/),
		);

		fileLevel = "low";
		pushSetup(makeSetup({ level: "low" }));
		await waitFor(() =>
			assert.match(root.querySelector(".cfm-pop .cfm-diff")?.textContent ?? "", /defaultThinkingLevel: "low"/),
		);
		root.querySelector<HTMLButtonElement>(".cfm-pop .cfm-main")!.click();
		await waitFor(() => assert.equal(savedTicket, "t-low-high"));
	});

	it("draws the page once with no error while modules load and then fail", async () => {
		await openPage({ serveModules: false });
		page.render(<SetupView focus={null} path={[]} root={null} route={ROUTE} />);
		await waitFor(() => assert.ok(shadowOf().querySelector(".cfm-table")));
		assert.deepEqual(page.errors, []);
		await page.close(context);

		await openPage();
		page.behavior.failHolds(KitModules, "modules hold failed");
		page.render(<SetupView focus={null} path={[]} root={null} route={ROUTE} />);
		await waitFor(() => assert.ok(shadowOf().querySelector(".cfm-table")));
		await waitFor(() => assert.ok(shadowOf().querySelector(".cfm-alert")));
		assert.deepEqual(page.errors, []);
	});

	it("shows the failure and Retry and blocks edits when the first read after a restart fails", async () => {
		let recover = false;
		const { pushSetup, setSetupRead, setConnection, setShown } = await openPage({
			onRefresh: () => {
				if (recover) pushSetup(makeSetup({ level: "low" }));
			},
		});
		page.render(
			<InHostedView>
				<SetupView focus={null} path={[]} root={null} route={ROUTE} />
			</InHostedView>,
		);
		await waitFor(() => assert.ok(shadowOf().querySelector(".cfm-table")));

		// Hold drops and server restarts with a failing first read.
		setConnection("waiting");
		setShown(false);
		await waitFor(() => assert.ok(document.querySelector("[data-setup-offline]")));
		setSetupRead({ kind: "failed", failure: { why: "timeout", detail: "" } });
		setShown(true);
		setConnection("connected");

		await waitFor(() => assert.ok(document.querySelector("[data-setup-stale]")));
		assert.ok(document.querySelector("[data-setup-stale] [data-setup-retry]"));
		assert.equal(document.querySelector("[data-configuratr-ui]")?.hasAttribute("inert"), true);

		recover = true;
		document.querySelector<HTMLButtonElement>("[data-setup-retry]")!.click();
		await waitFor(() => {
			assert.ok(document.querySelector("[data-setup-stale]") === null);
			assert.equal(document.querySelector("[data-configuratr-ui]")?.hasAttribute("inert"), false);
			assert.equal(cellIn(shadowOf(), "defaultThinkingLevel for Pi").querySelector(".cfm-text")?.textContent, "low");
		});
	});

	/** A page whose Pi settings hold `defaultProvider`, with what it asked to review. */
	async function openProvider(known: KnownList[]) {
		const base = makeSetup();
		const [pi] = base.settings;
		assert.ok(pi);
		const setup: Setup = {
			...base,
			settings: [
				{
					...pi,
					keys: [
						...pi.keys,
						{ key: "defaultProvider", valueJson: JSON.stringify("not-listed"), explain: "x-core" },
					],
					controls: [...pi.controls, { key: "defaultProvider", explain: "x-core", kind: "text" }],
				},
			],
		};
		const reviewed: Change[] = [];
		const saved: string[] = [];
		const { pushKnown, pushSetup } = await openPage({
			known,
			setup,
			review: async (change) => {
				reviewed.push(change);
				return {
					ticket: change.kind === "setting" ? `ticket of ${change.value}` : "other",
					path: "settings.json",
					changed: true,
					lines: [{ sign: "+", text: "x" }],
					rest: false,
				};
			},
			save: async (ticket) => {
				saved.push(ticket);
				return {
					path: "settings.json",
					changed: true,
					diff: [],
					backup: null,
					notDone: [],
					failed: [],
					error: null,
					read: { readAt: null, failure: null },
				};
			},
		});
		page.render(<SetupView focus={null} path={[]} root={null} route={ROUTE} />);
		await waitFor(() => assert.ok(shadowOf().querySelector(".cfm-table")));
		const root = shadowOf();
		return {
			root,
			reviewed,
			saved,
			pushKnown,
			pushTheme: (theme: string) =>
				pushSetup({
					...setup,
					settings: setup.settings.map((file) => ({
						...file,
						keys: file.keys.map((row) =>
							row.key === "theme" ? { ...row, valueJson: JSON.stringify(theme) } : row,
						),
					})),
				}),
			open: async (field: "select" | "input", cell = "defaultProvider for Pi") => {
				cellIn(root, cell).click();
				return waitFor(() => {
					const found = root.querySelector<HTMLSelectElement | HTMLInputElement>(`.cfm-pop ${field}`);
					assert.ok(found);
					return found;
				});
			},
		};
	}
	const LISTS: KnownList[] = [
		{ harness: "pi", short: [], herdr: [], groups: [{ provider: "listed", models: ["one"] }] },
	];
	const provider = (value: string): Change => ({
		kind: "setting",
		harness: "pi",
		key: "defaultProvider",
		entry: null,
		value,
	});
	const enter = (field: HTMLInputElement | HTMLSelectElement, value: string, event: "input" | "change") => {
		field.value = value;
		field.dispatchEvent(new Event(event, { bubbles: true }));
	};

	it("keeps a value outside the list through an open, a cancel and a save of another field", async () => {
		const { root, reviewed, open } = await openProvider(LISTS);
		const field = await open("select");
		assert.equal(field.value, "not-listed");
		enter(field, "listed", "change");
		await waitFor(() => assert.deepEqual(reviewed, [provider("listed")]));
		root.querySelector<HTMLButtonElement>(".cfm-pop .cfm-actions button:not(.cfm-main)")!.click();
		await waitFor(() => assert.ok(root.querySelector(".cfm-pop") === null));

		enter(await open("select", "theme for Pi"), "dark", "change");
		await waitFor(() => assert.ok(root.querySelector(".cfm-pop .cfm-diff")));
		root.querySelector<HTMLButtonElement>(".cfm-pop .cfm-main")!.click();
		await waitFor(() => assert.ok(root.querySelector(".cfm-toast.cfm-ok")));
		assert.deepEqual(
			reviewed.map((change) => (change.kind === "setting" ? [change.key, change.value] : change.kind)),
			[
				["defaultProvider", "listed"],
				["theme", "dark"],
			],
		);
		assert.equal((await open("select")).value, "not-listed");
	});

	for (const [where, known] of [
		["after the last choice of the dropdown", LISTS],
		["without a list", []],
	] as const)
		it(`saves a text of the owner ${where}`, async () => {
			const { root, reviewed, saved, open } = await openProvider([...known]);
			if (known.length > 0) {
				const field = (await open("select")) as HTMLSelectElement;
				enter(field, field.options[field.options.length - 1]!.value, "change");
				await waitFor(() => assert.ok(root.querySelector(".cfm-pop input")));
				assert.deepEqual(reviewed, []);
			} else await open("input");
			enter(root.querySelector<HTMLInputElement>(".cfm-pop input")!, "my-own", "input");
			const save = () => root.querySelector<HTMLButtonElement>(".cfm-pop .cfm-main");
			await waitFor(() => assert.equal(save()?.getAttribute("aria-disabled"), "false"));
			save()!.click();
			await waitFor(() => assert.deepEqual(saved, ["ticket of my-own"]));
			assert.deepEqual(reviewed, [provider("my-own")]);
		});

	it("keeps the lists while a read runs, drops them after a read without a list, and does so beside an open edit", async () => {
		const { root, pushKnown, pushTheme, open } = await openProvider(LISTS);
		const marked = () => cellIn(root, "defaultProvider for Pi").classList.contains("cfm-odd");
		/** What the page holds after a push of `lists`: the theme behind it has arrived. */
		const after = async (lists: KnownList[] | null, theme: string) => {
			pushKnown(lists);
			pushTheme(theme);
			await waitFor(() => assert.equal(cellIn(root, "theme for Pi").querySelector(".cfm-text")?.textContent, theme));
			return marked();
		};
		assert.ok(marked());
		assert.equal(await after(null, "dark"), true);
		assert.equal(await after([], "light"), false);
		await open("input");

		// The model field of a role whose thinking level has a draft: in the popover, then in the sheet of its row.
		enter(await open("select", "Herdr worker.pi"), "high", "change");
		await waitFor(() => assert.ok(root.querySelector(".cfm-pop .cfm-diff")));
		for (const editor of [".cfm-pop", ".cfm-sheet"]) {
			if (editor === ".cfm-sheet")
				cellIn(root, "Herdr worker.pi").closest("tr")!.querySelector<HTMLButtonElement>(".cfm-name")!.click();
			const thinking = () => root.querySelector<HTMLSelectElement>(`${editor} select:not(.cfm-known)`)?.value;
			await waitFor(() => assert.equal(thinking(), "high"));
			await after(LISTS, "dark");
			assert.ok(root.querySelector(`${editor} .cfm-known`), editor);
			await after([], "light");
			assert.ok(root.querySelector(`${editor} .cfm-known`) === null, editor);
			assert.equal(thinking(), "high");
		}
	});

	it("keeps focus in a field outside the page when the list of copies reloads", async () => {
		let copies: Copy[] = [
			{
				copy: "settings.json.bak-20261227T010000Z",
				at: 1_700_000_000_000 as EpochMs,
				readable: true,
				changed: ["theme"],
			},
		];
		const { pushSetup } = await openPage({ copies: async () => copies });
		page.render(<SetupView focus={null} path={[]} root={null} route={ROUTE} />);
		await waitFor(() => assert.ok(shadowOf().querySelector(".cfm-table")));
		const root = shadowOf();

		const outside = document.createElement("textarea");
		document.body.append(outside);
		try {
			root.getElementById("row:saves:pi")!.click();
			await waitFor(() => assert.equal(root.querySelectorAll(".cfm-copy-item").length, 1));
			outside.focus();
			assert.ok(document.activeElement === outside, "outside field starts focused");

			copies = [
				{
					copy: "settings.json.bak-20261227T020000Z",
					at: 1_700_000_060_000 as EpochMs,
					readable: true,
					changed: ["defaultModel"],
				},
				...copies,
			];
			pushSetup(makeSetup());
			await waitFor(() => assert.equal(root.querySelectorAll(".cfm-copy-item").length, 2));
			assert.ok(
				document.activeElement === outside,
				`focus left outside field: ${document.activeElement?.tagName ?? "none"}`,
			);
		} finally {
			outside.remove();
		}
	});
});
