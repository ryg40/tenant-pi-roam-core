// A request that comes with other words under the same `id` is a new one for the owner: it takes no pick and no press that
// was meant for the words before.
import assert from "node:assert/strict";
import { afterEach, describe, it } from "node:test";
import { BACKGROUND_CONTEXT as context } from "@earendil-works/pi-roam/v1";
import type { PageStandIns } from "@earendil-works/pi-roam/v1/testing/page";
import type { Request } from "../own.ts";
import { ASKED, waiting } from "./waiting-request.tsx";

const question = (rev: number, labels: readonly string[]): Request => ({
	...ASKED,
	rev,
	kind: "question",
	decisions: ["accept"],
	questions: [
		{
			header: "",
			text: "What now?",
			multi: false,
			options: labels.map((label) => ({ label, description: "" })),
			answer: "",
		},
	],
});

let page: PageStandIns;
afterEach(() => page.close(context));

describe("a request with other words under the same id", () => {
	it("drops the picks of a question", async () => {
		const shown = await waiting(question(1, ["Keep the data", "Delete the data"]));
		const { button, sent, replace, takesPress } = shown;
		page = shown.page;
		await page.user.click(await page.screen.findByRole("radio", { name: "Keep the data" }));
		await takesPress("Send the answer");
		replace(question(2, ["Delete everything", "Keep the data"]));
		await page.screen.findByText("Delete everything");
		assert.equal(page.screen.queryAllByRole("radio", { checked: true }).length, 0);
		assert.equal((await button("Send the answer")).disabled, true);
		await page.user.click(await page.screen.findByRole("radio", { name: "Keep the data" }));
		await takesPress("Send the answer");
		await page.user.click(await button("Send the answer"));
		assert.deepEqual(
			sent.map(({ rev, answers }) => [rev, answers[0]?.selected]),
			[[2, ["Keep the data"]]],
		);
		assert.deepEqual(page.errors, []);
	});
});
