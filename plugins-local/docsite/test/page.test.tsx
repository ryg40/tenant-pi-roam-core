// That the page asks for nothing while the window of hc's terminals keeps it folded. It needs the page's own parts, and a
// stand-in for the server that counts what is asked.

import assert from "node:assert/strict";
import { afterEach, describe, it } from "node:test";
import { setImmediate } from "node:timers/promises";
import {
	allow,
	constant,
	BACKGROUND_CONTEXT as context,
	defineFacet,
	type PiRoamPrincipal,
	type PluginFacet,
} from "@earendil-works/pi-roam/v1";
import { ids } from "@earendil-works/pi-roam/v1/testing";
import { type PageStandIns, pageStandIns, type StandIn } from "@earendil-works/pi-roam/v1/testing/page";
import { appView, plugin, slotOf } from "@earendil-works/pi-roam/v1/web";
import { InHostedView } from "@earendil-works/pi-roam/v1/web/kit";
import { waitFor } from "@testing-library/dom";
import { DocsApp } from "../address.ts";
import { DocsView } from "../docs-view.tsx";
import { Docs } from "../own.ts";

const WindowApp = plugin("tenant.hc-window").app("window");
const BesideShown = plugin("tenant.hc-window").pageSlot<string | null>("beside-shown", { initial: null });

const ROUTE = { value: { kind: "repositories" } as const, inner: [], go: () => {}, replace: () => {} };

let page: PageStandIns;
afterEach(() => page?.close(context));

describe("the page in a panel", () => {
	it("asks for nothing while the panel is folded, and at once when it shows again", async () => {
		let asked = 0;
		const server: StandIn = {
			serve: (host) => {
				const none = async () => ({ kind: "not", why: "gone" }) as const;
				host.serve(
					Docs,
					() => ({
						repositories: async () => {
							const repository = { name: `ask-${++asked}`, folder: "~/git/shop", documents: 1, used: 0 };
							return {
								kind: "repositories" as const,
								repositories: [repository],
								unread: [],
								wrongOperations: null,
							};
						},
						tree: none,
						document: none,
						picture: none,
						frame: none,
					}),
					{ admit: () => constant(allow({})) },
				);
			},
		};
		const terminals: PluginFacet<PiRoamPrincipal> = {
			name: "test.window",
			facet: defineFacet((_host, self) => {
				appView(self, {
					id: WindowApp,
					title: { namespace: "test", key: "window", params: [] },
					icon: () => null,
					component: () => null,
					listed: false,
				});
			}),
		};
		const as = { person: ids.person("owner"), name: "Owner", owner: true };
		page = await pageStandIns({ as, serve: [server], facets: [terminals] }, context);
		const shown = slotOf(page.host, BesideShown);
		/** The page shows the answer to its newest ask, and that is a later one than `before`. */
		const drawnAfter = (before: number) =>
			waitFor(() => assert.ok(asked > before && document.querySelector(`[data-docsite-repository="ask-${asked}"]`)));
		shown.set(DocsApp);
		page.render(
			<InHostedView>
				<DocsView focus={null} path={[]} root={null} route={ROUTE} />
			</InHostedView>,
		);
		await drawnAfter(0);
		const before = asked;

		shown.set(null);
		await setImmediate();
		// The browser's tab comes back: a page that still follows asks now, without the wait for its timer.
		document.dispatchEvent(new Event("visibilitychange"));
		await setImmediate();
		assert.equal(asked, before);

		shown.set(DocsApp);
		await drawnAfter(before);
		assert.deepEqual(page.errors, []);
	});
});
