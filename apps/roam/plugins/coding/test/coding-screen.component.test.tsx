// A plugin's rail link and scrolling screen in the coding app, with the real drawer and browser history.

import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { defineFacet } from "@earendil-works/pi-roam/v1";
import { DESKTOP, PHONE } from "@earendil-works/pi-roam/v1/testing";
import { Components, componentOf, homePath, useLinkHref } from "@earendil-works/pi-roam/v1/web";
import { at, codingPage } from "../../../test/coding-page.tsx";
import { absent, back, gone, here, present } from "../../../test/world-page.tsx";
import { CodingApp } from "../contract.ts";
import { CodingRailSections, CodingScreen } from "../contract.web.ts";
import { openRail, press } from "./app-page.ts";

const board = homePath(["~boards", "launch"], CodingApp);

function Row() {
	return (
		<a data-board-link="" href={useLinkHref()(board)}>
			Launch
		</a>
	);
}

function Board({ piece }: { readonly piece: readonly string[] }) {
	return (
		<div data-board={piece.join("/")} style={{ flex: 1, overflow: "auto" }}>
			<div style={{ height: "200vh" }} />
		</div>
	);
}

const facet = defineFacet((_host, self) => {
	self.contribute(Components, [componentOf(CodingScreen, Board)]);
	self.contribute(CodingRailSections, [{ slot: "body", part: "test.boards.recent", order: 5, component: Row }]);
});
const facets = [{ name: "boards", facet }];

describe("a plugin's screen beside the coding rail", () => {
	for (const viewport of [DESKTOP, PHONE]) {
		it(`opens in one step and Back returns to the session with the rail drawer closed (${viewport.phone ? "phone" : "desktop"})`, async () => {
			const { page, address, loose } = await codingPage({ viewport, facets }, ({ pi, loose }) => ({
				address: at([pi, loose]),
			}));
			await present(`[data-coding-session='${loose}']`);
			await openRail(page, viewport);
			const rail = await present("[data-coding-rail]");
			await press(page, "[data-board-link]");
			const screen = await present("[data-board='~boards/launch']");
			await gone("[data-coding-drawer]");
			assert.equal(here(), board);
			assert.ok(rail.isConnected, "the rail stays mounted");
			assert.ok(screen.clientHeight > 0 && screen.scrollHeight > screen.clientHeight, "the board itself scrolls");
			assert.ok(screen.getBoundingClientRect().right <= innerWidth, "the whole width fits");
			await back();
			await present(`[data-coding-session='${loose}']`);
			assert.equal(here(), address);
			assert.ok(absent("[data-coding-drawer]"));
		});
	}

	it("opens at the saved address and New returns to the start composer", async () => {
		const { page } = await codingPage({ facets }, () => ({ address: board }));
		await present("[data-board='~boards/launch']");
		assert.equal(here(), board);
		await press(page, "[data-coding-new]");
		await present("[data-coding-start]");
		assert.ok(absent("[data-board]"));
	});

	it("shows the start composer at that address without the plugin", async () => {
		await codingPage({}, () => ({ address: board }));
		await present("[data-coding-start]");
	});
});
