// A page beside a chat in Coding, in a real Chromium on a real Pi with a stand-in core of hc, a stand-in chat and a
// stand-in page: only there is a scroll place, a reload and a history. What stands beside the chat never mounts it anew.
import assert from "node:assert/strict";
import { cp, mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { basename, join } from "node:path";
import { after, afterEach, before, it } from "node:test";
import { fileURLToPath } from "node:url";
import { BACKGROUND_CONTEXT as context } from "@earendil-works/pi-roam/v1";
import { type OpenedPage, openPage, owner } from "@earendil-works/pi-roam/v1/testing";
import { besideAt } from "../beside.ts";
import { codingTarget, projectPath } from "../coding-route.ts";
import { spaceSegments } from "../hold.ts";
import { rolesPath } from "../pages.ts";
import { standInCore } from "./stand-in-core.ts";

const MEMORY = "tenant.memory.memory";
const CHAT = "/-/~hc/p/garden?app=pi.coding.app";
const beside = (place: string, piece = "") => `/-/~hc/p/garden/~${place}/${MEMORY}${piece}?app=pi.coding.app`;
const DESKTOP = { width: 1400, height: 800, phone: false } as const;
const PHONE = { width: 390, height: 844, phone: true } as const;

/** The project chat of `tenant.hc-chat`: a box and a list that scrolls. */
const CHAT_FACET = `import { defineFacet, plugin } from "@earendil-works/pi-roam/v1";
import { Components, componentOf, plugin as web } from "@earendil-works/pi-roam/v1/web";
const ProjectChat = web("tenant.hc-chat").component("project-chat");
const Chat = () => (
	<div style={{ display: "flex", flexDirection: "column", blockSize: "100%" }}>
		<div data-list="" style={{ flex: 1, overflow: "auto" }}><div style={{ blockSize: 5000 }} /></div>
		<textarea aria-label="message" data-box="" />
	</div>
);
export default defineFacet((_host, self) => self.contribute(Components, [componentOf(ProjectChat, Chat)]));
`;

/** A page with a field, a link to another piece of it, and its link in the title bar, which leads to the window. */
const PAGE_FACET = `import { defineFacet, Translations } from "@earendil-works/pi-roam/v1";
import { appView, homePath, NeurologyIcon, pageHold, plugin } from "@earendil-works/pi-roam/v1/web";
import { TitleBarItem } from "@earendil-works/pi-roam/v1/web/chrome";
const APP = plugin("tenant.memory").app("memory");
const messages = plugin("tenant.memory").messages({ en: { title: "Memory" } });
const Page = ({ route }) => (
	<div data-page={route.value}>
		<input aria-label="words" data-words="" />
		<a data-next="" href={homePath(["next"], APP)}>next</a>
	</div>
);
const Entry = () => (
	<TitleBarItem id="tenant.memory.open">
		<a data-entry="" href={homePath(["~beside", APP], plugin("tenant.hc-window").app("window"))}>Memory</a>
	</TitleBarItem>
);
export default defineFacet((_host, self) => {
	appView(self, {
		id: APP, title: messages.message("title"), icon: NeurologyIcon, component: Page, listed: false,
		route: { parse: ([piece = ""]) => ({ value: piece, inner: [] }), format: (piece) => (piece === "" ? [] : [piece]) },
	});
	pageHold(self, Entry);
	self.contribute(Translations, messages.translations);
});
`;

let folder: string;
let plugins: string[];
let core: Awaited<ReturnType<typeof standInCore>>;
let opened: OpenedPage | undefined;
const socket = process.env.HC_SOCKET;

before(async () => {
	folder = await mkdtemp(join(tmpdir(), "hc-window-"));
	// The plugin looks for the core here: never a real one.
	process.env.HC_SOCKET = join(folder, "core.sock");
	core = await standInCore(process.env.HC_SOCKET);
	core.terminals = [
		{
			address: "t1",
			state: "live",
			turn: 1,
			created_ms: 1,
			labels: { "skill.role": "coordinator", "herdr.space": "garden", "herdr.tab": "one", where: "garden / one" },
			title: "coordinator",
			cwd: "/work",
			status: { state: "idle", app: "pi" },
		},
	];
	const window = join(folder, "hc-window");
	await cp(fileURLToPath(new URL("../", import.meta.url)), window, {
		recursive: true,
		filter: (path) => basename(path) !== "node_modules",
	});
	plugins = [window];
	for (const [name, facet] of [
		["tenant.hc-chat", CHAT_FACET],
		["tenant.memory", PAGE_FACET],
	] as const) {
		const root = join(folder, name);
		await mkdir(root);
		await writeFile(
			join(root, "plugin.json"),
			JSON.stringify({ name, version: "0.1.0", title: name, description: "A stand-in" }),
		);
		await writeFile(join(root, "web.tsx"), facet);
		plugins.push(root);
	}
});

afterEach(async () => {
	await opened?.close(context);
	opened = undefined;
});

after(async () => {
	await core.stop();
	await rm(folder, { recursive: true, force: true });
	if (socket === undefined) delete process.env.HC_SOCKET;
	else process.env.HC_SOCKET = socket;
});

const at = (selector: string) => `document.querySelector(${JSON.stringify(selector)})`;
const sees = (selector: string) => `${at(selector)}?.checkVisibility({ visibilityProperty: true }) === true`;
const isAt = (address: string) => `location.pathname + location.search === ${JSON.stringify(address)}`;

it("keeps the box, the scroll place and the text of the page through open, change, full, fold and open again", async () => {
	opened = await openPage({ plugins, as: owner, viewport: DESKTOP }, context);
	const { browser } = opened;
	await opened.open(CHAT);
	await browser.wait(`${sees("[data-box]")} && ${sees("[data-entry]")}`);
	await browser.type("[data-box]", "half a sentence");
	await browser.evaluate(`${at("[data-list]")}.scrollTop = 1234; window.box = ${at("[data-box]")}; null`);
	const kept = () =>
		browser.evaluate(`[window.box === ${at("[data-box]")}, window.box.value, ${at("[data-list]")}.scrollTop].join()`);
	const both = `${sees("[data-box]")} && ${sees("[data-words]")}`;

	await browser.click("[data-entry]");
	await browser.wait(`${isAt(beside("half"))} && ${both}`);
	assert.equal(await kept(), "true,half a sentence,1234", "opened");
	await browser.type("[data-words]", "a word");
	await browser.click("[data-next]");
	await browser.wait(`${isAt(beside("half", "/next"))} && ${both}`);
	assert.equal(await kept(), "true,half a sentence,1234", "another piece");
	await browser.evaluate(
		`${at("[data-entry]")}.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true, composed: true, shiftKey: true })); null`,
	);
	await browser.wait(`${isAt(beside("full", "/next"))} && ${sees("[data-words]")} && !${sees("[data-box]")}`);
	await browser.click("[data-hc-beside-close]");
	await browser.wait(`${isAt(CHAT)} && ${sees("[data-box]")} && !${sees("[data-words]")}`);
	assert.equal(await kept(), "true,half a sentence,1234", "folded");
	await browser.click("[data-entry]");
	await browser.wait(`${isAt(beside("half", "/next"))} && ${both}`);
	assert.equal(await browser.evaluate(`${at("[data-words]")}.value`), "a word");
	// Right after the press in the title bar, with none in the chat: the key folds the page too.
	const altShiftF = { key: "F", code: "KeyF", windowsVirtualKeyCode: 70, modifiers: 1 | 8 };
	for (const type of ["keyDown", "keyUp"]) await browser.call("Input.dispatchKeyEvent", { type, ...altShiftF });
	await browser.wait(`${isAt(CHAT)} && ${sees("[data-box]")} && !${sees("[data-words]")}`);
	assert.deepEqual(browser.errors, []);
});

it("brings the page back after a reload, and Back goes to the chat alone", async () => {
	opened = await openPage({ plugins, as: owner, viewport: DESKTOP }, context);
	const { browser } = opened;
	await opened.open(CHAT);
	await browser.wait(`${sees("[data-box]")} && ${sees("[data-entry]")}`);
	await browser.click("[data-entry]");
	await browser.wait(isAt(beside("half")));
	await browser.reload();
	await browser.wait(`${isAt(beside("half"))} && ${sees("[data-box]")} && ${sees("[data-words]")}`);
	await browser.back();
	await browser.wait(`${isAt(CHAT)} && ${sees("[data-box]")} && !${sees("[data-words]")}`);
	assert.deepEqual(browser.errors, []);
});

it("shows one view on a phone, and Fold leads back to the chat", async () => {
	opened = await openPage({ plugins, as: owner, viewport: PHONE }, context);
	const { browser } = opened;
	await opened.open(beside("half"));
	await browser.wait(`${sees("[data-words]")} && ${at("[data-box]")} !== null && !${sees("[data-box]")}`);
	await browser.click("[data-hc-beside-close]");
	await browser.wait(`${isAt(CHAT)} && ${sees("[data-box]")} && !${sees("[data-words]")}`);
	assert.deepEqual(browser.errors, []);
});

it("reads the page behind the project, and calls a piece broken that is no page of this place", () => {
	const read = (...end: string[]) => {
		const target = codingTarget(["~hc", "p", "far", "s1", ...end]);
		assert.ok(target?.kind === "p");
		return [target.id, target.page];
	};
	const page = { kind: "page", app: MEMORY, piece: ["~in", "x"] };
	assert.deepEqual(read("~half", MEMORY, "~in", "x"), ["far/s1", { ...page, place: "half" }]);
	assert.deepEqual(read("~full", MEMORY, "~in", "x"), ["far/s1", { ...page, place: "full" }]);
	for (const end of [["~half"], ["~half", "pi.home"], ["~full", "tenant.hc-terminal.terminal"], ["~beside", MEMORY]])
		assert.deepEqual(read(...end), ["far/s1", "broken"], end.join("/"));
});

it("leads back to its own space, also when a part of its id reads as a word of the address", () => {
	const spaces = ["far/s1", "far/s1/~half"];
	const page = besideAt(MEMORY, [], "half");
	for (const space of spaces)
		for (const beside of [undefined, page]) {
			const [, , ...piece] = new URL(projectPath(space, beside), "http://pi").pathname.split("/");
			const target = codingTarget(piece.map(decodeURIComponent));
			assert.ok(target?.kind === "p");
			const found = spaces.filter((id) => spaceSegments(id).join("/") === target.id);
			assert.deepEqual([found, target.page], [[space], beside]);
		}
});

it("names a space to tenant.hc-roles by the plain parts of its id, as that plugin reads them", () => {
	assert.equal(rolesPath("far/~x"), "/-/far/~x?app=tenant.hc-roles.roles");
});
