// Page tests for `tenant.notes`: offline editing recovery, chained saves when newer text is typed during a running save
// and the person leaves the page, and lost save-answer reconciliation without a false conflict.

import assert from "node:assert/strict";
import { afterEach, describe, it } from "node:test";
import {
	allow,
	type ConnectionState,
	constant,
	BACKGROUND_CONTEXT as context,
	contribute,
	defineFacet,
	type FacetHost,
	type PiRoamPrincipal,
} from "@earendil-works/pi-roam/v1";
import { ids } from "@earendil-works/pi-roam/v1/testing";
import { type PageStandIns, pageStandIns, type StandIn, standInValue } from "@earendil-works/pi-roam/v1/testing/page";
import { PageConnection } from "@earendil-works/pi-roam/v1/web";
import { waitFor, within } from "@testing-library/dom";
import { useState } from "react";
import { useNotes } from "../hold.ts";
import { NoteEditor } from "../note-editor.tsx";
import { NotesLink } from "../notes-link.tsx";
import { type NoteSnapshot, Notes, ProjectNote, type SaveResult } from "../own.ts";

let page: PageStandIns;
afterEach(() => page?.close(context));

const PROJECT = "/srv/shop";
const OTHER_PROJECT = "/srv/tools";
const statusLine = () => within(page.screen.getByRole("banner")).getByRole("status");

async function openEditor(
	save: (args: { readonly expected: string | null; readonly text: string }, project: string) => Promise<SaveResult>,
	initial: NoteSnapshot = { kind: "ok", exists: true, text: "Initial", stamp: "stamp-1" },
) {
	const snapshot = standInValue<NoteSnapshot>(initial);
	const otherSnapshot = standInValue<NoteSnapshot>({ kind: "ok", exists: true, text: "Other", stamp: "other-1" });
	let setConnection: (next: ConnectionState) => void = () => {};
	let setShown: (open: boolean) => void = () => {};
	let setProject: (next: string) => void = () => {};

	// Plugin name `"a.connection"` sorts before `"pi.page"`, winning `PageConnection`'s first-wins compose.
	const connectionFacet = defineFacet((host: FacetHost<PiRoamPrincipal>) => {
		contribute(host, "a.connection.feed", (self) => {
			const state = self.writable<ConnectionState>("connected");
			setConnection = (next) => state.set(next);
			self.contribute(PageConnection, state);
		});
	});

	const notesStandIn: StandIn = {
		serve: (host) => {
			host.serve(
				Notes,
				() => ({
					resolve: async ({ folder }) => ({ kind: "project", project: folder }),
					spaces: async () => ({ projects: [], hcAvailable: false }),
				}),
				{ admit: () => constant(allow({})) },
			);
			host.serve(
				ProjectNote,
				({ project }, _principal, _admitted, self) => ({
					snapshot: (project === PROJECT ? snapshot : otherSnapshot).watch(self),
					save: (args) => save(args, project),
				}),
				{ admit: () => constant(allow({})) },
			);
		},
	};

	function Harness() {
		const [open, setOpen] = useState(true);
		const [project, changeProject] = useState(PROJECT);
		setShown = setOpen;
		setProject = changeProject;
		const hold = useNotes();
		return (
			<>
				<NotesLink />
				{open && hold.kind === "ready" ? (
					<NoteEditor notesHeld={hold.held} onChangeProject={changeProject} project={project} />
				) : null}
			</>
		);
	}

	const anna = ids.person("anna");
	const annaRow = {
		person: anna,
		name: "Anna",
		owner: true,
		machineOwner: false,
		firstRole: null,
		roleCount: 0,
	};

	page = await pageStandIns(
		{
			as: { person: anna, name: "Anna", owner: true },
			people: [annaRow],
			serve: [notesStandIn],
			facets: [{ name: "a.connection", facet: connectionFacet }],
		},
		context,
	);
	page.render(<Harness />);

	const editor = await page.screen.findByRole<HTMLTextAreaElement>("textbox");
	await waitFor(() => assert.equal(editor.value, initial.kind === "ok" ? initial.text : ""));
	const status = statusLine();
	return {
		editor,
		status,
		snapshot,
		setConnection: (next: ConnectionState) => setConnection(next),
		setOwner: (owner: boolean) => page.behavior.setPiPeople([{ ...annaRow, owner }]),
		setShown: (v: boolean) => setShown(v),
		setProject: (next: string) => setProject(next),
	};
}

describe("offline editing", () => {
	it("keeps text typed without a connection and saves it after the connection returns", async () => {
		const saved: { readonly expected: string | null; readonly text: string }[] = [];
		let snapRef: ReturnType<typeof standInValue<NoteSnapshot>> | undefined;

		const ui = await openEditor(async ({ expected, text }) => {
			saved.push({ expected, text });
			const stamp = `stamp-${saved.length + 1}`;
			snapRef?.set({ kind: "ok", exists: true, text, stamp });
			return { kind: "saved", stamp };
		});
		snapRef = ui.snapshot;
		const cleanStatus = ui.status.textContent;

		ui.setConnection("waiting");
		await waitFor(() => assert.notEqual(ui.status.textContent, cleanStatus));

		await page.user.type(ui.editor, " while offline");
		assert.equal(ui.editor.value, "Initial while offline");
		assert.deepEqual(saved, []);

		ui.setConnection("connected");
		await waitFor(() => assert.deepEqual(saved, [{ expected: "stamp-1", text: "Initial while offline" }]));
		await waitFor(() => assert.equal(ui.status.textContent, cleanStatus));
		assert.equal(ui.editor.value, "Initial while offline");
		assert.deepEqual(page.errors, []);
	});

	it("saves text typed without a connection after switching to another project when the connection returns", async () => {
		const saved: { readonly project: string; readonly expected: string | null; readonly text: string }[] = [];
		let snapRef: ReturnType<typeof standInValue<NoteSnapshot>> | undefined;

		const ui = await openEditor(async ({ expected, text }, project) => {
			saved.push({ project, expected, text });
			const stamp = `stamp-${saved.length + 1}`;
			if (project === PROJECT) snapRef?.set({ kind: "ok", exists: true, text, stamp });
			return { kind: "saved", stamp };
		});
		snapRef = ui.snapshot;
		const cleanStatus = ui.status.textContent;

		ui.setConnection("waiting");
		await waitFor(() => assert.notEqual(ui.status.textContent, cleanStatus));
		await page.user.type(ui.editor, " while offline");

		// Switch to another project while still offline, closing Project A's editor.
		ui.setProject(OTHER_PROJECT);
		await waitFor(() => assert.equal(page.screen.queryByRole<HTMLTextAreaElement>("textbox")?.value, "Other"));
		assert.deepEqual(saved, []);

		// Connection returns while Project A's editor stays closed: its waiting text still saves to disk.
		ui.setConnection("connected");
		await waitFor(
			() => assert.deepEqual(saved, [{ project: PROJECT, expected: "stamp-1", text: "Initial while offline" }]),
			{ timeout: 2_500 },
		);
		assert.deepEqual(page.errors, []);
	});

	it("still asks before closing with unsaved text after the owner right went and came back", async () => {
		const ui = await openEditor(async () => ({ kind: "saved", stamp: "stamp-2" }));

		// Lose the owner right for a commit, then get it back.
		ui.setOwner(false);
		await waitFor(() => assert.ok(page.screen.queryByRole("textbox") === null));
		ui.setOwner(true);
		const editor = await page.screen.findByRole<HTMLTextAreaElement>("textbox");
		await waitFor(() => assert.equal(editor.value, "Initial"));
		const cleanStatus = statusLine().textContent;

		ui.setConnection("waiting");
		await waitFor(() => assert.notEqual(statusLine().textContent, cleanStatus));
		await page.user.type(editor, " while offline");

		const event = new window.Event("beforeunload", { cancelable: true });
		window.dispatchEvent(event);
		assert.equal(event.defaultPrevented, true);
		assert.deepEqual(page.errors, []);
	});
});

describe("reading", () => {
	const showAs = async (choice: string) => {
		await page.user.click(page.screen.getByRole("button", { name: /^Show as/ }));
		await page.user.click(await page.screen.findByRole("menuitemradio", { name: choice }));
	};

	it("shows text that is not saved yet, and back in the source the text is there and saves", async () => {
		const saved: { readonly expected: string | null; readonly text: string }[] = [];
		const ui = await openEditor(async ({ expected, text }) => {
			saved.push({ expected, text });
			return { kind: "saved", stamp: `stamp-${saved.length + 1}` };
		});
		const cleanStatus = ui.status.textContent;

		ui.setConnection("waiting");
		await waitFor(() => assert.notEqual(ui.status.textContent, cleanStatus));
		await page.user.type(ui.editor, " **not saved**");
		await showAs("Rendered");
		// The exact words without the signs of Markdown: the source does not match.
		await page.screen.findByText("not saved");
		assert.ok(page.screen.queryByRole("textbox") === null);
		assert.notEqual(ui.status.textContent, cleanStatus);
		assert.deepEqual(saved, []);

		await showAs("Source");
		const editor = await page.screen.findByRole<HTMLTextAreaElement>("textbox");
		assert.equal(editor.value, "Initial **not saved**");
		ui.setConnection("connected");
		await waitFor(() => assert.deepEqual(saved, [{ expected: "stamp-1", text: "Initial **not saved**" }]), {
			timeout: 2_500,
		});
		await waitFor(() => assert.equal(ui.status.textContent, cleanStatus));
		assert.deepEqual(page.errors, []);
	});
});

describe("conflict recovery", () => {
	it("clears a conflict when the file returns to the base text and resumes autosave", async () => {
		const saved: { readonly expected: string | null; readonly text: string }[] = [];
		let snapRef: ReturnType<typeof standInValue<NoteSnapshot>> | undefined;

		const ui = await openEditor(async ({ expected, text }) => {
			saved.push({ expected, text });
			const stamp = `stamp-saved-${saved.length}`;
			snapRef?.set({ kind: "ok", exists: true, text, stamp });
			return { kind: "saved", stamp };
		});
		snapRef = ui.snapshot;
		const cleanStatus = ui.status.textContent;

		await page.user.type(ui.editor, " local");
		ui.snapshot.set({ kind: "ok", exists: true, text: "Outside change", stamp: "stamp-2" });
		await page.screen.findByRole("alert");

		// Outside change is reverted back to the base text: conflict clears and autosave resumes.
		ui.snapshot.set({ kind: "ok", exists: true, text: "Initial", stamp: "stamp-1" });
		await waitFor(() => assert.ok(page.screen.queryByRole("alert") === null), { timeout: 2_500 });
		await waitFor(() => assert.deepEqual(saved, [{ expected: "stamp-1", text: "Initial local" }]), {
			timeout: 2_500,
		});
		await waitFor(() => assert.equal(statusLine().textContent, cleanStatus));
		assert.deepEqual(page.errors, []);
	});

	for (const lost of [false, true])
		it(`keeps the conflict when somebody else writes the text of a save ${lost ? "with a lost answer" : "that was turned down"}`, async () => {
			let disk = { text: "Outside", stamp: "stamp-2" };
			let calls = 0;
			let dropConn: (next: ConnectionState) => void = () => {};

			const ui = await openEditor(async ({ expected, text }) => {
				calls += 1;
				if (lost && calls === 1) {
					dropConn("waiting");
					throw new Error("connection lost");
				}
				if (expected !== disk.stamp) return { kind: "conflict", current: { exists: true, ...disk } };
				disk = { text, stamp: "stamp-page" };
				return { kind: "saved", stamp: disk.stamp };
			});
			dropConn = ui.setConnection;

			await page.user.type(ui.editor, " one");
			window.dispatchEvent(new window.Event("pagehide"));
			await waitFor(() => assert.equal(calls, 1));
			ui.snapshot.set({ kind: "ok", exists: true, ...disk });
			ui.setConnection("connected");
			await page.screen.findByRole("alert");
			await page.user.type(ui.editor, " two");
			const before = calls;

			// Somebody else writes the very text that this page once sent. Nobody chose "Keep mine".
			disk = { text: "Initial one", stamp: "stamp-3" };
			ui.snapshot.set({ kind: "ok", exists: true, ...disk });
			await new Promise((r) => setTimeout(r, 50));
			assert.equal(calls, before);
			assert.equal(disk.text, "Initial one");
			assert.equal(ui.editor.value, "Initial one two");
			assert.ok(page.screen.queryByRole("alert") !== null);
			assert.deepEqual(page.errors, []);
		});

	it("disables both conflict buttons while a refused Keep mine is retrying so outside text is not lost", async () => {
		let disk = { text: "Outside", stamp: "stamp-2" };
		let refuse = true;
		let onSaveStart: (() => void) | undefined;
		let gate: Promise<void> | undefined;
		let snapRef: ReturnType<typeof standInValue<NoteSnapshot>> | undefined;

		const ui = await openEditor(async ({ expected, text }) => {
			onSaveStart?.();
			if (gate !== undefined) await gate;
			if (refuse) return { kind: "refused", reason: "read-only", detail: "" };
			if (expected !== disk.stamp) return { kind: "conflict", current: { exists: true, ...disk } };
			disk = { text, stamp: "stamp-3" };
			snapRef?.set({ kind: "ok", exists: true, ...disk });
			return { kind: "saved", stamp: disk.stamp };
		});
		snapRef = ui.snapshot;

		await page.user.type(ui.editor, " mine");
		ui.snapshot.set({ kind: "ok", exists: true, ...disk });
		const alert = await page.screen.findByRole("alert");
		const [loadButton, keepButton] = within(alert).getAllByRole<HTMLButtonElement>("button");
		assert.ok(loadButton !== undefined && keepButton !== undefined);

		const conflictStatus = statusLine().textContent;
		await page.user.click(keepButton);
		await waitFor(() => {
			assert.notEqual(statusLine().textContent, conflictStatus);
			assert.equal(keepButton.disabled, false);
		});

		refuse = false;
		const started = Promise.withResolvers<void>();
		const release = Promise.withResolvers<void>();
		onSaveStart = () => started.resolve();
		gate = release.promise;
		try {
			window.dispatchEvent(new window.Event("focus"));
			await started.promise;
			await waitFor(
				() => {
					assert.equal(loadButton.disabled, true);
					assert.equal(keepButton.disabled, true);
				},
				{ timeout: 2_500 },
			);
		} finally {
			onSaveStart = undefined;
			gate = undefined;
			release.resolve();
		}

		await waitFor(() => assert.ok(page.screen.queryByRole("alert") === null));
		assert.equal(ui.editor.value, "Initial mine");
		assert.equal(disk.text, "Initial mine");
		assert.deepEqual(page.errors, []);
	});

	it("keeps a conflict whose draft equals the old base when the file is briefly unreadable", async () => {
		let disk = { text: "Outside", stamp: "stamp-2" };
		let saved = false;
		let snapRef: ReturnType<typeof standInValue<NoteSnapshot>> | undefined;

		const ui = await openEditor(async ({ expected, text }) => {
			if (expected !== disk.stamp) return { kind: "conflict", current: { exists: true, ...disk } };
			saved = true;
			disk = { text, stamp: "stamp-3" };
			snapRef?.set({ kind: "ok", exists: true, ...disk });
			return { kind: "saved", stamp: disk.stamp };
		});
		snapRef = ui.snapshot;

		await page.user.type(ui.editor, "x");
		ui.snapshot.set({ kind: "ok", exists: true, ...disk });
		await page.screen.findByRole("alert");
		await page.user.type(ui.editor, "{Backspace}");
		assert.equal(ui.editor.value, "Initial");

		ui.snapshot.set({ kind: "refused", reason: "io", detail: "EACCES" });
		await new Promise((r) => setTimeout(r, 50));
		ui.snapshot.set({ kind: "ok", exists: true, ...disk });
		window.dispatchEvent(new window.Event("focus"));
		await new Promise((r) => setTimeout(r, 50));
		assert.equal(ui.editor.value, "Initial");
		assert.ok(page.screen.queryByRole("alert") !== null);
		assert.equal(saved, false);
		assert.equal(disk.text, "Outside");
		assert.deepEqual(page.errors, []);
	});

	it("does not turn a refused autosave into a Keep mine retry when an outside edit arrives", async () => {
		let disk = { text: "Initial", stamp: "stamp-1" };
		let refuse = true;
		let snapRef: ReturnType<typeof standInValue<NoteSnapshot>> | undefined;
		const started = Promise.withResolvers<void>();
		const release = Promise.withResolvers<void>();
		let gate: Promise<void> | undefined = release.promise;

		const ui = await openEditor(async ({ expected, text }) => {
			started.resolve();
			if (gate !== undefined) await gate;
			if (refuse) return { kind: "refused", reason: "file-hardlinks", detail: "" };
			if (expected !== disk.stamp) return { kind: "conflict", current: { exists: true, ...disk } };
			disk = { text, stamp: "stamp-3" };
			snapRef?.set({ kind: "ok", exists: true, ...disk });
			return { kind: "saved", stamp: disk.stamp };
		});
		snapRef = ui.snapshot;

		let keepButton: HTMLButtonElement;
		try {
			await page.user.type(ui.editor, " mine");
			window.dispatchEvent(new window.Event("pagehide"));
			await started.promise;

			disk = { text: "Outside", stamp: "stamp-2" };
			ui.snapshot.set({ kind: "ok", exists: true, ...disk });
			const alert = await page.screen.findByRole("alert");
			const [, button] = within(alert).getAllByRole<HTMLButtonElement>("button");
			assert.ok(button !== undefined);
			assert.equal(button.disabled, true);
			keepButton = button;
			ui.snapshot.set({ kind: "refused", reason: "file-hardlinks", detail: "" });
		} finally {
			gate = undefined;
			release.resolve();
		}

		await waitFor(() => assert.equal(keepButton.disabled, false));

		refuse = false;
		ui.snapshot.set({ kind: "ok", exists: true, ...disk });
		window.dispatchEvent(new window.Event("focus"));
		await new Promise((r) => setTimeout(r, 50));
		assert.equal(disk.text, "Outside");
		assert.equal(ui.editor.value, "Initial mine");
		assert.ok(page.screen.queryByRole("alert") !== null);
		assert.deepEqual(page.errors, []);
	});
});

describe("chained save on leave", () => {
	it("delivers newer text typed while a save is running after leaving the page", async () => {
		const calls: { readonly expected: string | null; readonly text: string }[] = [];
		const gate1 = Promise.withResolvers<SaveResult>();
		const gate2 = Promise.withResolvers<SaveResult>();
		let snapRef: ReturnType<typeof standInValue<NoteSnapshot>> | undefined;

		const ui = await openEditor(async (args) => {
			calls.push(args);
			const result = await (calls.length === 1 ? gate1.promise : gate2.promise);
			if (result.kind === "saved") snapRef?.set({ kind: "ok", exists: true, text: args.text, stamp: result.stamp });
			return result;
		});
		snapRef = ui.snapshot;
		const cleanStatus = ui.status.textContent;

		// Start Save #1 and hold it in flight.
		await page.user.type(ui.editor, " one");
		window.dispatchEvent(new window.Event("pagehide"));
		await waitFor(() => assert.equal(calls.length, 1));
		assert.deepEqual(calls[0], { expected: "stamp-1", text: "Initial one" });

		// Type newer text while Save #1 is still in flight, then leave the page.
		await page.user.type(ui.editor, " two");
		ui.setShown(false);
		await waitFor(() => assert.ok(page.screen.queryByRole("textbox") === null));

		gate1.resolve({ kind: "saved", stamp: "stamp-2" });
		await waitFor(() => assert.equal(calls.length, 2));
		assert.deepEqual(calls, [
			{ expected: "stamp-1", text: "Initial one" },
			{ expected: "stamp-2", text: "Initial one two" },
		]);
		gate2.resolve({ kind: "saved", stamp: "stamp-3" });

		// Wait until the reopened editor shows the second text as saved, then verify an outside edit causes no conflict.
		ui.setShown(true);
		const reopened = await page.screen.findByRole<HTMLTextAreaElement>("textbox");
		await waitFor(() => assert.equal(reopened.value, "Initial one two"));
		await waitFor(() => assert.equal(statusLine().textContent, cleanStatus));

		ui.snapshot.set({ kind: "ok", exists: true, text: "After leave", stamp: "stamp-4" });
		await waitFor(() => assert.equal(reopened.value, "After leave"));
		await waitFor(() => assert.equal(statusLine().textContent, cleanStatus));
		assert.ok(page.screen.queryByRole("alert") === null);
		assert.deepEqual(page.errors, []);
	});
});

describe("lost save answer", () => {
	it("sees its own written text on disk and goes on without a conflict, also when more was typed", async () => {
		let disk = { text: "Initial", stamp: "stamp-1" };
		let calls = 0;
		let snapRef: ReturnType<typeof standInValue<NoteSnapshot>> | undefined;
		let dropConn: (next: ConnectionState) => void = () => {};

		const ui = await openEditor(async ({ expected, text }) => {
			calls += 1;
			if (calls === 1) {
				// Server writes to disk, then the connection drops before the RPC answer reaches the browser.
				disk = { text, stamp: "stamp-2" };
				dropConn("waiting");
				throw new Error("connection lost");
			}
			if (expected !== disk.stamp) {
				return { kind: "conflict", current: { exists: true, text: disk.text, stamp: disk.stamp } };
			}
			disk = { text, stamp: `stamp-${calls + 1}` };
			snapRef?.set({ kind: "ok", exists: true, text: disk.text, stamp: disk.stamp });
			return { kind: "saved", stamp: disk.stamp };
		});
		snapRef = ui.snapshot;
		dropConn = ui.setConnection;
		const cleanStatus = ui.status.textContent;

		await page.user.type(ui.editor, " one");
		window.dispatchEvent(new window.Event("pagehide"));
		await waitFor(() => assert.equal(calls, 1));
		await waitFor(() => assert.notEqual(ui.status.textContent, cleanStatus));

		// Type more while disconnected, then restore the connection.
		await page.user.type(ui.editor, " two");
		ui.setConnection("connected");

		await waitFor(() => assert.equal(disk.text, "Initial one two"));
		await waitFor(() => assert.equal(ui.status.textContent, cleanStatus));
		assert.equal(ui.editor.value, "Initial one two");
		assert.ok(page.screen.queryByRole("alert") === null);
		assert.deepEqual(page.errors, []);
	});

	for (const reached of [true, false])
		it(`keeps an undo back to the old text when the lost save ${reached ? "reached" : "did not reach"} the disk`, async () => {
			let disk = { text: "Initial", stamp: "stamp-1" };
			let calls = 0;
			let dropConn: (next: ConnectionState) => void = () => {};

			const ui = await openEditor(async ({ expected, text }) => {
				calls += 1;
				if (calls === 1) {
					if (reached) disk = { text, stamp: "stamp-2" };
					dropConn("waiting");
					throw new Error("connection lost");
				}
				if (expected !== disk.stamp) return { kind: "conflict", current: { exists: true, ...disk } };
				disk = { text, stamp: `stamp-${calls + 1}` };
				return { kind: "saved", stamp: disk.stamp };
			});
			dropConn = ui.setConnection;
			const cleanStatus = ui.status.textContent;
			const asksBeforeClosing = () => {
				const event = new window.Event("beforeunload", { cancelable: true });
				window.dispatchEvent(event);
				return event.defaultPrevented;
			};

			await page.user.clear(ui.editor);
			window.dispatchEvent(new window.Event("pagehide"));
			await waitFor(() => assert.equal(calls, 1));
			await waitFor(() => assert.notEqual(ui.status.textContent, cleanStatus));
			await page.user.type(ui.editor, "Initial");
			assert.equal(asksBeforeClosing(), true);

			// The waiting text also survives a switch to another project and back.
			ui.setProject(OTHER_PROJECT);
			await waitFor(() => assert.equal(page.screen.queryByRole<HTMLTextAreaElement>("textbox")?.value, "Other"));
			ui.setProject(PROJECT);
			await waitFor(() => assert.equal(page.screen.queryByRole<HTMLTextAreaElement>("textbox")?.value, "Initial"));

			ui.snapshot.set({ kind: "ok", exists: true, ...disk });
			ui.setConnection("connected");
			await waitFor(() => assert.equal(statusLine().textContent, cleanStatus), { timeout: 2_500 });
			assert.equal(page.screen.getByRole<HTMLTextAreaElement>("textbox").value, "Initial");
			assert.equal(disk.text, "Initial");
			assert.equal(asksBeforeClosing(), false);
			assert.ok(page.screen.queryByRole("alert") === null);
			assert.deepEqual(page.errors, []);
		});

	it("clears a reconciled draft on first visit so a later agent edit causes no conflict", async () => {
		let calls = 0;
		let dropConn: (next: ConnectionState) => void = () => {};

		const ui = await openEditor(async () => {
			calls += 1;
			if (calls === 1) {
				// Server wrote "Initial one" (`stamp-2`), then the connection dropped before the answer reached the page.
				dropConn("waiting");
				throw new Error("connection lost");
			}
			return { kind: "conflict", current: { exists: true, text: "Initial one", stamp: "stamp-2" } };
		});
		dropConn = ui.setConnection;
		const cleanStatus = ui.status.textContent;

		await page.user.type(ui.editor, " one");
		window.dispatchEvent(new window.Event("pagehide"));
		await waitFor(() => assert.equal(calls, 1));
		await waitFor(() => assert.notEqual(ui.status.textContent, cleanStatus));

		// Switch to Project B; disk already has "Initial one" (`stamp-2`) and the connection returns.
		ui.setProject(OTHER_PROJECT);
		await waitFor(() => assert.equal(page.screen.queryByRole<HTMLTextAreaElement>("textbox")?.value, "Other"));
		ui.snapshot.set({ kind: "ok", exists: true, text: "Initial one", stamp: "stamp-2" });
		ui.setConnection("connected");

		// Return to Project A: shows "Initial one" cleanly ("Saved").
		ui.setProject(PROJECT);
		await waitFor(() => assert.equal(page.screen.queryByRole<HTMLTextAreaElement>("textbox")?.value, "Initial one"));
		await waitFor(() => assert.equal(statusLine().textContent, cleanStatus));

		// Switch to Project B again while an agent edits Project A's file on disk.
		ui.setProject(OTHER_PROJECT);
		await waitFor(() => assert.equal(page.screen.queryByRole<HTMLTextAreaElement>("textbox")?.value, "Other"));
		ui.snapshot.set({ kind: "ok", exists: true, text: "Agent edit", stamp: "stamp-3" });

		// Return to Project A: must show the agent's text cleanly with no conflict.
		ui.setProject(PROJECT);
		await waitFor(() => assert.equal(page.screen.queryByRole<HTMLTextAreaElement>("textbox")?.value, "Agent edit"));
		await waitFor(() => assert.equal(statusLine().textContent, cleanStatus));
		assert.ok(page.screen.queryByRole("alert") === null);
		assert.deepEqual(page.errors, []);
	});
});
