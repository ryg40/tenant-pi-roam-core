// Unit tests for `withKnownElements`, `showPage` resolution against the currently drawn Compare/Feedback view,
// and Walkr's two `about:srcdoc` frame checks (`frameUrlMatchesSrcdoc` and `frameMatchesSrcdoc`).

import assert from "node:assert/strict";
import { afterEach, describe, it } from "node:test";
import { JSDOM } from "jsdom";
import { withKnownElements } from "../known-elements.ts";
import {
	FRAME_CAP,
	frameMatchesSrcdoc,
	frameUrlMatchesSrcdoc,
	MISSING_PAGE_HTML,
	resolvePageHtml,
	setDrawnView,
	shownPageOf,
	showPage,
} from "../walkr-ui/src/show-page.ts";

const SID = "20260102T030405Z-0123456789ab";

type FakeFrame = {
	srcdoc: string;
	contentDocument: { URL: string } | null;
	contentWindow: { location: { href: string } } | null;
};

function makeFrame(docUrl = "about:srcdoc", winUrl = "about:srcdoc"): FakeFrame {
	return {
		srcdoc: "",
		contentDocument: { URL: docUrl },
		contentWindow: { location: { href: winUrl } },
	};
}

afterEach(() => setDrawnView(null, null));

describe("withKnownElements", () => {
	it("keeps standard and custom elements, turns unknown and forbidden hyphenated elements into basefont", () => {
		const html =
			'<my-card data-id="1"><x-badge_2>Hi</x-badge_2></my-card>' +
			'<link rel="preconnect" href="//evil.invalid">' +
			'<iframe srcdoc="<p>bad</p>"></iframe>' +
			'<object data="data:text/html,x"></object><embed src="x">' +
			'<base href="//evil.invalid"><meta http-equiv="refresh" content="0">' +
			'<svg><annotation-xml><p>ns</p></annotation-xml><font-face-uri href="//evil.invalid"/><color-profile name="a"/></svg>';
		const out = withKnownElements(html);
		assert.ok(out.includes('<my-card data-id="1"><x-badge_2>Hi</x-badge_2></my-card>'));
		for (const banned of [
			"<link",
			"<iframe",
			"<object",
			"<embed",
			"<base ",
			"<meta",
			"<annotation-xml",
			"<font-face-uri",
			"<color-profile",
		]) {
			assert.ok(!out.toLowerCase().includes(banned), `expected ${banned} to be removed`);
		}
		assert.ok(out.includes("<basefont"));
	});

	it("neutralizes HTML links, slash-separated links, area tags, and SVG links without breaking attribute quotes", () => {
		const html =
			'<a id="l1" href="https://evil.invalid" target="_top" ping="https://evil.invalid/p">go</a>' +
			'<a/id="l2" href="https://evil.invalid">slash</a>' +
			'<area id="l3" href="https://evil.invalid" target="_blank">' +
			'<svg><a id="l4" xlink:href="https://evil.invalid" target="_top"><rect/></a></svg>' +
			'<p id="p1" title="a <a href=x>">ok</p>';
		const doc = new JSDOM(withKnownElements(html)).window.document;
		for (const id of ["l1", "l2", "l3"]) {
			const el = doc.getElementById(id);
			assert.ok(el !== null, id);
			assert.equal(el.getAttribute("href"), "javascript:", id);
			assert.equal(el.getAttribute("target"), "_self", id);
			assert.equal(el.getAttribute("ping"), "", id);
		}
		const svgLink = doc.getElementById("l4");
		assert.ok(svgLink !== null);
		assert.equal(svgLink.getAttribute("xlink:href"), "javascript:");
		assert.equal(svgLink.getAttribute("target"), "_self");
		const p = doc.getElementById("p1");
		assert.equal(p?.textContent, "ok");
		assert.ok(p?.getAttribute("title")?.startsWith("a <a "));
	});
});

describe("resolvePageHtml and showPage", () => {
	it("resolves Compare options and next-round previews from the drawn Compare view only", () => {
		setDrawnView(
			{
				sessionId: SID,
				options: [
					{ optionId: "opt a", format: "html", content: "<p>Option A</p>" },
					{ optionId: "opt b", format: "text", content: "Plain text" },
				],
				nextRounds: [{ roundId: "r-next", preview: { format: "html", content: "<p>Next preview</p>" } }],
			},
			null,
		);
		assert.equal(resolvePageHtml(`/_walkr/compare/o/${FRAME_CAP}/${SID}/opt%20a`), "<p>Option A</p>");
		assert.equal(resolvePageHtml(`/_walkr/compare/o/${FRAME_CAP}/${SID}/next/r-next`), "<p>Next preview</p>");
		assert.equal(resolvePageHtml(`/_walkr/compare/o/${FRAME_CAP}/${SID}/opt%20b`), null);
		assert.equal(resolvePageHtml(`/_walkr/compare/o/${"1".repeat(64)}/${SID}/opt%20a`), null);
		assert.equal(resolvePageHtml(`/_walkr/compare/o/${FRAME_CAP}/20260102T030405Z-ffffffffffff/opt%20a`), null);
	});

	it("resolves Feedback component previews, relay proofs, decision overviews, and earlier rounds", () => {
		setDrawnView(null, {
			sessionId: SID,
			relay: false,
			items: [
				{
					itemId: "comp-1",
					kind: "component",
					preview: { format: "html", content: "<p>Current preview</p>" },
					rounds: [{ round: 1, preview: { format: "html", content: "<p>Round 1 preview</p>" } }],
				},
				{
					itemId: "dec-1",
					kind: "decision",
					options: [{ optionId: "choice-1", overview: { format: "html", content: "<p>Overview 1</p>" } }],
					rounds: [
						{
							round: 1,
							options: [{ optionId: "choice-0", overview: { format: "html", content: "<p>Old overview</p>" } }],
						},
					],
				},
			],
		});
		assert.equal(resolvePageHtml(`/_walkr/feedback/o/${FRAME_CAP}/${SID}/comp-1/preview`), "<p>Current preview</p>");
		assert.equal(
			resolvePageHtml(`/_walkr/feedback/o/${FRAME_CAP}/${SID}/comp-1/rounds/1/preview`),
			"<p>Round 1 preview</p>",
		);
		assert.equal(resolvePageHtml(`/_walkr/feedback/o/${FRAME_CAP}/${SID}/dec-1/choice-1`), "<p>Overview 1</p>");
		assert.equal(
			resolvePageHtml(`/_walkr/feedback/o/${FRAME_CAP}/${SID}/dec-1/rounds/1/choice-0`),
			"<p>Old overview</p>",
		);

		setDrawnView(null, {
			sessionId: SID,
			relay: true,
			items: [
				{
					itemId: "v-1",
					kind: "component",
					preview: { format: "html", content: "<p>Proof 2</p>" },
					rounds: [{ round: 1, preview: { format: "html", content: "<p>Round 1</p>" } }],
				},
			],
		});
		assert.equal(resolvePageHtml(`/_walkr/feedback/o/${FRAME_CAP}/${SID}/v-1/proof-2`), "<p>Proof 2</p>");
		assert.equal(resolvePageHtml(`/_walkr/feedback/o/${FRAME_CAP}/${SID}/v-1/preview`), null);
		assert.equal(resolvePageHtml(`/_walkr/feedback/o/${FRAME_CAP}/${SID}/v-1/rounds/1/preview`), "<p>Round 1</p>");
	});

	it("shows a one-line message and unregisters the frame when a name is not in the drawn view", () => {
		setDrawnView(
			{ sessionId: SID, options: [{ optionId: "a", format: "html", content: "<p>A</p><link rel=stylesheet>" }] },
			null,
		);
		const frame = makeFrame() as unknown as HTMLIFrameElement;
		const valid = `/_walkr/compare/o/${FRAME_CAP}/${SID}/a`;
		showPage(frame, valid);
		assert.equal(shownPageOf(frame), valid);
		assert.ok(frame.srcdoc.includes("<p>A</p>"));
		assert.ok(!frame.srcdoc.includes("<link"));

		showPage(frame, `/_walkr/compare/o/${FRAME_CAP}/${SID}/missing`);
		assert.equal(shownPageOf(frame), undefined);
		assert.equal(frame.srcdoc, MISSING_PAGE_HTML);
	});
});

describe("Walkr srcdoc frame checks", () => {
	const dom = { url: (doc: Document) => doc.URL };

	it("accepts a registered frame on about:srcdoc (with or without fragment) and rejects about:blank or mismatch", () => {
		setDrawnView({ sessionId: SID, options: [{ optionId: "a", format: "html", content: "<p>A</p>" }] }, null);
		const name = `/_walkr/compare/o/${FRAME_CAP}/${SID}/a`;
		const raw = makeFrame("about:srcdoc#top", "about:srcdoc#top");
		const frame = raw as unknown as HTMLIFrameElement;
		showPage(frame, name);

		assert.equal(
			frameUrlMatchesSrcdoc({ frame, expectedUrl: name }, raw.contentDocument as unknown as Document, dom),
			true,
		);
		assert.equal(
			frameUrlMatchesSrcdoc(
				{ frame, expectedUrl: `https://pi.example${name}` },
				raw.contentDocument as unknown as Document,
				dom,
			),
			true,
		);
		assert.equal(frameMatchesSrcdoc(frame, raw.contentDocument as unknown as Document), true);

		// Different expected name is rejected.
		assert.equal(
			frameUrlMatchesSrcdoc(
				{ frame, expectedUrl: `/_walkr/compare/o/${FRAME_CAP}/${SID}/b` },
				raw.contentDocument as unknown as Document,
				dom,
			),
			false,
		);

		// about:blank in document or window is never accepted.
		raw.contentDocument = { URL: "about:blank" };
		assert.equal(
			frameUrlMatchesSrcdoc({ frame, expectedUrl: name }, raw.contentDocument as unknown as Document, dom),
			false,
		);
		assert.equal(frameMatchesSrcdoc(frame, raw.contentDocument as unknown as Document), false);

		raw.contentDocument = { URL: "about:srcdoc" };
		raw.contentWindow = { location: { href: "about:blank" } };
		assert.equal(
			frameUrlMatchesSrcdoc({ frame, expectedUrl: name }, raw.contentDocument as unknown as Document, dom),
			false,
		);
		assert.equal(frameMatchesSrcdoc(frame, raw.contentDocument as unknown as Document), false);

		// Missing page unregisters the frame so neither Pickr nor height fit attaches.
		raw.contentWindow = { location: { href: "about:srcdoc" } };
		showPage(frame, `/_walkr/compare/o/${FRAME_CAP}/${SID}/gone`);
		assert.equal(
			frameUrlMatchesSrcdoc({ frame, expectedUrl: `/_walkr/compare/o/${FRAME_CAP}/${SID}/gone` }, null, dom),
			false,
		);
		assert.equal(frameMatchesSrcdoc(frame, raw.contentDocument as unknown as Document), false);
	});
});
