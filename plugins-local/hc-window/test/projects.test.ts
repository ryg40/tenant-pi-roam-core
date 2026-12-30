// Drive the Mirror with hc events: finishing a terminal and removing its record are different steps.
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { Mirror } from "../mirror.ts";
import { projectsOf } from "../projects.ts";
import { activeCoordinator, teamOf } from "../team.ts";
import { type Json, snapshotOf } from "../wire.ts";

const agent = (address: string, created: number, space = "garden", role = "coordinator") => ({
	address,
	name: address,
	state: "live",
	created_ms: created,
	labels: { "herdr.space": space, "herdr.tab": space, "skill.role": role, where: `${space} / 1` },
	status: { state: "idle", app: "pi" },
});

const a = agent("t1", 10);
const b = agent("t2", 20);
const c = { ...agent("t3", 30), parent: a.address };
const retired = { labels: { ...a.labels, "skill.role": "retired-coordinator" } };

function events(...terminals: object[]) {
	const mirror = new Mirror();
	mirror.snapshot(snapshotOf({ terminals }));
	let seq = 0;
	return (type: string, address: string, data: Json = {}) => {
		mirror.notice({ kind: "event", type, address, data, seq: ++seq }, 0);
		return projectsOf(mirror.live()).map(({ space, inCharge, before }) => [space.id, inCharge.address, before]);
	};
}

describe("a project at handoff", () => {
	const initial = [["garden", "t1", undefined]];
	const next = [["garden", "t3", undefined]];

	it("keeps the successor when hc removes the old coordinator, even if the old one started another beside it", () => {
		for (const side of [[], [b], [{ ...b, parent: a.address }]]) {
			const event = events(a, ...side);
			assert.deepEqual(event("created", "t3", c), initial);
			assert.deepEqual(event("labels", "t1", retired), next);
			assert.deepEqual(event("finished", "t1"), next);
			assert.deepEqual(event("removed", "t1"), next);
		}
	});

	it("offers only the predecessor the kit names, even when its label arrives after removal", () => {
		const event = events(a, c);
		assert.deepEqual(event("removed", "t1"), next);
		const labels = (value: string) => event("labels", "t3", { labels: { ...c.labels, "skill.before": value } });
		assert.deepEqual(labels(JSON.stringify([a, b])), [
			["garden", "t3", { address: "t1", terminal: "10", name: "t1" }],
		]);
		assert.deepEqual(labels("{"), next);
	});

	it("finds the previous coordinator's draft on the same remote computer", () => {
		const mirror = new Mirror();
		mirror.machines([{ name: "far", id: "m1", host: "garden", state: "connected", temporary: false }]);
		const labels = { ...c.labels, "skill.before": JSON.stringify([a]) };
		mirror.snapshot(snapshotOf({ terminals: [{ ...c, address: "far/t3", labels }] }));
		assert.equal(projectsOf(mirror.live())[0]?.before?.address, "far/t1");
	});

	it("does not treat a coordinator with a live parent in Commandr as a successor", () => {
		const commandr = agent("t4", 1, "Commandr");
		const event = events(a, commandr);
		assert.deepEqual(event("created", "t3", { ...c, parent: "t4" }), [["Commandr", "t4", undefined], ...initial]);
	});

	it("has no target until the original coordinator returns on rollback", () => {
		const event = events(a, c);
		assert.deepEqual(event("labels", "t1", retired), next);
		assert.deepEqual(event("finished", "t3"), []);
		assert.deepEqual(event("labels", "t1", a), initial);
	});

	it("leaves out an ended coordinator without a session to resume", () => {
		const event = events(a);
		assert.deepEqual(event("status", "t1"), []);
		assert.deepEqual(event("finished", "t1"), []);
	});

	it("keeps the session on the shell after a refused resume retires it", () => {
		const mirror = new Mirror();
		const resume = { program: "pi", session: "/garden/session.jsonl" };
		mirror.snapshot(
			snapshotOf({ terminals: [{ ...a, records: { "desktop-chat": { app: "pi", msg: resume.session } } }] }),
		);
		mirror.notice({ kind: "event", type: "status", seq: 1, address: a.address, data: {} }, 0);
		mirror.notice({ kind: "event", type: "labels", seq: 2, address: a.address, data: retired }, 0);
		const [row] = projectsOf(mirror.live());
		assert.equal(row?.mark, "endedState");
		assert.deepEqual(row?.inCharge.resume, resume);
	});

	it("folds the other agents, not shells or loose terminals, and leaves the window on the newest coordinator", () => {
		const mirror = new Mirror();
		const terminals = [
			a,
			b,
			c,
			{ ...agent("t4", 1), status: undefined },
			{ ...agent("t5", 50, "garden", ""), parent: a.address },
			agent("t6", 60, ""),
			agent("t7", 70, "orchard", "reviewer"),
		];
		mirror.snapshot(snapshotOf({ terminals }));
		const live = mirror.live();
		assert.deepEqual(
			projectsOf(live).map(({ inCharge, agents }) => [inCharge.address, agents.map((one) => one.address)]),
			[["t1", ["t2", "t3", "t5"]]],
		);
		assert.equal(activeCoordinator(teamOf(live.spaces[0]!, live.terminals)), "t3");
	});
});

describe("a space without roles", () => {
	const plain = (address: string, created: number) => agent(address, created, undefined, "");
	const first = plain("t1", 10);
	const second = plain("t2", 20);

	it("is led by its first agent, not by a shell or an agent that another one started, and by the next at its end", () => {
		const shell = { ...plain("t3", 1), status: undefined };
		const child = { ...plain("t4", 2), parent: "t1" };
		const event = events(second, child, shell, first);
		assert.deepEqual(event("title", "t2"), [["garden", "t1", undefined]]);
		assert.deepEqual(event("finished", "t1"), [["garden", "t2", undefined]]);
		// The agent ends and its shell stays.
		assert.deepEqual(event("status", "t2"), []);
	});

	it("goes by the role as soon as one terminal has it, whoever came first", () => {
		const event = events(first, second);
		const role = (value: string) =>
			event("labels", "t2", { labels: { ...second.labels, "skill.role": value } }).map(([, address]) => address);
		assert.deepEqual(role("coordinator"), ["t2"]);
		assert.deepEqual(role("worker"), []);
		assert.deepEqual(role("retired-coordinator"), []);
		assert.deepEqual(role("helper"), []);
		// The last role is gone: the first agent leads again.
		assert.deepEqual(role(""), ["t1"]);
	});
});

describe("the project mark", () => {
	it("distinguishes a folded worker's request from an error without reordering the projects", () => {
		const mirror = new Mirror();
		const worker = { ...agent("t2", 20, "garden", "worker"), parent: a.address };
		const marks = (lead: string, work: string, seen = "0") => {
			const terminals = [
				{ ...a, status: { state: lead }, turn: 1, labels: { ...a.labels, "herdr.seen": seen } },
				{ ...worker, status: { state: work } },
				agent("t3", 30, "pond"),
				agent("t4", 40, "Commandr"),
			];
			mirror.snapshot(snapshotOf({ terminals }));
			return projectsOf(mirror.live()).map(({ space, mark }) => [space.id, mark]);
		};
		const order = (mark: string | null) => [
			["Commandr", null],
			["garden", mark],
			["pond", null],
		];
		assert.deepEqual(marks("working", "blocked"), order("needs-you"));
		// Same group and time in the window; only the failure flag changes.
		assert.deepEqual(marks("working", "error"), order("failed"));
		assert.deepEqual(marks("error", "blocked"), order("needs-you"));
		assert.deepEqual(marks("error", "working"), order("failed"));
		assert.deepEqual(marks("working", "working"), order("working"));
		assert.deepEqual(marks("idle", "working"), order("done"));
		assert.deepEqual(marks("idle", "working", "1"), order("waits"));
		assert.deepEqual(marks("idle", "idle", "1"), order(null));
	});
});
