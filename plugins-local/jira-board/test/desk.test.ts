// The desk of a board when Jira fails, or has another sprint, project or site than the page.

import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { BACKGROUND_CONTEXT as context, type EpochMs, withAbortSignal } from "@earendil-works/pi-roam/v1";
import { DemoJira } from "../demo.ts";
import { Desk } from "../desk.ts";
import { Failure } from "../failure.ts";
import { Interactions } from "../interactions.ts";
import type { Board, BoardNow, Fresh } from "../own.ts";
import { projectsAt } from "../project-store.ts";

/** The demo as nobody changed it: both of its projects are ticked. */
const ticked = () => projectsAt([], "");

describe("a failed read", () => {
	it("keeps the old board, with its time and the reason", async () => {
		const jira = new DemoJira();
		const states: BoardNow[] = [];
		const { promise: failed, resolve } = Promise.withResolvers<void>();
		const publish = (now: BoardNow) => {
			states.push(now);
			if (now.kind === "board" && now.trouble !== null) resolve();
		};
		const desk = new Desk(new Interactions(jira), "1", publish, ticked);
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

describe("a moved card", () => {
	it("stays in its new column until Jira has a newer row of it", async () => {
		const jira = new DemoJira();
		const waiting = new Set<() => void>();
		const shown: Board[] = [];
		const publish = (now: BoardNow) => {
			if (now.kind === "board") shown.push(now.board);
			for (const done of waiting) done();
			waiting.clear();
		};
		const desk = new Desk(new Interactions(jira), "1", publish, ticked);
		const told = () => new Promise<void>((done) => waiting.add(done));
		const end = new AbortController();
		const first = told();
		const following = desk.follow(withAbortSignal(end.signal, context));
		await first;
		const old = shown.at(-1);
		const card = old?.tickets.find(({ status }) => status.id === old.columns[0]?.statuses[0]?.id);
		const column = old?.columns[1]?.id;
		assert(old !== undefined && card !== undefined && column !== undefined);
		const columnNow = () => shown.at(-1)?.tickets.find(({ key }) => key === card.key)?.column;

		// The read right after the move finds no change yet.
		const { promise: looked, resolve } = Promise.withResolvers<void>();
		const changes = async (last: Board) => {
			resolve();
			return last;
		};
		Object.assign(jira, { changes });
		const move = { key: card.key, column, seen: card.status.id, way: null, beside: null };
		assert.deepEqual(await desk.move("", move), { kind: "done" });
		await looked;
		const wrote = Date.now();
		do await new Promise(setImmediate);
		while (Date.now() === wrote);

		const readWhole = async (board: Board) => {
			Object.assign(jira, { board: async () => ({ board, partial: false }) });
			const read = told();
			desk.again();
			await read;
		};
		await readWhole(old);
		const afterOldRow = columnNow();
		const newer = { ...card, updated: (Date.now() + 1000) as EpochMs };
		await readWhole({ ...old, tickets: old.tickets.map((one) => (one === card ? newer : one)) });
		end.abort();
		await following;
		assert.deepEqual([afterOldRow, columnNow()], [column, card.column]);
	});
});

describe("a new ticket", () => {
	it("is not made when the page showed another sprint, project or site", async () => {
		const jira = new DemoJira();
		let made = 0;
		Object.assign(jira, { create: async () => ({ outcome: { kind: "done", made: made++ }, key: "" }) });
		const { promise: board, resolve } = Promise.withResolvers<Board>();
		const publish = (now: BoardNow) => {
			if (now.kind === "board") resolve(now.board);
		};
		const desk = new Desk(new Interactions(jira), "1", publish, ticked);
		const end = new AbortController();
		const following = desk.follow(withAbortSignal(end.signal, context));
		const { project, sprint, columns, types } = await board;
		const text = {
			draft: "0a",
			project: { site: project.site, id: project.id },
			summary: "Mine",
			description: "",
			fields: [],
		};
		const fresh = { ...text, column: columns[0]?.id ?? "", type: types[0]?.id ?? "", epic: null };
		const create = (one: Fresh) => desk.create(one, async (given) => given);
		const others = [await create({ ...fresh, sprint: "41" }), await create({ ...fresh, sprint: null })];
		const seen = { ...fresh, sprint: sprint?.id ?? null };
		const ofProject = await create({ ...seen, project: { ...seen.project, id: `${project.id}0` } });
		const ofSite = await create({ ...seen, project: { ...seen.project, site: "https://other.example" } });
		const madeByOthers = made;
		await create(seen);
		end.abort();
		await following;
		assert.deepEqual(others, [{ kind: "changed" }, { kind: "changed" }]);
		assert(ofProject.kind === "refused" && ofProject.trouble.why === "other-project");
		assert(ofSite.kind === "refused" && ofSite.trouble.why === "other-site");
		assert.deepEqual([madeByOthers, made], [0, 1]);
	});
});
