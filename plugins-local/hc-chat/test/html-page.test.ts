// HTML of an agent in the chat, in a real Chromium on a real Pi: only there do the content policy, the sandbox and the
// height of a frame exist. The text of an agent can come from a foreign page or a mail. So it reaches no other computer,
// not the page around it and not the sign-in; a block that is not complete draws nothing; a false height does nothing. A
// style can hold up the whole chat, except in a Chromium on a computer: any other browser draws only when asked.
import assert from "node:assert/strict";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { type AddressInfo, createServer, type Server } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, afterEach, before, it } from "node:test";
import { BACKGROUND_CONTEXT as context } from "@earendil-works/pi-roam/v1";
import { type OpenedPage, openPage, owner } from "@earendil-works/pi-roam/v1/testing";
import { engineIn, pluginCopy } from "./chat-server.ts";

const DESKTOP = { width: 1200, height: 900, phone: false } as const;

let home: string;
let plugin: string;
/** Another computer: it counts who connects. */
let other: Server;
let connections = 0;
let opened: OpenedPage | undefined;

before(async () => {
	home = await mkdtemp(join(tmpdir(), "hc-chat-"));
	plugin = await pluginCopy(home);
	other = createServer((socket) => {
		connections += 1;
		socket.destroy();
	});
	await new Promise<void>((listens) => other.listen(0, "127.0.0.1", listens));
});

afterEach(async () => {
	await opened?.close(context);
	opened = undefined;
});

after(async () => {
	await new Promise((closed) => other.close(closed));
	await rm(home, { recursive: true, force: true });
});

/** A new terminal for each case: a server can stay for the next one. */
let terminals = 0;

/** A chat with these answers, in a page of its owner. */
async function chatWith(answers: readonly string[]) {
	terminals += 1;
	const address = `t${terminals}`;
	const lines = [
		{ type: "hello", v: 1, address, agent: "pi", can_send: true, read_only_reason: null },
		{ type: "session.snapshot", session: "s1", state: "idle", kind: null, turns_total: 1, turns_sent: 1 },
		{ type: "turn.start", turn: 1, at: 1000, user: { text: "Draw", from: "owner" }, notice: null },
		...answers.map((text, n) => ({ type: "message", turn: 1, item: `a${n}`, role: "assistant", text, at: 2000 + n })),
		{ type: "session.ready", session: "s1" },
	];
	const list = { v: 1, terminals: [{ address, name: "worker-1", space: "demo", agent: "pi", state: "idle" }] };
	const engine = `const say = (value) => process.stdout.write(JSON.stringify(value) + "\\n");
		if (process.argv[2] === "list") say(${JSON.stringify(list)});
		if (process.argv[2] === "stream") {
			for (const line of ${JSON.stringify(lines)}) say(line);
			process.stdin.resume().on("end", () => process.exit(0));
		}`;
	await writeFile(join(engineIn(home), "main.mjs"), engine);
	opened = await openPage({ plugins: [plugin], as: owner, viewport: DESKTOP }, context);
	await opened.open(`/-/${address}?app=tenant.hc-chat.chat`);
	return opened.browser;
}

const fenced = (html: string) => `\`\`\`html\n${html}\n\`\`\``;

/** Is true once the frame of the block `n` told its height. */
const isDrawn = (n = 0) => `document.querySelectorAll("[data-hc-html-frame]")[${n}]?.style.blockSize.endsWith("px")`;

it("reaches no other computer, and runs nothing", async () => {
	const far = `127.0.0.1:${(other.address() as AddressInfo).port}`;
	const browser = await chatWith([
		fenced(`<!doctype html><html><head>
			<link rel="preconnect" href="http://${far}"><link rel="stylesheet" href="http://${far}/a.css">
			<link rel="dns-prefetch" href="//${far}"><link rel="prefetch" href="http://${far}/b">
			<meta http-equiv="refresh" content="0;url=http://${far}/c"><base href="http://${far}/">
			<style>@import "http://${far}/d.css"; @font-face { font-family: x; src: url(http://${far}/e) }
				body { font-family: x; background: url(http://${far}/f) } p { mask: url(http://${far}/g#m) }</style>
			<script>parent.postMessage("ran", "*"); fetch("http://${far}/h")</script><script src="http://${far}/i.js"></script>
			</head><body onload="parent.postMessage('ran', '*')" background="http://${far}/j">
			<img src="http://${far}/k" srcset="http://${far}/l 2x" onerror="parent.postMessage('ran', '*')">
			<iframe src="http://${far}/m"></iframe><object data="http://${far}/n"></object><embed src="http://${far}/o">
			<video src="http://${far}/p" poster="http://${far}/q" autoplay></video><input type="image" src="http://${far}/r">
			<svg><image href="http://${far}/s"/><a href="http://${far}/t"><set attributeName="href" to="http://${far}/u"/>x</a></svg>
			<p style="background: url(http://${far}/v)">The end of the page</p></body></html>`),
	]);
	await browser.evaluate(`window.heard = []; addEventListener("message", ({ data }) => heard.push(data))`);
	await browser.wait(isDrawn());
	// A picture that the page itself loads now comes after all that the frame asked for.
	const { port } = new URL(opened?.origin ?? "");
	await browser.evaluate(`fetch("http://127.0.0.1:${port}/").then((answer) => answer.text()).then(() => 1)`);
	assert.equal(connections, 0);
	assert.deepEqual(await browser.evaluate(`heard.filter((data) => data === "ran")`), []);
	// The counter does count: the same address, asked without the frame.
	await fetch(`http://${far}/`).catch(() => {});
	assert.equal(connections, 1);
});

it("gives a script that got in after all no way to the network, the chat, the sign-in, a form or a window", async () => {
	const browser = await chatWith([fenced("<p>A page</p>")]);
	await browser.wait(isDrawn());
	const before = await browser.evaluate<string>("location.href");
	// The frame as the chat made it, with one more script that has the nonce.
	const found = await browser.evaluate(`new Promise((resolve) => {
		const frame = document.querySelector("[data-hc-html-frame]").cloneNode();
		const nonce = document.querySelector("script[nonce]").nonce;
		const attack = async () => {
			const tried = async (act) => { try { return String(await act()); } catch (error) { return error.name; } };
			const picture = new Image();
			const said = {
				network: await tried(() => fetch(${JSON.stringify(opened?.origin)})),
				picture: await new Promise((done) => {
					addEventListener("securitypolicyviolation", ({ blockedURI }) => { if (blockedURI === picture.src) done("stopped by the policy"); });
					picture.onload = () => done("loaded");
					// The Pi itself refuses a picture to such a frame too, but then it was asked.
					picture.onerror = () => setTimeout(done, 500, "asked for");
					picture.src = ${JSON.stringify(`${opened?.origin}/icons/icon-192.png`)};
				}),
				storage: await tried(() => localStorage.length),
				cookie: await tried(() => document.cookie),
				chat: await tried(() => parent.document.title),
				window: await tried(() => open("about:blank")),
				top: await tried(() => { top.location.href = "about:blank"; }),
			};
			const form = document.body.appendChild(document.createElement("form"));
			form.target = "_top"; form.submit();
			parent.postMessage(said, "*");
		};
		addEventListener("message", ({ source, data }) => { if (source === frame.contentWindow && typeof data === "object") resolve(data); });
		frame.srcdoc = document.querySelector("[data-hc-html-frame]").srcdoc + '<script nonce="' + nonce + '">(' + attack + ')()</' + 'script>';
		document.body.append(frame);
	})`);
	assert.deepEqual(found, {
		network: "TypeError",
		picture: "stopped by the policy",
		storage: "SecurityError",
		cookie: "SecurityError",
		chat: "SecurityError",
		window: "null",
		top: "SecurityError",
	});
	assert.equal(await browser.evaluate("location.href"), before);
});

it("draws a page whose fields and pictures have the names of what our code reads, and the chat stands", async () => {
	const names = ["attributes", "childNodes", "localName", "namespaceURI", "append"];
	const browser = await chatWith([
		fenced(`<img name="createElementNS" src="data:image/gif;base64,R0lGODlhAQABAAAAACw=">
			<form>${names.map((name) => `<input name="${name}">`).join("")}</form><p>The end of the page</p>`),
		"The next answer",
	]);
	// The frame tells its height only when its script came to the end.
	await browser.wait(isDrawn());
	assert.match(await browser.text("[data-hc-thread]"), /The next answer/);
});

it("draws nothing of a block or a document that is not complete", async () => {
	const browser = await chatWith([
		"<!doctype html><html><body><p>A document without its end",
		fenced("<p>A whole block</p>"),
		"```html\n<p>A block without its end</p>",
	]);
	// The whole one is drawn, so the page is done with the others too.
	await browser.wait(isDrawn());
	assert.equal(await browser.evaluate(`document.querySelectorAll("[data-hc-html]").length`), 1);
	const code = await browser.evaluate<string[]>(
		`[...document.querySelectorAll('[data-hc-row="message"] pre')].map((element) => element.textContent)`,
	);
	assert.deepEqual(code, [
		"<!doctype html><html><body><p>A document without its end",
		"<p>A block without its end</p>",
	]);
});

it("draws nothing before a person asks, in a browser that is not a Chromium on a computer", async () => {
	const browser = await chatWith([fenced("<p>A page</p>")]);
	await browser.wait(isDrawn());
	const [chromium, other] = [[{ brand: "Chromium" }], [{ brand: "Another" }]];
	const phone = { width: 390, height: 844, phone: true } as const;
	for (const [name, said, viewport] of [
		["says nothing", undefined, DESKTOP],
		["another browser", { brands: other, mobile: false, platform: "Linux" }, DESKTOP],
		["a phone", { brands: chromium, mobile: true, platform: "Linux" }, DESKTOP],
		["a tablet", { brands: chromium, mobile: false, platform: "Android" }, DESKTOP],
		["a tablet that asks for the pages of computers", { brands: chromium, mobile: false, platform: "Linux" }, phone],
	] as const) {
		// `undefined` is what Safari and Firefox answer, which do not have the field.
		const source = `Object.defineProperty(navigator, "userAgentData", { value: ${JSON.stringify(said)} })`;
		const added = await browser.call("Page.addScriptToEvaluateOnNewDocument", { source });
		const { identifier } = added as { readonly identifier: string };
		await browser.size(viewport);
		await browser.reload();
		await browser.wait(`${isDrawn()} || document.querySelector("[data-hc-html-draw]") !== null`);
		assert.equal(await browser.evaluate(`document.querySelectorAll("iframe").length`), 0, name);
		await browser.click("[data-hc-html-draw]");
		await browser.wait(isDrawn());
		await browser.call("Page.removeScriptToEvaluateOnNewDocument", { identifier });
	}
});

it("takes a height only from its own frame, only as a number, and only up to a limit", async () => {
	const browser = await chatWith([fenced("<p>One</p>"), fenced("<p>Two</p><p>and more</p>")]);
	await browser.wait(`${isDrawn(0)} && ${isDrawn(1)}`);
	const heights = `[...document.querySelectorAll("[data-hc-html-frame]")].map(({ style }) => style.blockSize)`;
	const real = await browser.evaluate<string[]>(heights);
	/** The heights after the message `data` from `source`, once the page drew again. */
	const after = (source: string, data: string) =>
		browser.evaluate<string[]>(`(async () => {
			const [first] = document.querySelectorAll("[data-hc-html-frame]");
			dispatchEvent(new MessageEvent("message", { source: ${source}, data: ${data} }));
			for (let n = 0; n < 2; n++) await new Promise(requestAnimationFrame);
			return ${heights};
		})()`);
	for (const data of ["0", '"900"']) assert.deepEqual(await after("first.contentWindow", data), real, data);
	assert.deepEqual(await after("window", "900"), real, "a height from the page itself");
	assert.deepEqual(await after("first.contentWindow", "900"), ["900px", real[1]], "only its own frame changes");
	const [cut, second] = await after("first.contentWindow", "1e9");
	assert.ok(Number.parseFloat(cut ?? "") < 1e9, cut);
	assert.equal(second, real[1]);
	const seen = await browser.box("[data-hc-html-frame]");
	assert.ok(seen.height <= DESKTOP.height, `${seen.height} px of the chat`);
});
