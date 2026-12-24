// The bar over the real title bar of Pi: an alarm stands in it, and an entry outside the list opens from "Pages".
import assert from "node:assert/strict";
import { afterEach, describe, it } from "node:test";
import { BACKGROUND_CONTEXT as context, defineFacet } from "@earendil-works/pi-roam/v1";
import { ids } from "@earendil-works/pi-roam/v1/testing";
import { type PageStandIns, pageStandIns } from "@earendil-works/pi-roam/v1/testing/page";
import { pageHold, useRegistry } from "@earendil-works/pi-roam/v1/web";
import { TitleBarItem } from "@earendil-works/pi-roam/v1/web/chrome";
import { PageRoot } from "@earendil-works/pi-roam/v1/web/kit";
import { useState } from "react";
import bar from "../web.tsx";

function Root() {
	const Frame = useRegistry(PageRoot);
	return Frame === undefined ? null : <Frame />;
}

/** Two entries that are not in the list, one of them with an alarm. */
function Entries() {
	const [opened, setOpened] = useState(false);
	return (
		<>
			<TitleBarItem id="tenant.memory.open">
				<button onClick={() => setOpened(true)} type="button">
					Memory
				</button>
			</TitleBarItem>
			<TitleBarItem id="tenant.quota.alarm">
				<button type="button">Quota</button>
			</TitleBarItem>
			{opened ? <p>The memories</p> : null}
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

	it('opens an entry outside the list from "Pages"', async () => {
		await withEntries();
		const pages = await page.screen.findByRole("button", { name: "Pages" });
		assert.equal(page.screen.queryByRole("button", { name: "Memory" }), null);
		await page.user.click(pages);
		await page.user.click(await page.screen.findByRole("button", { name: "Memory" }));
		await page.screen.findByText("The memories");
		assert.deepEqual(page.errors, []);
	});
});
