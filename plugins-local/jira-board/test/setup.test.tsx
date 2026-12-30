// The setup page before a Jira is connected: the order of its steps, which keeps the token from sessions, and the title
// that a step quotes. A component test, because both are only in what the page draws.

import assert from "node:assert/strict";
import { afterEach, beforeEach, describe, it } from "node:test";
import { BACKGROUND_CONTEXT as context } from "@earendil-works/pi-roam/v1";
import { ids } from "@earendil-works/pi-roam/v1/testing";
import { type PageStandIns, pageStandIns } from "@earendil-works/pi-roam/v1/testing/page";
import { waitFor } from "@testing-library/dom";
import { boardEn } from "../messages-board.ts";
import { SetupView } from "../setup-view.tsx";

let page: PageStandIns;

beforeEach(async () => {
	page = await pageStandIns({ as: { person: ids.person("anna"), name: "Anna", owner: true }, serve: [] }, context);
	page.render(<SetupView setup={{ kind: "missing" }} />);
});

afterEach(() => page.close(context));

describe("the steps to connect Jira", () => {
	// Until the plugin can read the name of the variable in the file, each new session gets the token.
	it("name the file before the token, and the title that the page shows between the two", async () => {
		await waitFor(() => assert(document.querySelector("[data-step]") !== null));
		const steps = [...document.querySelectorAll("[data-step]")].map((step) => step.textContent ?? "");
		const file = steps.findIndex((text) => text.includes("tenant.jira-board.json"));
		const token = steps.findIndex((text) => text.includes("JIRA_TOKEN"));
		assert(file >= 0 && file < token, `the file is in step ${file}, the token in step ${token}`);
		const title = boardEn.setupNoKeyTitle("JIRA_TOKEN");
		assert(steps[token]?.includes(title), `the token step does not name the title "${title}"`);
	});

	it("point the demo to the file", async () => {
		const demo = await waitFor(() => {
			const button = document.querySelector('[data-jb-setup-mode="demo"]');
			assert(button !== null);
			return button;
		});
		await page.user.click(demo);
		await waitFor(() => assert(document.querySelector('[data-jb-setup-code="demo"]') !== null));
		assert.match(document.querySelector('[aria-current="step"]')?.textContent ?? "", /tenant\.jira-board\.json/);
	});
});
