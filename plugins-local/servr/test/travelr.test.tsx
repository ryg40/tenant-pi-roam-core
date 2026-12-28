// Travelr updates open repository cards and earlier sessions when a new snapshot arrives without losing sessions.

import assert from "node:assert/strict";
import { afterEach, describe, it } from "node:test";
import { allow, constant, BACKGROUND_CONTEXT as context, type EpochMs } from "@earendil-works/pi-roam/v1";
import { ids } from "@earendil-works/pi-roam/v1/testing";
import { type PageStandIns, pageStandIns, type StandIn, standInValue } from "@earendil-works/pi-roam/v1/testing/page";
import { waitFor } from "@testing-library/dom";
import type { TravelrShown } from "../hold.ts";
import {
	type ReadState,
	type TravelrFirstView,
	type TravelrInitiativeTree,
	TravelrOverview,
	type TravelrRepoCard,
	type TravelrSession,
} from "../travelr-own.ts";
import { TravelrView } from "../travelr-view.tsx";

let page: PageStandIns;
afterEach(() => page?.close(context));

function cursorOf(session: TravelrSession): string {
	return Buffer.from(JSON.stringify([session.endedAt, session.sessionKey]), "utf8").toString("base64url");
}

function makeSession(index: number): TravelrSession {
	const endedAt = new Date(Date.UTC(2026, 0, 10, 12, 0) - index * 60_000).toISOString().replace(".000Z", "Z");
	return {
		sessionKey: `s-${String(index).padStart(2, "0")}`,
		endedAt,
		repo: "demo-repo",
		host: "box-a",
		outcome: `Outcome ${String(index).padStart(2, "0")}`,
		state: "ok",
		source: null,
	};
}

function snapshotOf(
	sessions: readonly TravelrSession[],
	nextStep: string,
): {
	readonly view: TravelrFirstView;
	readonly card: TravelrRepoCard;
	readonly sessions: readonly TravelrSession[];
} {
	const first = sessions.slice(0, 8);
	const last = first.at(-1);
	const repo = {
		name: "demo-repo",
		hosts: ["box-a"],
		lastSessionAt: sessions[0]?.endedAt ?? "",
		isFailed: false,
		isQuiet: false,
		workstreamCount: 1,
		issueCount: 0,
		staleCount: 0,
		unsortedIssueCount: 0,
		nextStep,
	};
	const card: TravelrRepoCard = {
		repo,
		latestSession: sessions[0] ?? null,
		workstreams: [
			{
				id: "ws-1",
				title: "Main track",
				purpose: "Keep data fresh",
				stage: "in progress",
				stageNote: null,
				initiative: "init-a",
				initiativeName: "Init A",
				initiativeColor: "teal",
				repos: ["demo-repo"],
				primaryRepo: "demo-repo",
				milestone: null,
				milestoneDate: null,
				milestoneSource: null,
				nextStep,
				updatedAt: sessions[0]?.endedAt ?? "",
				issues: [],
			},
		],
		unsortedIssues: [],
		issuesRead: { state: "ok", readAt: "2026-01-10T11:55:00Z" },
	};
	const initiative = {
		id: "init-a",
		name: "Init A",
		goal: "Ship it",
		color: "teal" as const,
		isUnsorted: false,
		stateWord: "moving" as const,
		stages: [{ stage: "in progress" as const, count: 1 }],
		total: 1,
		activeTotal: 1,
		landed: 0,
		issueTotal: 0,
		staleTotal: 0,
		dimTotal: 0,
		repos: ["demo-repo"],
		latest: null,
	};
	return {
		sessions,
		card,
		view: {
			summary: {
				generatedAt: sessions[0]?.endedAt ?? "",
				pageStale: false,
				staleIssueDays: 14,
				counts: {
					sessions: sessions.length,
					failedSessions: 0,
					initiatives: 1,
					repos: 1,
					workstreams: 1,
					issues: 0,
					staleIssues: 0,
					proposals: 0,
				},
				initiatives: [initiative],
				repos: [repo],
				sessions: [...first],
				sessionsNext: sessions.length > first.length && last !== undefined ? cursorOf(last) : null,
			},
			stale: { staleIssueDays: 14, counts: { merged: 0, inactive: 0, drift: 0 }, items: [] },
			proposals: { items: [] },
			leadInitiative: { initiative, workstreams: card.workstreams },
		},
	};
}

function expectOutcomes(shadow: ShadowRoot, sessions: readonly TravelrSession[]) {
	const shown = [...shadow.querySelectorAll(".session-row")].map(
		(el) => /Outcome \d+/.exec(el.textContent ?? "")?.[0] ?? "",
	);
	assert.deepEqual(
		shown,
		sessions.map((s) => s.outcome),
	);
}

async function mountOverview(
	initial: ReturnType<typeof snapshotOf>,
	initiative?: (id: string, current: ReturnType<typeof snapshotOf>) => Promise<TravelrInitiativeTree | null>,
) {
	let current = initial;
	const overview = standInValue<TravelrFirstView | null>(current.view);
	const read = standInValue<ReadState>({ kind: "read", at: 1 as EpochMs, failure: null });
	const travelr: StandIn = {
		serve: (host) =>
			host.serve(
				TravelrOverview,
				(_params, _principal, _admitted, self) => ({
					read: read.watch(self),
					// Mirror `travelr-server.ts` `own.derive`: Chord diffs revisions and preserves unchanged subtrees.
					overview: self.derive([overview.watch(self)], ([view]) => view),
					refresh: async () => null,
					sessions: async (cursor) => {
						let after: readonly TravelrSession[] = current.sessions;
						if (cursor !== null) {
							const [endedAt, sessionKey] = JSON.parse(Buffer.from(cursor, "base64url").toString("utf8")) as [
								string,
								string,
							];
							const found = after.findLastIndex((s) => s.endedAt === endedAt && s.sessionKey === sessionKey);
							const markMs = Date.parse(endedAt);
							after =
								found !== -1
									? after.slice(found + 1)
									: after.filter((s) => {
											const ms = Date.parse(s.endedAt);
											return ms < markMs || (ms === markMs && s.sessionKey < sessionKey);
										});
						}
						const items = after.slice(0, 50);
						const last = items.at(-1);
						return {
							items: [...items],
							next: after.length > items.length && last !== undefined ? cursorOf(last) : null,
						};
					},
					repo: async (name) => (name === current.card.repo.name ? current.card : null),
					initiative: async (id) =>
						initiative !== undefined
							? initiative(id, current)
							: id === current.view.leadInitiative?.initiative.id
								? current.view.leadInitiative
								: null,
				}),
				{ admit: () => constant(allow({})) },
			),
	};

	page = await pageStandIns(
		{ as: { person: ids.person("anna"), name: "Anna", owner: true }, serve: [travelr] },
		context,
	);
	const route = { value: { kind: "overview" } as TravelrShown, inner: [], go: () => {}, replace: () => {} };
	page.render(<TravelrView focus={null} path={[]} root={null} route={route} />);

	const shadow = await waitFor(() => {
		const root = document.querySelector("[data-travelr-ui]")?.shadowRoot ?? null;
		if (root === null || root.querySelector(".repo-card-details") === null) throw new Error("overview not rendered");
		return root;
	});

	let rev = 1;
	const setServer = (next: ReturnType<typeof snapshotOf>) => {
		current = next;
	};
	const push = (next: ReturnType<typeof snapshotOf>) => {
		current = next;
		overview.set(current.view);
		read.set({ kind: "read", at: ++rev as EpochMs, failure: null });
	};
	return { shadow, push, setServer, current: () => current };
}

describe("Travelr live updates", () => {
	it("refreshes an open repository card and earlier sessions on a new snapshot without losing a session", async () => {
		const { shadow, push, current } = await mountOverview(
			snapshotOf(
				Array.from({ length: 12 }, (_, i) => makeSession(i + 1)),
				"OLD-STEP",
			),
		);

		const repoDetails = shadow.querySelector<HTMLDetailsElement>(".repo-card-details");
		assert.ok(repoDetails !== null);
		repoDetails.open = true;
		repoDetails.dispatchEvent(new Event("toggle"));
		await waitFor(() => assert.match(shadow.querySelector(".ws-next")?.textContent ?? "", /OLD-STEP/));

		const sessionsDetails = shadow.querySelector<HTMLDetailsElement>("details.sessions-more");
		assert.ok(sessionsDetails !== null);
		sessionsDetails.open = true;
		sessionsDetails.dispatchEvent(new Event("toggle"));
		await waitFor(() => expectOutcomes(shadow, current().sessions));

		// Send a new snapshot with one new session at the top (pushing s-08 into earlier sessions) and a new nextStep.
		push(
			snapshotOf(
				Array.from({ length: 13 }, (_, i) => makeSession(i)),
				"NEW-STEP",
			),
		);

		await waitFor(() => {
			const updatedRepo = shadow.querySelector<HTMLDetailsElement>(".repo-card-details");
			const updatedSessions = shadow.querySelector<HTMLDetailsElement>("details.sessions-more");
			assert.ok(updatedRepo !== null);
			assert.ok(updatedRepo.isConnected && updatedRepo.open);
			assert.ok(updatedSessions?.isConnected && updatedSessions.open);
			assert.match(updatedRepo.querySelector(".ws-next")?.textContent ?? "", /NEW-STEP/);
			expectOutcomes(shadow, current().sessions);
		});
		assert.deepEqual(page.errors, []);
	});

	it("updates earlier sessions when a new snapshot has fewer rows and keeps Load next 50 working", async () => {
		const { shadow, push, current } = await mountOverview(
			snapshotOf(
				Array.from({ length: 58 }, (_, i) => makeSession(i + 1)),
				"STEP-1",
			),
		);

		const sessionsDetails = shadow.querySelector<HTMLDetailsElement>("details.sessions-more");
		assert.ok(sessionsDetails !== null);
		sessionsDetails.open = true;
		sessionsDetails.dispatchEvent(new Event("toggle"));
		await waitFor(() => expectOutcomes(shadow, current().sessions));

		// Shrink while > 30 earlier sessions remain (50 -> 47 earlier rows).
		push(
			snapshotOf(
				Array.from({ length: 55 }, (_, i) => makeSession(i)),
				"STEP-2",
			),
		);
		await waitFor(() => expectOutcomes(shadow, current().sessions));

		// A later snapshot with another page keeps the Load next 50 button working.
		push(
			snapshotOf(
				Array.from({ length: 62 }, (_, i) => makeSession(i)),
				"STEP-3",
			),
		);
		const button = await waitFor(() => {
			const btn = shadow.querySelector<HTMLButtonElement>(".load-more-bar button");
			assert.ok(btn !== null && !btn.disabled);
			return btn;
		});
		const shownCount = shadow.querySelectorAll(".session-row").length;
		assert.ok(shownCount < current().sessions.length);
		expectOutcomes(shadow, current().sessions.slice(0, shownCount));
		button.click();
		await waitFor(() => expectOutcomes(shadow, current().sessions));
		assert.deepEqual(page.errors, []);
	});

	it("recovers when Load next 50 runs after the server replaced data without the last shown session", async () => {
		const initial = snapshotOf(
			Array.from({ length: 120 }, (_, i) => makeSession(i + 1)),
			"STEP-1",
		);
		const { shadow, push, setServer } = await mountOverview(initial);

		const sessionsDetails = shadow.querySelector<HTMLDetailsElement>("details.sessions-more");
		assert.ok(sessionsDetails !== null);
		sessionsDetails.open = true;
		sessionsDetails.dispatchEvent(new Event("toggle"));
		const button = await waitFor(() => {
			assert.ok(shadow.querySelectorAll(".sessions-more .session-row").length > 0);
			const btn = shadow.querySelector<HTMLButtonElement>(".load-more-bar button");
			assert.ok(btn !== null && !btn.disabled);
			return btn;
		});
		const shownBefore = shadow.querySelectorAll(".session-row").length;
		const lastShown = initial.sessions[shownBefore - 1];
		assert.ok(lastShown !== undefined);

		// Server already holds newer data where the last shown session (cursor target) is gone, before the snapshot arrives.
		const newer = snapshotOf(
			Array.from({ length: 121 }, (_, i) => makeSession(i)).filter((s) => s.sessionKey !== lastShown.sessionKey),
			"STEP-2",
		);
		setServer(newer);
		button.click();

		const shownCount = await waitFor(() => {
			const count = shadow.querySelectorAll(".session-row").length;
			assert.ok(count > shownBefore);
			const btn = shadow.querySelector<HTMLButtonElement>(".load-more-bar button");
			assert.ok(btn !== null && !btn.disabled);
			return count;
		});
		expectOutcomes(shadow, [
			...initial.sessions.slice(0, shownBefore),
			...newer.sessions.filter((s) => s.endedAt < lastShown.endedAt).slice(0, shownCount - shownBefore),
		]);
		assert.deepEqual(page.errors, []);

		push(newer);
		const afterPush = await waitFor(() => {
			assert.ok(!(shadow.textContent ?? "").includes(lastShown.outcome));
			const btn = shadow.querySelector<HTMLButtonElement>(".load-more-bar button");
			assert.ok(btn !== null && !btn.disabled);
			return btn;
		});
		afterPush.click();
		await waitFor(() => expectOutcomes(shadow, newer.sessions));
		assert.deepEqual(page.errors, []);
	});

	it("loads a chosen initiative path tree when a read with only a new generatedAt arrives in flight", async () => {
		const base = snapshotOf(
			Array.from({ length: 8 }, (_, i) => makeSession(i + 1)),
			"STEP-1",
		);
		const lead = base.view.summary.initiatives[0];
		const workstream = base.card.workstreams[0];
		assert.ok(lead !== undefined && workstream !== undefined);
		const second = { ...lead, id: "init-b", name: "Init B", goal: "Second goal" };
		const initial: ReturnType<typeof snapshotOf> = {
			...base,
			view: {
				...base.view,
				summary: {
					...base.view.summary,
					counts: { ...base.view.summary.counts, initiatives: 2 },
					initiatives: [lead, second],
				},
			},
		};
		const treeOf = (title: string): TravelrInitiativeTree => ({
			initiative: second,
			workstreams: [{ ...workstream, id: "ws-b", title, initiative: second.id, initiativeName: second.name }],
		});
		const firstStarted = Promise.withResolvers<void>();
		const firstGate = Promise.withResolvers<void>();
		let calls = 0;
		const { shadow, push } = await mountOverview(initial, async (id) => {
			if (id !== second.id) return initial.view.leadInitiative;
			const call = ++calls;
			if (call === 1) {
				firstStarted.resolve();
				await firstGate.promise;
				return treeOf("Old second path");
			}
			return treeOf("Fresh second path");
		});

		const choose = [...shadow.querySelectorAll<HTMLButtonElement>(".init-name button")].find(
			(button) => button.textContent?.trim() === second.name,
		);
		assert.ok(choose !== undefined);
		choose.click();
		await firstStarted.promise;
		await waitFor(() =>
			assert.match(shadow.querySelector(".init-block.focused")?.textContent ?? "", /Loading path tree/),
		);

		const nextGeneratedAt = "2026-01-10T12:05:00Z";
		const nextView: TravelrFirstView = structuredClone({
			...initial.view,
			summary: { ...initial.view.summary, generatedAt: nextGeneratedAt },
		});
		push({ ...initial, view: nextView });
		await waitFor(() => assert.ok(shadow.querySelector(`time[datetime="${nextGeneratedAt}"]`) !== null));

		firstGate.resolve();
		await waitFor(() => {
			const focused = shadow.querySelector(".init-block.focused")?.textContent ?? "";
			assert.match(focused, /Fresh second path/);
			assert.doesNotMatch(focused, /Loading path tree/);
		});
		assert.deepEqual(page.errors, []);
	});
});
