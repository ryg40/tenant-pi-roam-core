// The bar over the real title bar of Pi: an alarm stands in it, an entry outside the lists opens from "Pages", and a page
// of the table stands in its group in the bar, and in "Pages" on a phone.
import assert from "node:assert/strict";
import { afterEach, describe, it } from "node:test";
import { BACKGROUND_CONTEXT as context, defineFacet } from "@earendil-works/pi-roam/v1";
import { ids, PHONE } from "@earendil-works/pi-roam/v1/testing";
import { type PageStandIns, pageStandIns } from "@earendil-works/pi-roam/v1/testing/page";
import { pageHold, useRegistry } from "@earendil-works/pi-roam/v1/web";
import { TitleBarItem } from "@earendil-works/pi-roam/v1/web/chrome";
import { PageRoot } from "@earendil-works/pi-roam/v1/web/kit";
import { waitFor } from "@testing-library/dom";
import { useState } from "react";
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
		assert.equal(page.screen.queryByRole("button", { name: "To-dos" }), null);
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
});
