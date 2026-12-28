// Render bounds and press-to-switch for `RailPanelView` in `tenant.hc-agents`.
import assert from "node:assert/strict";
import { afterEach, it } from "node:test";
import { allow, constant, BACKGROUND_CONTEXT as context, type EpochMs } from "@earendil-works/pi-roam/v1";
import { DESKTOP, ids } from "@earendil-works/pi-roam/v1/testing";
import { type PageStandIns, pageStandIns, standInValue } from "@earendil-works/pi-roam/v1/testing/page";
import { fireEvent, waitFor } from "@testing-library/dom";
import { type Agent, type Call, HcAgents, type Overview, type Unseen } from "../own.ts";
import { RailPanelView } from "../rail-panel.tsx";

let page: PageStandIns | undefined;

afterEach(async () => {
	if (page !== undefined) {
		await page.close(context);
		page = undefined;
	}
});

function makeAgents(count: number, override: Readonly<Record<string, Partial<Agent>>> = {}): Overview {
	const agents: Agent[] = [];
	for (let i = 1; i <= count; i++) {
		const address = `t${i}`;
		agents.push({
			address,
			group: i <= 10 ? "working" : i <= 16 ? "done" : i <= 20 ? "needs-you" : "idle",
			pinned: false,
			title: `agent-${i}`,
			program: "pi",
			space: `space-${(i % 5) + 1}`,
			machine: "",
			folder: `/work/${i}`,
			since: 1000 as EpochMs,
			turn: 0,
			quiet: false,
			commandr: false,
			...override[address],
		});
	}
	return { kind: "live", machines: [], agents };
}

it("re-renders only the changed AgentRow out of 26 agents and switches on primary mouse press", async (testCtx) => {
	const overview = standInValue<Overview>(makeAgents(26));
	const needsYou = standInValue<number | null>(4);
	const unseen = standInValue<Unseen[]>([]);
	const used: string[] = [];
	page = await pageStandIns(
		{
			as: { person: ids.person("anna"), name: "Anna", owner: true },
			viewport: DESKTOP,
			serve: [
				{
					serve: (host) =>
						host.serve(
							HcAgents,
							(_params, _who, _admitted, self) => ({
								overview: overview.watch(self),
								needsYou: needsYou.watch(self),
								unseen: unseen.watch(self),
								called: self.events<Call>(),
								looked: async () => ({}),
							}),
							{ admit: () => constant(allow({})) },
						),
				},
			],
		},
		context,
	);
	page.render(<RailPanelView onUse={(address) => used.push(address)} />);
	await waitFor(() => assert.ok(document.querySelector('[data-hc-agents-rail-row="t1"]') !== null));

	// Clear initial renders.
	page.rendered("AgentRow");
	page.rendered("GroupShown");

	// Update 1 of 26 agents with a fresh cloned Overview (as over WebSocket).
	overview.set(structuredClone(makeAgents(26, { t3: { title: "agent-3-updated" } })));
	await waitFor(() =>
		assert.ok(document.querySelector('[data-hc-agents-rail-row="t3"]')?.textContent?.includes("agent-3-updated")),
	);
	const rowsRendered = page.rendered("AgentRow");
	const groupsRendered = page.rendered("GroupShown");
	testCtx.diagnostic(`AGENTS_METRICS: rows=${rowsRendered.length} groups=${groupsRendered.length}`);
	assert.deepEqual(rowsRendered, ["t3"], "only the changed AgentRow re-renders");
	assert.deepEqual(groupsRendered, ["working"], "only the changed group re-renders");

	// Primary mouse press acts immediately before click, prevents default, and suppresses trailing click.
	const row = document.querySelector<HTMLElement>('[data-hc-agents-rail-row="t2"]')!;
	const down = new PointerEvent("pointerdown", {
		bubbles: true,
		cancelable: true,
		pointerType: "mouse",
		button: 0,
	});
	row.dispatchEvent(down);
	assert.equal(down.defaultPrevented, true, "primary mouse pointerdown prevents default");
	assert.deepEqual(used, ["t2"], "onUse fires on primary mouse pointerdown before click");
	const mousedown = new MouseEvent("mousedown", { bubbles: true, cancelable: true, button: 0 });
	row.dispatchEvent(mousedown);
	assert.equal(mousedown.defaultPrevented, true, "primary mousedown prevents default");
	window.dispatchEvent(new PointerEvent("pointerup", { bubbles: true, pointerType: "mouse", button: 0 }));
	fireEvent.click(row);
	assert.deepEqual(used, ["t2"], "trailing click does not fire onUse a second time");

	// Touch pointerdown does not fire; click does.
	const row4 = document.querySelector<HTMLElement>('[data-hc-agents-rail-row="t4"]')!;
	const touchDown = new PointerEvent("pointerdown", {
		bubbles: true,
		cancelable: true,
		pointerType: "touch",
		button: 0,
	});
	row4.dispatchEvent(touchDown);
	assert.equal(touchDown.defaultPrevented, false);
	assert.deepEqual(used, ["t2"]);
	fireEvent.click(row4);
	assert.deepEqual(used, ["t2", "t4"]);

	// Keyboard click fires normally.
	const row5 = document.querySelector<HTMLElement>('[data-hc-agents-rail-row="t5"]')!;
	fireEvent.click(row5);
	assert.deepEqual(used, ["t2", "t4", "t5"]);
	assert.deepEqual(page.errors, []);
});
