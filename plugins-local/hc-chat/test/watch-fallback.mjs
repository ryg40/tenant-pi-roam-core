// Runs Chat directly with a stand-in for `fs.watch` to verify watcher-error (1 s) and silent-event
// (few-second) fallback without modifying the engine's production path.

import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import fs, { appendFileSync } from "node:fs";
import { syncBuiltinESMExports } from "node:module";
import { setTimeout as sleep } from "node:timers/promises";
import { Chat } from "../engine/stream.mjs";

const [mode, sessionId, sessionPath] = process.argv.slice(2);

const lines = [];
const output = {
	opened: false,
	hello(fields) {
		this.opened = true;
		lines.push({ type: "hello", ...fields });
	},
	write(type, fields) {
		lines.push({ type, ...fields });
	},
};

const terminal = {
	address: "t7",
	id: "x",
	state: "live",
	created_ms: 1,
	pid: 10,
	cwd: "/work",
	name: "worker-7",
	title: "Beds",
	labels: { "herdr.space": "s1" },
	turn: 1,
	foreground: { pid: 11, name: "pi", argv: ["pi"], cwd: "/work" },
	status: { app: "pi", state: "idle" },
	records: {
		"desktop-chat": { title: sessionId, msg: sessionPath, app: "pi" },
		"pi-process": { title: sessionId, msg: "11", app: "pi" },
	},
};

const emitRow = (id, text) =>
	appendFileSync(
		sessionPath,
		`${JSON.stringify({
			type: "message",
			id,
			timestamp: new Date().toISOString(),
			message: { role: "assistant", stopReason: "stop", content: [{ type: "text", text }] },
		})}\n`,
	);

const waitForMessage = async (needle, limitMs) => {
	const until = performance.now() + limitMs;
	while (performance.now() < until) {
		if (lines.some((line) => line.type === "message" && line.text === needle)) return;
		await sleep(30);
	}
	throw new Error(`message "${needle}" did not arrive within ${limitMs} ms: ${JSON.stringify(lines)}`);
};

const waitForReady = async () => {
	for (let i = 0; i < 200 && !lines.some((line) => line.type === "session.ready"); i++) await sleep(25);
	assert.ok(
		lines.some((line) => line.type === "session.ready"),
		"expected session.ready",
	);
};

/** The last watcher that the engine asked for. */
let emitter = null;
fs.watch = () => {
	emitter = new EventEmitter();
	emitter.close = () => {};
	if (mode === "throw") throw new Error("ENOSPC");
	return emitter;
};

// The engine imports `watch` by name: this gives it the stand-in.
syncBuiltinESMExports();

const chat = new Chat(output, { remote: false });
const stop = new AbortController();
chat.update(terminal);
const running = chat.run(stop.signal);

try {
	await waitForReady();
	assert.ok(emitter !== null, "the engine watches with the stand-in");
	if (mode === "emit-error") {
		emitter.emit("error", new Error("EMFILE"));
		await sleep(50);
	}
	const text = `fallback-${mode}`;
	emitRow(`m-${mode}`, text);
	const limitMs = mode === "silent" ? 6_000 : 2_500;
	await waitForMessage(text, limitMs);
} finally {
	stop.abort();
	await running;
}
