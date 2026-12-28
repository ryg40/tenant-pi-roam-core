// Runs Chat directly with a Pi that names no session. Another Pi takes its place in another folder while the finder still
// looks for the session of the first one. Only the texts of the second one may come.

import assert from "node:assert/strict";
import { Chat } from "../engine/stream.mjs";

const terminal = (pid, cwd) => ({
	address: "t7",
	id: "x",
	state: "live",
	created_ms: 1,
	pid: 10,
	cwd,
	turn: 1,
	foreground: { pid, name: "pi", argv: ["pi"], cwd },
	status: { app: "pi", state: "working" },
	records: {},
});

const texts = [];
const stop = new AbortController();
const output = {
	opened: false,
	hello() {
		this.opened = true;
	},
	write(type, { user }) {
		if (type === "turn.start") texts.push(user.text);
		if (texts.includes("Next agent")) stop.abort();
	},
};

const chat = new Chat(output, { remote: false });
chat.update(terminal(11, "/first"));
// The first read has started its program when `run` gives its promise.
const running = chat.run(stop.signal);
chat.update(terminal(12, "/next"));
await running;
assert.deepEqual(texts, ["Next agent"]);
