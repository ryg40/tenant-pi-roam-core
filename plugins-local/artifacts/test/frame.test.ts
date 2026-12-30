// A stored HTML page in a real Chromium on a real Pi: only there do its scripts run, and only there do the content policy,
// the sandbox and a press on a link exist.

import assert from "node:assert/strict";
import { cp, mkdtemp, rm } from "node:fs/promises";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { basename, join } from "node:path";
import { after, before, it } from "node:test";
import { fileURLToPath } from "node:url";
import { BACKGROUND_CONTEXT as context } from "@earendil-works/pi-roam/v1";
import { type OpenedPage, openPage, owner } from "@earendil-works/pi-roam/v1/testing";
import { HTML, standInStore } from "./stand-in-store.ts";

const ROOT = fileURLToPath(new URL("../", import.meta.url));

let folder: string;
let store: Awaited<ReturnType<typeof standInStore>>;
let opened: OpenedPage;
/** Another site, and what was asked of it: the path, and the address that the request says it came from. */
let far: Server;
const asked: string[] = [];

before(async () => {
	far = createServer((request, response) => {
		if (request.url !== "/favicon.ico") asked.push(`${request.url} ${request.headers.referer ?? ""}`);
		response.end();
	});
	await new Promise<void>((listens) => far.listen(0, "127.0.0.1", listens));
	folder = await mkdtemp(join(tmpdir(), "artifacts-frame-"));
	store = await standInStore(folder);
	await store.replaceOnDisk(HTML.slug, storedPage(`http://127.0.0.1:${(far.address() as AddressInfo).port}`));
	const plugin = join(folder, "plugin");
	await cp(ROOT, plugin, { recursive: true, filter: (path) => basename(path) !== "node_modules" });
	const viewport = { width: 1200, height: 900, phone: false };
	opened = await openPage({ plugins: [plugin], as: owner, viewport }, context);
	await opened.open(`/-/~page/${HTML.slug}?app=tenant.artifacts.stored-pages`);
});

after(async () => {
	await opened?.close(context);
	store?.restore();
	await new Promise((closed) => far.close(closed));
	await rm(folder, { recursive: true, force: true });
});

/** What the page answers: what its script reaches, where its links are, and how far it is scrolled. */
type Said = {
	readonly reached: readonly string[];
	readonly links: Readonly<Record<string, { readonly x: number; readonly y: number }>>;
	readonly scrolled: number;
};

/** A page whose script adds a link and answers each message, and that has a page of its own in it. */
const storedPage = (site: string) => `<!doctype html><title>stored</title>
<a id="web" href="${site}/web" target="_self">web</a> <a id="in" href="#end" target="_blank">end</a>
<a id="near" href="near.html">near</a> <a id="turns" href="#turned" style="position: fixed; right: 50px">turns</a>
<iframe id="inner" srcdoc="<!doctype html><body style=margin:0><a href=${site}/inner>inner</a>"></iframe>
<p id="end" style="margin-block: 3000px">end</p>
<p id="turned" style="margin-block: 3000px">turned</p>
<script>
	const late = document.body.insertBefore(document.createElement("a"), document.body.firstChild);
	late.id = "late"; late.href = "${site}/late"; late.textContent = "late";
	const turns = document.getElementById("turns");
	turns.onclick = () => setTimeout(() => { turns.href = "${site}/turns"; });
	const tried = async (act) => { try { await act(); return "reached"; } catch { return "refused"; } };
	const loads = (src) => new Promise((onload, onerror) => Object.assign(new Image(), { onload, onerror, src }));
	const reached = Promise.all([origin, document.compatMode, tried(() => fetch("${site}/fetch", { mode: "no-cors" })),
		tried(() => loads("${site}/image")), tried(() => parent.document.title), tried(() => localStorage.length)]);
	addEventListener("message", async ({ source }) => {
		const links = Object.fromEntries([...document.querySelectorAll("[id]")].map((link) => {
			const { x, y } = link.getBoundingClientRect();
			return [link.id, { x, y }];
		}));
		source.postMessage({ reached: await reached, links, scrolled: scrollY }, "*");
	});
</script>`;

/** Asks the page, again until it is there: no other way leads into a frame with an origin of its own. */
const ask = () =>
	opened.browser.evaluate<Said>(`new Promise((resolve) => {
		const frame = () => document.querySelector("[data-artifacts-frame]")?.contentWindow;
		const again = setInterval(() => frame()?.postMessage("say", "*"), 50);
		addEventListener("message", function heard({ data, source }) {
			if (source !== frame() || data?.reached === undefined) return;
			clearInterval(again);
			removeEventListener("message", heard);
			resolve(data);
		});
	})`);

/** Presses the element `id` of the page with the mouse. */
async function press(id: string): Promise<void> {
	const { x, y } = (await ask()).links[id] ?? assert.fail(id);
	const frame = await opened.browser.box("[data-artifacts-frame]");
	const point = { x: frame.x + x + 6, y: frame.y + y + 10 };
	for (const type of ["mouseMoved", "mousePressed", "mouseReleased"])
		await opened.browser.call("Input.dispatchMouseEvent", {
			type,
			...point,
			button: "left",
			buttons: 1,
			clickCount: 1,
		});
}

it("runs its script, in an origin of its own and with no way to the network or the Pi", async () => {
	const { reached } = await ask();
	assert.deepEqual(reached, ["null", "CSS1Compat", "refused", "refused", "refused", "refused"]);
	assert.deepEqual(asked, []);
});

it("opens a web link in a new tab, and keeps the page at a link inside of it", async () => {
	for (const id of ["web", "late", "inner"]) {
		await press(id);
		while (asked.length === 0) await new Promise((next) => setTimeout(next, 50));
		// Without the address of the Pi.
		assert.deepEqual(asked.splice(0), [`/${id} `]);
	}
	const tabs = await opened.browser.others();
	assert.equal(tabs.length, 3);
	await press("near");
	await press("in");
	while ((await ask()).scrolled < 1000) await new Promise((next) => setTimeout(next, 50));
	assert.deepEqual(await opened.browser.others(), tabs, "no other tab");
});

it("goes by the address that a link has at the press, also when it had another one before", async () => {
	const tabs = await opened.browser.others();
	// Its place is below the one that the case above went to, so only this press can lead there.
	assert.ok((await ask()).scrolled < 5000);
	await press("turns");
	while ((await ask()).scrolled < 5000) await new Promise((next) => setTimeout(next, 50));
	assert.deepEqual(await opened.browser.others(), tabs, "no other tab");
	await press("turns");
	while (asked.length === 0) await new Promise((next) => setTimeout(next, 50));
	assert.deepEqual(asked.splice(0), ["/turns "]);
	assert.equal((await opened.browser.others()).length, tabs.length + 1);
});
