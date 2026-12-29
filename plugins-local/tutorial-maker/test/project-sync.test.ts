// The order of events between a person who types, the server and an agent who writes the same file. It uses the real sync
// with a disk in memory: no text of the person and none of the disk goes away before the person chose. The last part puts
// the desk of the editor before it, with an editor that only holds a project.

import assert from "node:assert/strict";
import { afterEach, beforeEach, describe, it, mock } from "node:test";
import { EditorDesk, type EditorWindow } from "../editor-desk.ts";
import type { Saved } from "../own.ts";
import { type Draft, ProjectSync, SAVE_AFTER_MS, type SyncState, type Version } from "../project-sync.ts";

let turn: number;
let disk: Version;
let draft: Draft | undefined;
let state: SyncState;
/** What the editor shows. */
let shown: string;
/** What the next saves answer in place of the disk. */
let answers: ("lost" | "lost-but-written" | "no-folder")[];

/** Another program writes `text`. */
const write = (text: string): Version => {
	turn += 1;
	disk = { turn, stamp: `stamp of ${text}`, text };
	return disk;
};

const save = async (expected: string | null, text: string): Promise<Saved | undefined> => {
	const answer = answers.shift();
	if (answer === "lost") return undefined;
	if (answer === "no-folder") return { kind: "refused", why: "no-folder", detail: "" };
	if (expected !== disk.stamp) return { kind: "conflict" };
	const { stamp } = write(text);
	return answer === undefined ? { kind: "saved", turn, stamp: stamp! } : undefined;
};

const open = (kept?: Draft) => {
	shown = kept?.text ?? disk.text!;
	return new ProjectSync(
		{
			save,
			show: (text) => {
				shown = text;
			},
			keep: (next) => {
				draft = next;
			},
			state: (next) => {
				state = next;
			},
		},
		disk,
		kept,
	);
};

/** Lets the wait before a save pass, and its answer come. */
const pass = async (milliseconds = SAVE_AFTER_MS) => {
	mock.timers.tick(milliseconds);
	for (let step = 0; step < 10; step += 1) await Promise.resolve();
};

beforeEach(() => {
	mock.timers.enable({ apis: ["setTimeout"] });
	turn = 0;
	answers = [];
	draft = undefined;
	write("start");
});
afterEach(() => mock.timers.reset());

describe("a change of the person", () => {
	it("is kept at once, and saved after a short wait", async () => {
		const sync = open();
		sync.edited("mine");
		assert.deepEqual(draft, { base: "stamp of start", text: "mine" });
		assert.equal(disk.text, "start");
		await pass();
		assert.equal(disk.text, "mine");
		assert.equal(draft, undefined);
		assert.equal(state.kind, "saved");
	});

	it("comes back after a reload, and is saved", async () => {
		const first = open();
		first.edited("mine");
		first.end();
		const again = open(draft);
		assert.equal(again.dirty, true);
		await pass();
		assert.equal(disk.text, "mine");
	});

	it("undone while its save runs is still to save, and is kept until then", async () => {
		const sync = open();
		sync.edited("mine");
		mock.timers.tick(SAVE_AFTER_MS);
		sync.edited("start");
		assert.notEqual(state.kind, "saved");
		assert.equal(draft?.text, "start");
		// The answer of the save, and then the save of the undone text.
		await pass(0);
		await pass();
		assert.equal(disk.text, "start");
		assert.equal(state.kind, "saved");
	});

	it("undone after a save without an answer goes over that save, and asks nothing", async () => {
		const sync = open();
		answers = ["lost-but-written"];
		sync.edited("mine");
		await pass();
		sync.edited("start");
		await pass();
		assert.equal(draft?.text, "start");
		sync.disk(disk);
		await pass();
		assert.equal(disk.text, "start");
		assert.equal(state.kind, "saved");
	});

	it("is saved when the connection is back, also when the lost save was written", async () => {
		for (const lost of ["lost", "lost-but-written"] as const) {
			const sync = open();
			answers = [lost];
			sync.edited(`${lost} 1`);
			await pass();
			assert.equal(state.kind, "failed");
			assert.equal(draft?.text, `${lost} 1`);
			sync.edited(`${lost} 2`);
			sync.disk(disk);
			await sync.flush();
			assert.equal(disk.text, `${lost} 2`);
			assert.equal(state.kind, "saved");
		}
	});
});

describe("a folder that goes away and comes back", () => {
	it("gets the change of the person by itself", async () => {
		const sync = open();
		answers = ["no-folder"];
		sync.edited("mine");
		await pass();
		assert.equal(state.kind, "failed");
		turn += 1;
		sync.disk({ turn, stamp: null, fault: "gone" });
		disk = { ...disk, turn: turn + 1 };
		turn += 1;
		sync.disk(disk);
		await pass();
		assert.equal(disk.text, "mine");
		assert.equal(state.kind, "saved");
	});
});

describe("a change on the disk", () => {
	it("shows when the person has no change", () => {
		const sync = open();
		sync.disk(write("agent"));
		assert.equal(shown, "agent");
		assert.equal(state.kind, "saved");
	});

	it("takes nothing from a person who has a change, and is not written over, until the person chose", async () => {
		for (const choice of ["mine", "disk"] as const) {
			const sync = open();
			sync.edited(`mine ${choice}`);
			sync.disk(write(`agent ${choice}`));
			await pass();
			await sync.flush();
			assert.equal(state.kind, "conflict");
			assert.equal(disk.text, `agent ${choice}`);
			assert.equal(draft?.text, `mine ${choice}`);
			if (choice === "mine") await sync.keepMine();
			else sync.takeDisk();
			assert.equal(state.kind, "saved");
			assert.equal(disk.text, choice === "mine" ? "mine mine" : "agent disk");
			if (choice === "disk") assert.equal(shown, "agent disk");
		}
	});

	it("asks also when the server refused the save before the page heard of it, and after a reload", async () => {
		const sync = open();
		sync.edited("mine");
		const agents = write("agent");
		await pass();
		assert.equal(disk.text, "agent");
		sync.disk(agents);
		assert.equal(state.kind, "conflict");
		for (const _reload of [1, 2]) {
			open(draft);
			assert.equal(state.kind, "conflict");
			await pass();
			assert.equal(disk.text, "agent");
		}
	});

	it("is not a version before the last save that comes late", async () => {
		const sync = open();
		const late = disk;
		sync.edited("one");
		await pass();
		const one = disk;
		sync.edited("two");
		await pass();
		sync.disk(late);
		sync.disk(one);
		assert.equal(shown, "start");
		assert.equal(state.kind, "saved");
		sync.edited("three");
		await pass();
		assert.equal(disk.text, "three");
	});

	it("that is no project leaves the last good one, and asks before a change goes over it", async () => {
		const sync = open();
		const { turn: at, stamp } = write("{");
		sync.disk({ turn: at, stamp, fault: "cut" });
		assert.equal(state.kind, "broken");
		assert.equal(shown, "start");
		sync.edited("mine");
		await pass();
		assert.equal(disk.text, "{");
		assert.equal(state.kind, "conflict");
		await sync.keepMine();
		assert.equal(disk.text, "mine");
	});

	it("that cannot be read gets nothing written over it, and the change waits until it can", async () => {
		const sync = open();
		const before = disk;
		sync.edited("mine");
		turn += 1;
		disk = { turn, stamp: null, fault: "too large", unreadable: true };
		sync.disk(disk);
		await sync.keepMine();
		await pass();
		assert.equal(state.kind, "conflict");
		assert.equal(draft?.text, "mine");
		turn += 1;
		disk = { ...before, turn };
		sync.disk(disk);
		await pass();
		assert.equal(disk.text, "mine");
	});
});

describe("the editor", () => {
	const project = { host: { image: "" }, shots: [], title: "", use: 1 };
	const text = () => JSON.stringify(project);

	/** The desk of `project`, with the focus on `field`. */
	const openDesk = (field: EventTarget | null) => {
		const editor = { project, player: { seconds: 0, onTime: () => {} }, text };
		// The desk uses only these parts of the window of its frame.
		const frame = Object.assign(new EventTarget(), {
			document: { activeElement: field, getElementById: () => null },
			TutorialEditor: { mount: () => editor },
		}) as unknown as EditorWindow;
		write(text());
		const desk = new EditorDesk(frame, text(), {}, { facts: () => {}, added: () => {}, headshot: () => {} });
		desk.connect(open());
		return desk;
	};

	it("gives each change on, also with a picture as text in the project", () => {
		project.host.image = "data:image/png;base64,AAAA";
		const desk = openDesk(null);
		project.title = "mine";
		desk.finish();
		desk.end();
		assert.equal(draft?.text, text());
	});

	it("chooses no take when the page hides with the focus on one that is not chosen", () => {
		// As a browser has it: the value of a radio button is "on", and its default value is empty.
		const radio = Object.assign(new EventTarget(), { type: "radio", value: "on", defaultValue: "" });
		radio.addEventListener("change", () => {
			project.use = 2;
		});
		const desk = openDesk(radio);
		desk.finish();
		desk.end();
		assert.equal(project.use, 1);
		assert.equal(draft, undefined);
	});
});
