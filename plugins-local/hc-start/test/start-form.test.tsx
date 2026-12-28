// The start page beside a terminal, as the window of `tenant.hc-window` shows it: where the person is after a start whose
// answer comes late.
import assert from "node:assert/strict";
import { afterEach, it } from "node:test";
import { allow, constant, BACKGROUND_CONTEXT as context, defineFacet } from "@earendil-works/pi-roam/v1";
import { ids } from "@earendil-works/pi-roam/v1/testing";
import { type PageStandIns, pageStandIns, standInValue } from "@earendil-works/pi-roam/v1/testing/page";
import { appView, homePath, plugin, TerminalIcon } from "@earendil-works/pi-roam/v1/web";
import { waitFor } from "@testing-library/dom";
import { StartApp } from "../hold.ts";
import { messages } from "../messages.ts";
import { type Board, HcStart, type Started } from "../own.ts";
import { StartView } from "../start-view.tsx";
import web from "../web.tsx";

const TerminalApp = plugin("tenant.hc-terminal").app("terminal");

const terminals = defineFacet((_host, self) => {
	appView(self, {
		id: TerminalApp,
		title: messages.message("title"),
		icon: TerminalIcon,
		component: () => null,
		listed: false,
	});
});

const BOARD: Board = {
	kind: "live",
	here: "desk",
	machines: [],
	spaces: [{ id: "sp1", name: "shop", machine: null, folder: "/work/shop", tabs: [] }],
	terminals: [],
};

/** Answers the starts that wait. */
let answer: (started: Started) => void;
let page: PageStandIns;
afterEach(() => page.close(context));

const none = async () => assert.fail("no test asks for it");

it("leaves the focus in the terminal where the person types when the answer comes, and else goes to the new one", async () => {
	const board = standInValue<Board>(BOARD);
	page = await pageStandIns(
		{
			as: { person: ids.person("anna"), name: "Anna", owner: true },
			address: homePath([], StartApp),
			serve: [
				{
					serve: (host) =>
						host.serve(
							HcStart,
							(_params, _who, _admitted, self) => ({
								board: board.watch(self),
								programs: async () => ({ kind: "read" as const, programs: [], left: [] }),
								start: () =>
									new Promise<Started>((resolve) => {
										answer = resolve;
									}),
								startShell: none,
								rename: none,
								pin: none,
								markSeen: none,
								move: none,
								close: none,
								closeShell: none,
								renameTab: none,
								closeTab: none,
							}),
							{ admit: () => constant(allow({})) },
						),
				},
			],
			builtIns: ["things", "layout"],
			facets: [
				{ name: "tenant.hc-start", facet: web },
				{ name: "tenant.hc-terminal", facet: terminals },
			],
		},
		context,
	);
	page.render(
		<>
			<textarea aria-label="t1" />
			<div data-hc-beside="" data-hc-beside-used="">
				<StartView focus={null} path={[]} root={null} route={{ value: null, inner: [], go: none, replace: none }} />
			</div>
		</>,
	);
	const before = page.history.url;
	const panel = () => document.querySelector("[data-hc-beside]")!;
	const start = async () => {
		const button = await waitFor(() => {
			const found = document.querySelector<HTMLElement>("[data-hc-start-submit]:not([aria-busy=true])");
			assert.ok(found !== null);
			return found;
		});
		await page.user.click(button);
		await waitFor(() => assert.ok(document.querySelector("[data-hc-start-submit][aria-busy=true]") !== null));
	};
	await start();
	await page.user.click(page.screen.getByLabelText("t1"));
	panel().removeAttribute("data-hc-beside-used");
	answer({ kind: "started", address: "t9" });
	await waitFor(() => assert.ok(document.querySelector('[data-hc-start-started="t9"]') !== null));
	assert.equal(page.history.url, before);
	assert.equal(document.activeElement?.getAttribute("aria-label"), "t1");
	await start();
	panel().setAttribute("data-hc-beside-used", "");
	answer({ kind: "started", address: "t10" });
	await waitFor(() => assert.equal(page.history.url, homePath(["t10"], TerminalApp)));
	assert.deepEqual(page.errors, []);
});
