// The links on the Agents page and the way back to an agent from a notice.
import assert from "node:assert/strict";
import { afterEach, it } from "node:test";
import { allow, constant, BACKGROUND_CONTEXT as context, defineFacet, type EpochMs } from "@earendil-works/pi-roam/v1";
import { DESKTOP, ids } from "@earendil-works/pi-roam/v1/testing";
import { type PageStandIns, pageStandIns, standInValue } from "@earendil-works/pi-roam/v1/testing/page";
import { appView, componentOf, navigate, plugin, SmartToyIcon } from "@earendil-works/pi-roam/v1/web";
import { CodingScreen } from "@earendil-works/pi-roam/v1/web/coding";
import { waitFor } from "@testing-library/dom";
import { AgentsView } from "../agents-view.tsx";
import { useAgentPath } from "../hold.ts";
import { messages } from "../messages.ts";
import { type Agent, type Call, HcAgents, type Overview, type Unseen } from "../own.ts";

let page: PageStandIns | undefined;

afterEach(async () => {
	await page?.close(context);
	page = undefined;
});

const agent = (address: string, override: Partial<Agent> = {}): Agent => ({
	address,
	group: "idle",
	pinned: false,
	title: address,
	program: "pi",
	space: "",
	machine: "here",
	folder: "/work",
	since: 1000 as EpochMs,
	turn: 0,
	quiet: false,
	commandr: false,
	...override,
});

/** The pages that a row and the empty line link to: a link shows only while its plugin is there. */
const others = (
	[
		["tenant.hc-terminal", "terminal"],
		["tenant.hc-start", "start"],
	] as const
).map(([name, id]) => ({
	name,
	facet: defineFacet((_host, self) => {
		appView(self, {
			id: plugin(name).app(id),
			title: messages.message("title"),
			icon: SmartToyIcon,
			component: () => null,
			listed: false,
		});
	}),
}));

function Notice() {
	const path = useAgentPath();
	return (
		<button onClick={() => navigate(path("far/t2"))} type="button">
			Open
		</button>
	);
}

it("opens a notice in the app showing at the click, keeping the machine of the agent", async () => {
	page = await pageStandIns({ facets: others, components: [componentOf(CodingScreen, () => null)] }, context);
	page.render(<Notice />);
	const open = await page.screen.findByRole("button");
	for (const [at, to] of [
		["/?app=pi.coding.app", "/-/~hc/t/far/t2?app=pi.coding.app"],
		["/-/t1?app=tenant.hc-window.window", "/-/far/t2?app=tenant.hc-window.window"],
		["/", "/-/far/t2?app=tenant.hc-terminal.terminal"],
	] as const) {
		history.replaceState(null, "", at);
		await page.user.click(open);
		await waitFor(() => assert.equal(page?.history.url, to));
	}
});

it("opens the terminal from Coding without the plugin that shows chats there", async () => {
	page = await pageStandIns({ facets: others, address: "/?app=pi.coding.app" }, context);
	page.render(<Notice />);
	await page.user.click(await page.screen.findByRole("button"));
	await waitFor(() => assert.equal(page?.history.url, "/-/far/t2?app=tenant.hc-terminal.terminal"));
});

/** The page with these agents, once it shows the part of Commandr: that part. */
async function shown(agents: readonly Agent[]): Promise<Element> {
	const overview = standInValue<Overview>({ kind: "live", machines: [], agents: [...agents] });
	const needsYou = standInValue<number | null>(0);
	const unseen = standInValue<Unseen[]>([]);
	page = await pageStandIns(
		{
			as: { person: ids.person("anna"), name: "Anna", owner: true },
			viewport: DESKTOP,
			facets: others,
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
	page.render(
		<AgentsView
			focus={null}
			path={[]}
			root={null}
			route={{ value: undefined, inner: [], go: () => {}, replace: () => {} }}
		/>,
	);
	return await waitFor(() => {
		const part = document.querySelector("[data-hc-commandr]");
		assert.ok(part !== null);
		return part;
	});
}

const rowsIn = (part: ParentNode) =>
	[...part.querySelectorAll("[data-hc-agent]")].map((row) => row.getAttribute("data-hc-agent"));

it("shows Commandr one time, first and with a link to its terminal, while it is idle", async () => {
	const part = await shown([agent("t1", { group: "working" }), agent("far/t2", { commandr: true }), agent("t3")]);
	assert.deepEqual(rowsIn(part), ["far/t2"]);
	assert.deepEqual(rowsIn(document), ["far/t2", "t1", "t3"]);
	assert.match(part.querySelector("a[data-hc-agent-terminal]")?.getAttribute("href") ?? "", /far\/t2/);
	assert.ok(part.querySelector('[data-hc-agents-mark="idle"]') !== null);
});

it("keeps the part, with a link to the start page, when there is no agent at all", async () => {
	const part = await shown([]);
	assert.deepEqual(rowsIn(document), []);
	assert.match(part.querySelector("a")?.getAttribute("href") ?? "", /tenant\.hc-start\.start/);
});
