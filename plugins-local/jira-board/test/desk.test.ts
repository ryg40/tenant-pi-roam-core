// The desk of a board when Jira fails, or has another sprint than the page.

import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { BACKGROUND_CONTEXT as context, withAbortSignal } from "@earendil-works/pi-roam/v1";
import { DemoJira } from "../demo.ts";
import { Desk } from "../desk.ts";
import { Failure } from "../failure.ts";
import type { Board, BoardNow } from "../own.ts";

describe("a failed read", () => {
	it("keeps the old board, with its time and the reason", async () => {
		const jira = new DemoJira();
		const states: BoardNow[] = [];
		const { promise: failed, resolve } = Promise.withResolvers<void>();
		const desk = new Desk(jira, "1", (now) => {
			states.push(now);
			if (now.kind === "board" && now.trouble !== null) resolve();
		});
		const end = new AbortController();
		const following = desk.follow(withAbortSignal(end.signal, context));
		while (states.length === 0) await new Promise(setImmediate);
		const lose = async () => {
			throw new Failure("server", "Jira 503");
		};
		Object.assign(jira, { board: lose, changes: lose });
		desk.again();
		await failed;
		end.abort();
		await following;
		const [first] = states;
		const last = states.at(-1);
		assert(first?.kind === "board" && last?.kind === "board");
		assert.deepEqual(last.board, first.board);
		assert.equal(last.at, first.at);
		assert.deepEqual(last.trouble, { why: "server", detail: "Jira 503" });
	});
});

describe("a new ticket", () => {
	it("is not made when the page showed another sprint", async () => {
		const jira = new DemoJira();
		let made = 0;
		Object.assign(jira, { create: async () => ({ outcome: { kind: "done", made: made++ }, key: "" }) });
		const { promise: board, resolve } = Promise.withResolvers<Board>();
		const desk = new Desk(jira, "1", (now) => {
			if (now.kind === "board") resolve(now.board);
		});
		const end = new AbortController();
		const following = desk.follow(withAbortSignal(end.signal, context));
		const { sprint, columns, types } = await board;
		const fresh = { column: columns[0]?.id ?? "", type: types[0]?.id ?? "", summary: "Mine", epic: null };
		const others = [await desk.create({ ...fresh, sprint: "41" }), await desk.create({ ...fresh, sprint: null })];
		const madeByOthers = made;
		await desk.create({ ...fresh, sprint: sprint?.id ?? null });
		end.abort();
		await following;
		assert.deepEqual(others, [{ kind: "changed" }, { kind: "changed" }]);
		assert.deepEqual([madeByOthers, made], [0, 1]);
	});
});
