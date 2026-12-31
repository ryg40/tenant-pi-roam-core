// The panel of Quota in the left rail: without a reading there is neither a panel nor a switch for it.
import assert from "node:assert/strict";
import { afterEach, it } from "node:test";
import { BACKGROUND_CONTEXT as context, defineFacet } from "@earendil-works/pi-roam/v1";
import { ids } from "@earendil-works/pi-roam/v1/testing";
import { type PageStandIns, pageStandIns } from "@earendil-works/pi-roam/v1/testing/page";
import { Components, componentOf, slotOf } from "@earendil-works/pi-roam/v1/web";
import { waitFor } from "@testing-library/dom";
import { PagesWithoutEntry, ShownBlocks } from "../hold.ts";
import { QuotaApp, QuotaPanel } from "../rail-contracts.ts";
import { RailSwitches } from "../rail-head.tsx";
import { Quota, useRailBlocks } from "../rail-parts.tsx";
import web from "../web.tsx";

const quota = defineFacet((_host, self) => {
	self.contribute(Components, [componentOf(QuotaPanel, () => <div data-test-quota="" />)]);
});

function Rail() {
	return (
		<>
			<RailSwitches blocks={useRailBlocks()} />
			<Quota inPanel={{}} />
		</>
	);
}

let page: PageStandIns;
afterEach(() => page?.close(context));

it("has the panel of Quota and its switch only with a reading, and keeps the choice of the person", async () => {
	page = await pageStandIns(
		{
			as: { person: ids.person("anna"), name: "Anna", owner: true },
			builtIns: ["things", "layout"],
			facets: [
				{ name: "tenant.hc-window", facet: web },
				{ name: "tenant.quota", facet: quota },
			],
		},
		context,
	);
	const without = slotOf(page.host, PagesWithoutEntry);
	const chosen = slotOf(page.host, ShownBlocks).read();
	const has = (selector: string) => document.querySelector(selector) !== null;
	const parts = () => [has('[data-hc-switch-block="quota"]'), has("[data-test-quota]")];
	page.render(<Rail />);
	await waitFor(() => assert.deepEqual(parts(), [true, true]));
	without.set({ [QuotaApp]: true });
	await waitFor(() => assert.deepEqual(parts(), [false, false]));
	assert.deepEqual(slotOf(page.host, ShownBlocks).read(), chosen);
	without.set({});
	await waitFor(() => assert.deepEqual(parts(), [true, true]));
});
