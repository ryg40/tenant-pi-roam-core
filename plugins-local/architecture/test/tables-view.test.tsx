// The page in a real browser on a real server: what a person types into a cell is in the file and shows after the page
// is opened again, and a text of the tables never runs as code.

import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { componentPage } from "@earendil-works/pi-roam/v1/testing/component";
import { waitFor, within } from "@testing-library/dom";
import { useState } from "react";
import type { TablesRoute } from "../route.ts";
import { TablesView } from "../tables-view.tsx";
import { fill, replaceFile, savedText } from "./tables.node.ts";

/** The page with an address of its own. */
function Page() {
	const [value, setValue] = useState<TablesRoute>({ view: null, record: null });
	return <TablesView focus={null} route={{ value, inner: [], go: setValue, replace: setValue }} />;
}

const HOSTILE = '"><img src=x onerror=alert(1)>';
const NAME = `Name ${HOSTILE}`;

describe("the grid", () => {
	it("saves what is typed into a cell, and shows it when the page is opened again", async () => {
		const page = await componentPage({ as: "owner", builtIns: [] });
		await fill({
			"mac:1": { Name: "Gateway", Area: "Homelab", Address: "192.0.2.1" },
			"mac:2": { Name: "Switch", Area: "Homelab", Address: "192.0.2.2" },
		});
		page.render(<Page />);
		// As in a spreadsheet: the first letter on a marked cell opens its editor and replaces the text.
		await page.user.click(await page.screen.findByText("192.0.2.1"));
		await page.user.keyboard("1");
		await page.user.keyboard("92.0.2.99");
		const editor = await page.screen.findByRole<HTMLInputElement>("textbox", { name: "Change Address" });
		assert.equal(editor.value, "192.0.2.99");
		await page.user.keyboard("{Enter}");
		await page.screen.findByText("192.0.2.99");
		await waitFor(async () => assert.equal(await savedText("mac:1", "Address"), "192.0.2.99"));

		page.render(null);
		page.render(<Page />);
		await page.screen.findByText("192.0.2.99");
		assert.equal(await savedText("mac:2", "Address"), "192.0.2.2");
	});

	it("still offers a text that was typed when its record leaves the view", async () => {
		const page = await componentPage({ as: "owner", builtIns: [] });
		const other = { Name: "Switch", Area: "Homelab" };
		await fill({ "mac:1": { Name: "Gateway", Area: "Homelab", Address: "192.0.2.1" }, "mac:2": other });
		page.render(<Page />);
		await page.user.dblClick(await page.screen.findByText("192.0.2.1"));
		const name = { name: "Change Address" };
		await page.user.type(await page.screen.findByRole("textbox", name), "77");
		// The view shows only the records of Homelab.
		await fill({ "mac:1": { Area: "AWS" } });
		await waitFor(() => assert.equal(page.screen.queryByText("Gateway") === null, true));

		await page.user.click(await page.screen.findByRole("button", { name: "Open" }));
		assert.equal((await page.screen.findByRole<HTMLInputElement>("textbox", name)).value, "192.0.2.177");
		assert.equal(await savedText("mac:1", "Address"), "192.0.2.1");
	});

	it("clears no value that came into an empty cell while a text for it was kept", async () => {
		const page = await componentPage({ as: "owner", builtIns: [] });
		const other = { Name: "Switch", Area: "Homelab", Address: "192.0.2.2" };
		await fill({ "mac:1": { Name: "Gateway", Area: "Homelab" }, "mac:2": other });
		page.render(<Page />);
		await page.user.click(await page.screen.findByText("192.0.2.2"));
		await page.user.keyboard("{ArrowUp}7");
		const name = { name: "Change Address" };
		await page.screen.findByRole("textbox", name);
		// The row leaves the view, which shows only the records of Homelab.
		await fill({ "mac:1": { Area: "AWS", Address: "192.0.2.5" } });
		await page.user.click(await page.screen.findByRole("button", { name: "Open" }));
		const editor = await page.screen.findByRole<HTMLInputElement>("textbox", name);
		assert.equal(editor.value, "7");
		await page.user.clear(editor);
		await page.user.keyboard("{Enter}");
		await waitFor(() => assert.equal(page.screen.queryByRole("textbox", name) === null, true));
		assert.equal(await savedText("mac:1", "Address"), "192.0.2.5");
	});

	it("does not offer a typed text for the same record of another file", async () => {
		const page = await componentPage({ as: "owner", builtIns: [] });
		await fill({ "mac:1": { Name: "Gateway", Area: "Homelab", Address: "192.0.2.1" } });
		page.render(<Page />);
		await page.user.dblClick(await page.screen.findByText("192.0.2.1"));
		await page.user.type(await page.screen.findByRole("textbox", { name: "Change Address" }), "77");
		await replaceFile({ "mac:1": { Name: "Printer", Area: "Homelab", Address: "192.0.2.5" } });

		await page.screen.findByText("Printer");
		assert.equal(page.screen.queryByRole("button", { name: "Open" }) === null, true);
		assert.equal(await savedText("mac:1", "Address"), "192.0.2.5");
	});

	it("shows a text of the tables as text, and makes no link of an address that is not one of the web", async () => {
		const page = await componentPage({ as: "owner", builtIns: [] });
		await fill({
			"mac:1": { Name: NAME, Area: "Homelab", Role: HOSTILE, URL: "javascript:alert(1)", Kind: HOSTILE },
			"mac:2": { Name: "Child", Area: "Homelab", "Runs on": ["mac:1"], URL: "https://example.test/" },
		});
		page.render(<Page />);
		await page.screen.findByText("Child");
		const grid = page.screen.getByRole("grid");
		// The cell of the name itself: the link of the other record, a button, shows the name too.
		within(grid).getByText(NAME, { selector: "span" });
		assert.ok(within(grid).getAllByText(HOSTILE).length > 0);
		assert.equal(grid.querySelectorAll("img, script").length, 0);
		assert.deepEqual(
			[...grid.querySelectorAll("a")].map((link) => link.href),
			["https://example.test/"],
		);
	});
});
