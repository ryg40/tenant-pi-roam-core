// The other plugins' tiles on Home (`useHomeTiles`, `home-parts.tsx`) in a page, three plugins contributing a `tile`
// part each through `homePart`: every part telling a tile gets one, in plugin order, a part telling none is left out,
// and a part's tile follows what it tells. Coding's tile opens the address another plugin's `coding` part tells, else the
// coding app. Component tests: each is what Home answers from the registry on one page.

import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { defineFacet } from "@earendil-works/pi-roam/v1";
import { CodingApp } from "@earendil-works/pi-roam/v1/coding";
import { componentPage } from "@earendil-works/pi-roam/v1/testing/component";
import { homePath } from "@earendil-works/pi-roam/v1/web";
import { waitFor } from "@testing-library/dom";
import { useLayoutEffect, useState } from "react";
import { type HomeTileProps, homePart, type PixelGlyph } from "../contract.web.ts";
import { FirstRun } from "../first-run.tsx";
import { useHomeTiles } from "../home-parts.tsx";

const DOT: PixelGlyph = { columns: 1, cells: [[0, 0, "blue"]] };

/** A part telling the tile `title`, always. */
function telling(title: string) {
	return function Tells({ onTile }: HomeTileProps) {
		useLayoutEffect(() => onTile({ title, glyph: DOT, path: `/${title}` }), [onTile, title]);
		return null;
	};
}

/** A part telling no tile until its button is pressed. */
function Later({ onTile }: HomeTileProps) {
	const [shown, setShown] = useState(false);
	useLayoutEffect(() => onTile(shown ? { title: "b", glyph: DOT, path: "/b" } : null), [onTile, shown]);
	return (
		<button data-later="" onClick={() => setShown(true)} type="button">
			Show
		</button>
	);
}

/** The tiles' titles, in their order, after the parts' components. */
function Tiles() {
	const { tiles, ways } = useHomeTiles();
	return (
		<>
			{ways}
			<output data-tiles="">{tiles.map(({ part, tile }) => `${part}:${tile.title}`).join(" ")}</output>
		</>
	);
}

describe("the other plugins' tiles", () => {
	it("are every part's that tells one, in plugin order", async () => {
		const page = await componentPage({
			// Home's web facet serves the registry.
			builtIns: ["home"],
			facets: [
				{
					name: "acme-a",
					facet: defineFacet((_host, self) =>
						homePart(self, { slot: "tile", part: "acme-a.tile", component: telling("a") }),
					),
				},
				{
					name: "acme-b",
					facet: defineFacet((_host, self) =>
						homePart(self, { slot: "tile", part: "acme-b.tile", component: Later }),
					),
				},
				{
					name: "acme-c",
					facet: defineFacet((_host, self) =>
						homePart(self, { slot: "tile", part: "acme-c.tile", component: telling("c") }),
					),
				},
			],
		});
		page.render(<Tiles />);
		const told = () => document.querySelector("[data-tiles]")?.textContent;
		await waitFor(() => assert.equal(told(), "acme-a.tile:a acme-c.tile:c"));
		document.querySelector<HTMLButtonElement>("[data-later]")?.click();
		await waitFor(() => assert.equal(told(), "acme-a.tile:a acme-b.tile:b acme-c.tile:c"));
	});
});

describe("where Coding leads", () => {
	for (const [name, told, opens] of [
		["the address a part tells", "/?app=acme.desk.desk", "/?app=acme.desk.desk"],
		["the coding app when a part tells none", null, homePath([], CodingApp)],
		["the coding app when there is no part", undefined, homePath([], CodingApp)],
	] as const)
		it(`is ${name}`, async () => {
			const desk = defineFacet((_host, self) => {
				if (told === undefined) return;
				homePart(self, {
					slot: "coding",
					part: "acme-desk.coding",
					component: ({ onPath }) => {
						useLayoutEffect(() => onPath(told), [onPath]);
						return null;
					},
				});
			});
			const page = await componentPage({
				as: "owner",
				builtIns: ["home"],
				facets: [{ name: "acme-desk", facet: desk }],
			});
			page.render(
				<FirstRun entrance="none" mode="returning" pi={page.pi} providers={[]} radius={undefined} things={[]} />,
			);
			await page.loaded();
			await page.user.click(document.querySelector('[data-app-tile="coding"]')!);
			await waitFor(() => assert.equal(page.moves.at(-1)?.to, opens));
		});
});
