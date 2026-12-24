// A memory is untrusted: hostile Markdown gives no live HTML, no script address and no picture that loads, and a privacy
// reference stays as it is written.
import assert from "node:assert/strict";
import { afterEach, it } from "node:test";
import { BACKGROUND_CONTEXT as context } from "@earendil-works/pi-roam/v1";
import { type PageStandIns, pageStandIns } from "@earendil-works/pi-roam/v1/testing/page";
import { MemoryText } from "../memory-text.tsx";

const HOSTILE = `# Start

<script>globalThis.hacked = true</script>

<img src="https://evil.example/a.png" onerror="globalThis.hacked = true">

<iframe src="https://evil.example/"></iframe>

Inline <b onclick="globalThis.hacked = true">bold</b> and <svg onload="globalThis.hacked = true"></svg>.

![picture](https://evil.example/b.png) [script](javascript:globalThis.hacked=true) [data](data:text/html,<script>1</script>)

<https://good.example/> [link](https://good.example/page) [other](../entities/b.md) [route](/-/settings) [dots](../../../../x.md)

{{ov_privacy:me:viking://~/privacy/session/one#/values/two}}

The end`;

let page: PageStandIns;
afterEach(() => page.close(context));

it("draws hostile Markdown as text and links", async () => {
	page = await pageStandIns({}, context);
	page.render(
		<div data-text="">
			<MemoryText text={HOSTILE} uri="viking://user/me/memories/entities/a.md" />
		</div>,
	);
	await page.screen.findByText("The end");
	const text = document.querySelector("[data-text]");
	assert.ok(text !== null);
	assert.deepEqual(
		[...text.querySelectorAll("script, img, picture, iframe, svg[onload], object, embed, style")].map(
			({ tagName }) => tagName,
		),
		[],
	);
	for (const element of text.querySelectorAll("*"))
		for (const { name } of element.attributes) assert.ok(!name.startsWith("on"), `${element.tagName} has ${name}`);
	const links = [...text.querySelectorAll("a")].map(({ href }) => new URL(href));
	const elsewhere = links.filter(({ origin }) => origin !== location.origin);
	assert.ok(elsewhere.some(({ href }) => href === "https://good.example/page"));
	assert.ok(elsewhere.every(({ protocol }) => /^https?:$/.test(protocol)));
	const here = links.filter(({ origin }) => origin === location.origin).map(({ pathname }) => pathname);
	assert.deepEqual(here, ["/-/~memory/memories/entities/b.md"], "only another memory");
	assert.ok(text.textContent?.includes("{{ov_privacy:me:viking://~/privacy/session/one#/values/two}}"));
	assert.ok(text.textContent?.includes("<script>"), "raw HTML shows as text");
	assert.equal("hacked" in globalThis, false);
	assert.deepEqual(page.errors, []);
});
