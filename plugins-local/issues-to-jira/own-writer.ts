// What an agent is that writes the words of a draft: the kind of the thing that its session gets, and the object that
// its worker tells that the session has no tools.

import { bool, method, obj, Server, SessionId, viewer } from "@earendil-works/pi-roam/v1";
import { messages } from "./messages.ts";
import { jiraPlugin } from "./plugin.ts";

/** A session with this thing answers in words only: its worker blocks each tool. Only the server makes one. */
export const WriterKind = jiraPlugin.thing("writer", {
	version: 1,
	state: { on: bool() },
	ticks: { use: { label: messages.message("tickUse"), for: "agents", gives: ["on"], atLeast: viewer } },
	input: obj({}),
});

/** For the worker of one session: `armed` says that the block of the tools is in place. */
export const WriterGate = jiraPlugin.remote("writer-gate", {
	version: 1,
	params: { session: SessionId },
	hostAddress: () => Server(),
	admission: obj({}),
	methods: { armed: method() },
});
