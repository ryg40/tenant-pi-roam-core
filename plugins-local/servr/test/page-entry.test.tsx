// The pages of servr have an entry only while there is a servr, and get it without a reload.

import assert from "node:assert/strict";
import { afterEach, it } from "node:test";
import { allow, constant, BACKGROUND_CONTEXT as context, type ViewId } from "@earendil-works/pi-roam/v1";
import { ids } from "@earendil-works/pi-roam/v1/testing";
import { type PageStandIns, pageStandIns, type StandIn, standInValue } from "@earendil-works/pi-roam/v1/testing/page";
import { homePath, plugin, slotOf, useRegistry } from "@earendil-works/pi-roam/v1/web";
import { PageRoot } from "@earendil-works/pi-roam/v1/web/kit";
import { waitFor } from "@testing-library/dom";
import { TravelrApp, WalkrApp } from "../hold.ts";
import { PageEntry } from "../own.ts";
import { NO_WALKR_ARRIVALS, WalkrWaiting } from "../walkr-own.ts";
import servr from "../web.tsx";

const PagesWithoutEntry = plugin("tenant.hc-window").pageSlot<Readonly<Record<string, true>>>("pages-without-entry", {
	initial: {},
});

/** The page with its title bar, as Pi draws it. */
function Root() {
	const Frame = useRegistry(PageRoot);
	return Frame === undefined ? null : <Frame />;
}

let page: PageStandIns;
afterEach(() => page?.close(context));

it("has no entry without a servr, and gets one when it is there", async () => {
	const found = standInValue<boolean>(false);
	let holds = 0;
	const standIn: StandIn = {
		serve: (host) => {
			const admit = () => constant(allow({}));
			host.serve(
				PageEntry,
				(_params, _principal, _admitted, self) => {
					holds += 1;
					return { shows: self.derive([found.watch(self)], ([now]) => now) };
				},
				{ admit },
			);
			const none = { count: constant(0), failed: constant(false), arrivals: constant(NO_WALKR_ARRIVALS) };
			host.serve(WalkrWaiting, () => none, { admit });
		},
	};
	page = await pageStandIns(
		{
			as: { person: ids.person("owner"), name: "Owner", owner: true },
			builtIns: ["chrome", "things", "layout", "preferences"],
			facets: [{ name: "tenant.servr", facet: servr }],
			serve: [standIn],
			address: "/",
		},
		context,
	);
	page.render(<Root />);
	const without = () => slotOf(page.host, PagesWithoutEntry).read();
	const leadsTo = (app: ViewId) => document.querySelector(`a[href="${homePath([], app)}"]`) !== null;
	await waitFor(() => assert.ok(holds > 0));
	assert.deepEqual(without(), { [TravelrApp]: true, [WalkrApp]: true });
	for (const app of [TravelrApp, WalkrApp]) assert.ok(!leadsTo(app), app);

	found.set(true);
	await waitFor(() => {
		for (const app of [TravelrApp, WalkrApp]) assert.ok(leadsTo(app), app);
	});
	assert.deepEqual(without(), {});
});
