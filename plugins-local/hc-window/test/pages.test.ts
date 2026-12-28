// The saved order of the pages on a real server with its config files: a save loses nothing of the person's file, only
// an owner saves, and pages that came or went meanwhile are in no wrong place.
import assert from "node:assert/strict";
import { chmod, cp, mkdir, mkdtemp, readFile, rm, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { basename, join } from "node:path";
import { after, before, beforeEach, describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import { BACKGROUND_CONTEXT as context, isChordError, type PiRoamPrincipal, until } from "@earendil-works/pi-roam/v1";
import { owner, person, type TestServer, testServer, within } from "@earendil-works/pi-roam/v1/testing";
import { HcWindowPages, movedTo, NO_LISTS, type PageLists, type SavedPages, withPages } from "../page-lists.ts";

const NAME = "tenant.hc-window.json";
const EXTRA = "tenant.extra.page";
const FILES = "tenant.hc-files.files";
const GONE = "tenant.gone.page";
const MEMORY = "tenant.memory.memory";
const QUOTA = "tenant.quota.quota";
const TODOS = "tenant.todos.todos";
const WALKR = "tenant.servr.walkr";
const WORKTREES = "tenant.worktrees.worktrees";

const listsOf = (parts: Partial<PageLists> = {}): PageLists => ({ ...NO_LISTS, ...parts });

let folder: string;
let server: TestServer;
let me: PiRoamPrincipal;
let file: string;
let admin: string;
const socket = process.env.HC_SOCKET;

before(async () => {
	folder = await mkdtemp(join(tmpdir(), "hc-window-pages-"));
	// No core listens there: the plugin must not find a real one.
	process.env.HC_SOCKET = join(folder, "core.sock");
	const plugin = join(folder, "plugin");
	await cp(fileURLToPath(new URL("../", import.meta.url)), plugin, {
		recursive: true,
		filter: (path) => basename(path) !== "node_modules",
	});
	admin = join(folder, "admin");
	await mkdir(admin, { mode: 0o755 });
	server = await testServer({ plugins: [plugin], admin: { folder: admin } }, context);
	file = join(server.dataDir, NAME);
	me = await owner(server, context);
});

after(async () => {
	await server?.close(context);
	await rm(folder, { recursive: true, force: true });
	if (socket === undefined) delete process.env.HC_SOCKET;
	else process.env.HC_SOCKET = socket;
});

beforeEach(() => rm(file, { force: true }));

const saveAs = (principal: PiRoamPrincipal, lists: PageLists) =>
	server.host.root(async (ctx) => (await ctx.get(HcWindowPages, {})).save(lists, ctx), context, { principal });

/** What an open page has as soon as `test` holds. */
const shown = (test: (now: SavedPages) => boolean) =>
	server.host.root(
		async (ctx) => await until((await ctx.get(HcWindowPages, {})).saved, test, within("the saved pages", ctx)),
		context,
		{ principal: me },
	);

describe("a save", () => {
	it("makes the file, and leaves the other keys and the comments of the person in it", async () => {
		assert.deepEqual(await saveAs(me, listsOf({ servr: [MEMORY] })), { kind: "saved" });
		for (const old of ['{ "mine": 1 }', '{\n\t// first\n\t"mine": [1, { "pages": 2 }], // "pages"\n}\n', "{}"]) {
			await writeFile(file, old);
			await chmod(file, 0o640);
			assert.deepEqual(await saveAs(me, listsOf({ servr: [MEMORY], inactive: [TODOS] })), { kind: "saved" });
			assert.deepEqual(await saveAs(me, listsOf({ roam: [TODOS], inactive: [MEMORY] })), { kind: "saved" });
			const text = await readFile(file, "utf8");
			const kept = old.match(/"mine": .*[\]\d]|\/\/.*/g) ?? [];
			for (const part of kept) assert.ok(text.includes(part), `${part} in ${text}`);
			assert.equal((await stat(file)).mode & 0o777, 0o640);
			const now = await shown(({ lists }) => lists.roam[0] === TODOS);
			assert.deepEqual(now, { lists: listsOf({ roam: [TODOS], inactive: [MEMORY] }), fixed: false, fault: null });
		}
	});

	it("reads the old file into the three sections with no fault, and a save writes the new form without losing a page or key", async () => {
		const oldText = [
			"{",
			"\t// keep",
			'\t"mine": 1,',
			'\t"pages": {',
			`\t\t"active": ["${TODOS}", "${MEMORY}", "${EXTRA}", "${GONE}", "${FILES}", "${WALKR}"],`,
			`\t\t"inactive": ["${QUOTA}"]`,
			"\t}",
			"}",
			"",
		].join("\n");
		await writeFile(file, oldText);
		await chmod(file, 0o600);
		const expected: PageLists = {
			roam: [TODOS, FILES],
			servr: [MEMORY, WALKR],
			other: [EXTRA, GONE],
			inactive: [QUOTA],
		};
		const fromOld = await shown(
			({ lists, fault }) => fault !== null || (lists.roam[0] === TODOS && lists.servr[0] === MEMORY),
		);
		assert.deepEqual(fromOld, { lists: expected, fixed: false, fault: null });
		// A read writes nothing.
		assert.equal(await readFile(file, "utf8"), oldText);

		const moved = movedTo(expected, MEMORY, "roam", FILES);
		assert.deepEqual(await saveAs(me, moved), { kind: "saved" });
		const text = await readFile(file, "utf8");
		assert.ok(text.includes("// keep"), text);
		const parsed = JSON.parse(text.replace(/\/\/[^\n]*/g, "")) as {
			readonly mine?: unknown;
			readonly pages?: Record<string, unknown>;
		};
		assert.equal(parsed.mine, 1);
		assert.equal(parsed.pages?.active, undefined);
		assert.deepEqual(parsed.pages, moved);
		const after = await shown(({ lists }) => lists.roam[1] === MEMORY);
		assert.deepEqual(after, { lists: moved, fixed: false, fault: null });

		// The administrator's file in the old form splits into the three sections with no fault too.
		const set = join(admin, NAME);
		await writeFile(set, JSON.stringify({ pages: { active: [TODOS, MEMORY, EXTRA], inactive: [QUOTA] } }));
		const fromAdmin = await shown(({ fixed }) => fixed);
		assert.deepEqual(fromAdmin, {
			lists: { roam: [TODOS], servr: [MEMORY], other: [EXTRA], inactive: [QUOTA] },
			fixed: true,
			fault: null,
		});
		await rm(set);
		await shown(({ fixed }) => !fixed);
	});

	it("is refused, and changes nothing, when it would lose a comment, Pi refuses the file or the file is read only", async () => {
		const refused = [
			['{ "pages": { "roam": [], // why\n "servr": [], "other": [], "inactive": [] } }', "comment", 0o600],
			['{ "mine": 1, "pages": ', "fault", 0o600],
			['{ "pages": { "roam": [], "servr": [], "inactive": [] } }', "fault", 0o600],
			['{ "pages": { "active": [], "roam": [], "servr": [], "other": [], "inactive": [] } }', "fault", 0o600],
			// Others may write it, so Pi does not read it.
			['{ "mine": 1 }', "fault", 0o666],
			['{ "mine": 1 }', "unwritable", 0o444],
		] as const;
		for (const [old, why, mode] of refused) {
			await rm(file, { force: true });
			await writeFile(file, old);
			await chmod(file, mode);
			const done = await saveAs(me, listsOf({ servr: [MEMORY] }));
			assert.equal(done.kind === "refused" && done.why, why);
			assert.equal(await readFile(file, "utf8"), old);
		}
	});

	it("is refused for a person who is no owner, for a text that is no id of a page, and when the administrator sets the pages", async () => {
		const lists = listsOf({ servr: [MEMORY] });
		await assert.rejects(
			saveAs(await person(server, { name: "Leo" }, context), lists),
			(error) => isChordError(error) && error.code === "forbidden",
		);
		await assert.rejects(saveAs(me, listsOf({ roam: ["../../x"] })));
		const set = join(admin, NAME);
		await writeFile(set, JSON.stringify({ pages: listsOf({ roam: [TODOS] }) }));
		await shown(({ fixed }) => fixed);
		const done = await saveAs(me, lists);
		assert.equal(done.kind === "refused" && done.why, "fixed");
		await assert.rejects(readFile(file), { code: "ENOENT" });
		await rm(set);
		await shown(({ fixed }) => !fixed);
	});
});

describe("the saved lists on a Pi with other pages", () => {
	it("puts a new page at the end of its section, keeps the place of a gone page, and moves across sections", () => {
		assert.deepEqual(withPages(NO_LISTS, [EXTRA, FILES, MEMORY, TODOS, WALKR]), {
			roam: [FILES, TODOS],
			servr: [WALKR, MEMORY],
			other: [EXTRA],
			inactive: [],
		});
		const saved: PageLists = { roam: [TODOS, GONE, FILES], servr: [MEMORY], other: [], inactive: [QUOTA] };
		const now = withPages(saved, [EXTRA, FILES, MEMORY, QUOTA, TODOS, WALKR, WORKTREES]);
		assert.deepEqual(now, {
			roam: [TODOS, GONE, FILES, WORKTREES],
			servr: [MEMORY, WALKR],
			other: [EXTRA],
			inactive: [QUOTA],
		});
		assert.deepEqual(movedTo(now, MEMORY, "roam", FILES), {
			roam: [TODOS, GONE, MEMORY, FILES, WORKTREES],
			servr: [WALKR],
			other: [EXTRA],
			inactive: [QUOTA],
		});
		assert.deepEqual(movedTo(now, TODOS, "inactive", null), {
			roam: [GONE, FILES, WORKTREES],
			servr: [MEMORY, WALKR],
			other: [EXTRA],
			inactive: [QUOTA, TODOS],
		});
	});
});
