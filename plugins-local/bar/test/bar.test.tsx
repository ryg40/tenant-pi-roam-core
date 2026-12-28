// The bar over the real title bar of Pi: an alarm stands in it, an entry outside the lists opens from "Pages", and a page
// of the table stands in its group in the bar, and in "Pages" on a phone.
import assert from "node:assert/strict";
import { afterEach, describe, it } from "node:test";
import { BACKGROUND_CONTEXT as context, defineFacet } from "@earendil-works/pi-roam/v1";
import { ids, PHONE } from "@earendil-works/pi-roam/v1/testing";
import { type PageStandIns, pageStandIns } from "@earendil-works/pi-roam/v1/testing/page";
import {
	type AppProps,
	appView,
	navigate,
	pageHold,
	plugin,
	type RouteShape,
	TerminalIcon,
	useRegistry,
} from "@earendil-works/pi-roam/v1/web";
import { TitleBarItem } from "@earendil-works/pi-roam/v1/web/chrome";
import { PageRoot } from "@earendil-works/pi-roam/v1/web/kit";
import { waitFor } from "@testing-library/dom";
import { useState } from "react";
import { messages } from "../messages.ts";
import bar from "../web.tsx";

function Root() {
	const Frame = useRegistry(PageRoot);
	return Frame === undefined ? null : <Frame />;
}

/** An entry that is not in the lists, one with an alarm, and one of the group "Live". */
function Entries() {
	const [opened, setOpened] = useState(false);
	return (
		<>
			<TitleBarItem id="tenant.todos.open">
				<button onClick={() => setOpened(true)} type="button">
					To-dos
				</button>
			</TitleBarItem>
			<TitleBarItem id="tenant.quota.alarm">
				<button type="button">Quota</button>
			</TitleBarItem>
			<TitleBarItem id="tenant.artifacts.open">
				<button type="button">Artifactr</button>
			</TitleBarItem>
			{opened ? <p>The to-dos</p> : null}
		</>
	);
}

let page: PageStandIns;
afterEach(() => page.close(context));

async function withEntries() {
	page = await pageStandIns(
		{
			as: { person: ids.person("anna"), name: "Anna", owner: true },
			builtIns: ["chrome", "things", "layout", "preferences"],
			facets: [
				{ name: "tenant.bar", facet: bar },
				{ name: "tenant.entries", facet: defineFacet((_host, self) => pageHold(self, Entries)) },
			],
			address: "/",
		},
		context,
	);
	page.render(<Root />);
}

describe("the title bar", () => {
	it("holds an alarm", async () => {
		await withEntries();
		const alarm = await page.screen.findByRole("button", { name: "Quota" });
		assert.ok(alarm.closest('[data-title-bar-slot="items"]') !== null);
		assert.deepEqual(page.errors, []);
	});

	it('opens an entry outside the lists from "Pages"', async () => {
		await withEntries();
		const pages = await page.screen.findByRole("button", { name: "Pages" });
		assert.ok(page.screen.queryByRole("button", { name: "To-dos" }) === null);
		await page.user.click(pages);
		await page.user.click(await page.screen.findByRole("button", { name: "To-dos" }));
		await page.screen.findByText("The to-dos");
		assert.deepEqual(page.errors, []);
	});

	it('has a page of the table in its group, in the bar and in "Pages" on a phone', async () => {
		await withEntries();
		const inBar = await page.screen.findByRole("button", { name: "Artifactr" });
		assert.ok(inBar.closest('[data-title-bar-slot="items"] [data-tenant-bar-group="live"]') !== null);
		page.behavior.setViewport(PHONE);
		// The button of the desktop is there until the bar has its new form.
		await waitFor(() => assert.ok(!inBar.isConnected));
		await page.user.click(await page.screen.findByRole("button", { name: "Pages" }));
		const behind = await page.screen.findByRole("button", { name: "Artifactr" });
		assert.ok(behind.closest('[data-title-bar-panel] [data-tenant-bar-group="live"]') !== null);
		assert.deepEqual(page.errors, []);
	});

	it("skips built-in title bar layout reads and observer churn on a route switch", async () => {
		const DummyApp = plugin("tenant.probe").app("dummy");
		const dummyRoute: RouteShape<string> = {
			parse: ([first = "a", ...rest]) => (rest.length === 0 ? { value: first, inner: [] } : undefined),
			format: (name) => [name],
		};
		function DummyPage({ route }: AppProps<string>) {
			return <div data-dummy={route.value}>{route.value}</div>;
		}
		const dummy = defineFacet((_host, self) => {
			appView(self, {
				id: DummyApp,
				title: messages.message("pages"),
				icon: TerminalIcon,
				component: DummyPage,
				route: dummyRoute,
				listed: true,
			});
		});
		page = await pageStandIns(
			{
				as: { person: ids.person("anna"), name: "Anna", owner: true },
				builtIns: ["chrome", "things", "layout", "preferences"],
				facets: [
					{ name: "tenant.bar", facet: bar },
					{ name: "tenant.probe", facet: dummy },
					{ name: "tenant.entries", facet: defineFacet((_host, self) => pageHold(self, Entries)) },
				],
				address: `/?app=${DummyApp}`,
			},
			context,
		);
		page.render(<Root />);
		await waitFor(() => assert.ok(document.querySelector('[data-dummy="a"]') !== null));
		await page.screen.findByRole("button", { name: "Quota" });
		const header = document.querySelector("[data-title-bar]")!;

		let layoutReads = 0;
		let barObservers = 0;
		const origRect = Element.prototype.getBoundingClientRect;
		const origStyle = window.getComputedStyle;
		const OrigRO = window.ResizeObserver;
		Element.prototype.getBoundingClientRect = function (...args) {
			if (header.contains(this)) layoutReads++;
			return origRect.apply(this, args);
		};
		window.getComputedStyle = (el, ...rest) => {
			if (header.contains(el)) layoutReads++;
			return origStyle.call(window, el, ...rest);
		};
		window.ResizeObserver = class extends OrigRO {
			observe(target: Element, options?: ResizeObserverOptions) {
				if (header.contains(target)) barObservers++;
				super.observe(target, options);
			}
		};
		try {
			layoutReads = 0;
			barObservers = 0;
			navigate(`/-/b?app=${DummyApp}`);
			await waitFor(() => assert.ok(document.querySelector('[data-dummy="b"]') !== null));
			assert.equal(layoutReads, 0);
			assert.equal(barObservers, 0);
			assert.deepEqual(page.errors, []);
		} finally {
			Element.prototype.getBoundingClientRect = origRect;
			window.getComputedStyle = origStyle;
			window.ResizeObserver = OrigRO;
		}
	});

	it("puts a stable-id entry marked urgent first as a marked alarm without remounting other bar items", async () => {
		let setUrgent: (on: boolean) => void = () => {};
		function AgentsStub() {
			const [urgent, set] = useState(false);
			setUrgent = set;
			return (
				<TitleBarItem id="tenant.hc-agents.open">
					<button data-tenant-bar-urgent={urgent ? "" : undefined} type="button">
						Agents
					</button>
				</TitleBarItem>
			);
		}
		function QuotaStub() {
			return (
				<TitleBarItem id="tenant.quota.alarm">
					<button type="button">Quota</button>
				</TitleBarItem>
			);
		}
		page = await pageStandIns(
			{
				as: { person: ids.person("anna"), name: "Anna", owner: true },
				builtIns: ["chrome", "things", "layout", "preferences"],
				facets: [
					{ name: "tenant.bar", facet: bar },
					{ name: "tenant.hc-agents", facet: defineFacet((_h, self) => pageHold(self, AgentsStub)) },
					{ name: "tenant.quota", facet: defineFacet((_h, self) => pageHold(self, QuotaStub)) },
				],
				address: "/",
			},
			context,
		);
		page.render(<Root />);
		const agents = await page.screen.findByRole("button", { name: "Agents" });
		const quota = await page.screen.findByRole("button", { name: "Quota" });
		const outerItem = agents.closest('[data-title-bar-slot="items"] > div > [data-title-bar-item]');
		assert.ok(outerItem !== null);

		// Initially not urgent: Quota alarm stands before Agents, and Agents is not marked as an alarm.
		assert.equal(agents.closest("[data-tenant-bar-alarm]")?.getAttribute("data-tenant-bar-alarm") ?? null, null);
		assert.ok(quota.compareDocumentPosition(agents) & Node.DOCUMENT_POSITION_FOLLOWING);

		const header = document.querySelector("[data-title-bar]")!;
		let barObservers = 0;
		const OrigRO = window.ResizeObserver;
		window.ResizeObserver = class extends OrigRO {
			observe(target: Element, options?: ResizeObserverOptions) {
				if (header.contains(target)) barObservers++;
				super.observe(target, options);
			}
		};
		try {
			// Promote Agents to urgent via attribute: moves before Quota and is marked, without remounting bar items or observers.
			setUrgent(true);
			await waitFor(() => {
				assert.equal(agents.closest("[data-tenant-bar-alarm]")?.getAttribute("data-tenant-bar-alarm"), "desktop");
				assert.ok(agents.compareDocumentPosition(quota) & Node.DOCUMENT_POSITION_FOLLOWING);
			});
			assert.ok(agents.closest('[data-title-bar-slot="items"] > div > [data-title-bar-item]') === outerItem);
			assert.equal(barObservers, 0);

			// Clear urgent: mark clears and Quota is first again.
			setUrgent(false);
			await waitFor(() => {
				assert.equal(
					agents.closest("[data-tenant-bar-alarm]")?.getAttribute("data-tenant-bar-alarm") ?? null,
					null,
				);
				assert.ok(quota.compareDocumentPosition(agents) & Node.DOCUMENT_POSITION_FOLLOWING);
			});
			assert.ok(agents.closest('[data-title-bar-slot="items"] > div > [data-title-bar-item]') === outerItem);
			assert.equal(barObservers, 0);
			assert.deepEqual(page.errors, []);
		} finally {
			window.ResizeObserver = OrigRO;
		}
	});
});
