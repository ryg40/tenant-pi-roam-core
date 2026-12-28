// An agent's Markdown is untrusted: hostile text gives no live HTML, no script address and no picture that loads.
import assert from "node:assert/strict";
import { afterEach, it } from "node:test";
import { BACKGROUND_CONTEXT as context } from "@earendil-works/pi-roam/v1";
import { type PageStandIns, pageStandIns } from "@earendil-works/pi-roam/v1/testing/page";
import { Answer } from "../answer.tsx";

const HOSTILE = `# Start

<script>globalThis.hacked = true</script>

<img src="https://evil.example/a.png" onerror="globalThis.hacked = true">

<iframe src="https://evil.example/"></iframe>

Inline <b onclick="globalThis.hacked = true">bold</b> and <svg onload="globalThis.hacked = true"></svg>.

![picture](https://evil.example/b.png) [script](javascript:globalThis.hacked=true) [data](data:text/html,<script>1</script>)

<https://good.example/> [link](https://good.example/page)

The end`;

let page: PageStandIns;
afterEach(() => page.close(context));

it("draws hostile Markdown as text and links", async () => {
	page = await pageStandIns({}, context);
	page.render(
		<div data-answer="">
			<Answer text={HOSTILE} />
		</div>,
	);
	await page.screen.findByText("The end");
	const answer = document.querySelector("[data-answer]");
	assert.ok(answer !== null);
	assert.deepEqual(
		[...answer.querySelectorAll("script, img, picture, iframe, svg[onload], object, embed, style")].map(
			({ tagName }) => tagName,
		),
		[],
	);
	for (const element of answer.querySelectorAll("*"))
		for (const { name } of element.attributes) assert.ok(!name.startsWith("on"), `${element.tagName} has ${name}`);
	const links = [...answer.querySelectorAll("a")].map(({ href }) => href);
	assert.ok(links.includes("https://good.example/page"));
	assert.ok(
		links.every((href) => /^https?:/.test(href)),
		links.join(" "),
	);
	assert.ok(answer.textContent?.includes("<script>"), "raw HTML shows as text");
	assert.equal("hacked" in globalThis, false);
	assert.deepEqual(page.errors, []);
});
