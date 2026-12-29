// A press of a finger on the end of a text reaches the text, and not the button below it: "Drop it" would take a saved text
// away without a question, and Send would send one that is not finished. Only a real page with a touch screen has the
// areas of its buttons.
import assert from "node:assert/strict";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { it } from "node:test";
import { BACKGROUND_CONTEXT as context } from "@earendil-works/pi-roam/v1";
import { openPage, owner } from "@earendil-works/pi-roam/v1/testing";
import { engineIn, pluginCopy } from "./chat-server.ts";

/** An agent that rests. The inbox asks for `terminals`: by then this one ended. */
const ENGINE = `const say = (value) => process.stdout.write(JSON.stringify(value) + "\\n");
	const [mode] = process.argv.slice(2);
	const agent = { address: "t1", agent: "claude" };
	if (mode === "list") say({ v: 1, terminals: [] });
	if (mode === "terminals") say({ v: 1, terminals: [{ address: "t1", created_ms: 1, ended: true }] });
	if (mode === "stream") {
		say({ type: "hello", v: 1, ...agent, created_ms: 1, can_send: true, read_only_reason: null });
		say({ type: "session.snapshot", session: "s1", state: "idle", confirmed: true, kind: null, turns_total: 0, turns_sent: 0 });
		say({ type: "session.ready", session: "s1" });
		process.stdin.resume().on("end", () => process.exit(0));
	}`;

it("leaves a text alone when a finger meets its lower edge, above Send and above Drop it", async (test) => {
	const home = await mkdtemp(join(tmpdir(), "hc-chat-"));
	test.after(() => rm(home, { recursive: true, force: true }));
	const plugin = await pluginCopy(home);
	await writeFile(join(engineIn(home), "main.mjs"), ENGINE);
	const viewport = { width: 390, height: 844, phone: true } as const;
	const opened = await openPage({ plugins: [plugin], as: owner, viewport }, context);
	test.after(() => opened.close(context));
	const { browser } = opened;
	/** Whether a finger on the last pixel of `text`, above the middle of `button`, met a button. */
	const meetsButton = async (text: string, button: string) => {
		const above = await browser.box(text);
		const { x, width } = await browser.box(button);
		await browser.evaluate(
			`window.pressed = undefined; addEventListener("click", ({ target }) => { window.pressed = target; }, { capture: true, once: true })`,
		);
		const touchPoints = [{ x: x + width / 2, y: above.y + above.height - 1 }];
		await browser.call("Input.dispatchTouchEvent", { type: "touchStart", touchPoints });
		await browser.call("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
		await browser.wait("window.pressed !== undefined");
		return await browser.evaluate<boolean>(`window.pressed.closest("button") !== null`);
	};

	await opened.open("/-/t1?app=tenant.hc-chat.chat");
	await browser.type("[data-hc-message]", "Order a new filter");
	await browser.wait(`!document.querySelector("[data-hc-send]").disabled`);
	assert.equal(await meetsButton("[data-hc-message]", "[data-hc-send]"), false, "Send");

	await opened.open("/-/~list?app=tenant.hc-chat.chat");
	const saved = "[data-hc-ended-text] textarea";
	await browser.wait(`document.querySelector(${JSON.stringify(saved)}) !== null`);
	assert.equal(await meetsButton(saved, "[data-hc-ended-drop]"), false, "Drop it");
	const left = await browser.evaluate(`document.querySelector(${JSON.stringify(saved)})?.value`);
	assert.equal(left, "Order a new filter");
});
