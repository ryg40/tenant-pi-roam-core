// Whether a page takes the size back that another viewer took: a Herdr window attaches and resizes by itself after a
// split on this page, and the same size can also mean that a person uses the other viewer.

import assert from "node:assert/strict";
import { afterEach, beforeEach, describe, it, mock } from "node:test";
import { SizeClaim } from "../size-claim.ts";
import type { Cells } from "../socket-protocol.ts";

/** Longer than each wait of the page. */
const LONG_MS = 20_000;

/** hc with one terminal: the changes of its size, which each page hears. */
function core() {
	const pages: SizeClaim[] = [];
	const heard: string[] = [];
	let now = "";
	const give = ({ cols, rows }: Cells) => {
		if (now === `${cols}x${rows}`) return;
		now = `${cols}x${rows}`;
		heard.push(now);
		for (const page of pages) page.told({ cols, rows });
	};
	return {
		heard,
		/** Another viewer gives the terminal a size. */
		give,
		/** An attached page whose window has the focus; without `cols` another view covers the terminal there. */
		page(cols: number | undefined) {
			const window: { focus: boolean; use: number | undefined } = { focus: true, use: undefined };
			const size = new SizeClaim(
				cols === undefined ? undefined : { cols, rows: 24 },
				give,
				() => window.focus,
				() => window.use,
			);
			pages.push(size);
			size.attached();
			heard.length = 0;
			return { size, window };
		},
		/** The changes since the last call, with all that the pages do by themselves. */
		changes() {
			// In steps: a timer that one page sets for the answer of another one counts from the end of its step.
			for (let step = 0; step < LONG_MS; step += 100) mock.timers.tick(100);
			return heard.splice(0);
		},
	};
}

describe("a size that another viewer gives the terminal", () => {
	beforeEach(() => {
		mock.timers.enable({ apis: ["setTimeout", "Date"] });
		mock.method(performance, "now", () => Date.now());
	});
	afterEach(() => {
		mock.timers.reset();
		mock.restoreAll();
	});

	it("just after a use of the page is answered one time and within a second, also when the viewer fits in two steps", () => {
		const { page, give, changes, heard } = core();
		const { window } = page(88);
		window.use = performance.now();
		give({ cols: 120, rows: 40 });
		mock.timers.tick(300);
		give({ cols: 210, rows: 119 });
		mock.timers.tick(700);
		assert.equal(heard.at(-1), "88x24");
		assert.deepEqual(changes(), ["120x40", "210x119", "88x24"]);
		give({ cols: 210, rows: 119 });
		assert.deepEqual(changes(), ["210x119"], "no second time for the same use");
		window.use = performance.now();
		give({ cols: 209, rows: 119 });
		mock.timers.tick(300);
		// The person splits again while the page waits, and the viewer answers that late.
		window.use = performance.now();
		mock.timers.tick(700);
		assert.deepEqual(heard, ["209x119", "88x24"], "one time, within a second");
		give({ cols: 105, rows: 119 });
		assert.equal(changes().at(-1), "88x24", "the first use does not spend the second one");
	});

	it("is not answered without a use, long after it, or when the window has or gets no focus", () => {
		const { page, give, changes } = core();
		const { size, window } = page(88);
		give({ cols: 210, rows: 119 });
		assert.deepEqual(changes(), ["210x119"]);
		window.use = performance.now() - LONG_MS;
		give({ cols: 209, rows: 119 });
		assert.deepEqual(changes(), ["209x119"]);
		window.use = performance.now();
		give({ cols: 208, rows: 119 });
		size.blurred();
		assert.deepEqual(changes(), ["208x119"]);
		window.focus = false;
		give({ cols: 207, rows: 119 });
		window.focus = true;
		assert.deepEqual(changes(), ["207x119"]);
	});

	it("stays while another view or page covers the terminal, and the page takes its size when it shows", () => {
		const { page, give, changes } = core();
		const { size, window } = page(undefined);
		give({ cols: 210, rows: 119 });
		size.focused();
		size.used();
		assert.deepEqual([size.wanted, changes()], [null, ["210x119"]]);
		size.resized({ cols: 88, rows: 24 });
		assert.deepEqual(changes(), ["88x24"]);
		window.use = performance.now();
		give({ cols: 200, rows: 50 });
		size.covered();
		size.focused();
		size.attached();
		assert.deepEqual([size.wanted, changes()], [null, ["200x50"]]);
		give({ cols: 201, rows: 50 });
		size.resized({ cols: 88, rows: 24 });
		assert.deepEqual(changes(), ["201x50", "88x24"]);
	});

	it("comes to rest with two pages that were both just used", () => {
		const { page, changes } = core();
		const [a, b] = [page(100), page(60)];
		a.window.use = performance.now();
		a.size.used();
		b.window.use = performance.now();
		b.size.used();
		const all = changes();
		assert.ok(all.length <= 4, `one time each at most: ${all}`);
		assert.equal(all.at(-1), "60x24", "the page that was used last has it");
		assert.deepEqual(changes(), []);
	});
});
