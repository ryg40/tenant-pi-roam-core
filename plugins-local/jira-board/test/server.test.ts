// The server: owners only, a ticket of the Jira of before, and what the settings let out and in.

import assert from "node:assert/strict";
import { cp, mkdir, mkdtemp, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import {
	type Ctx,
	BACKGROUND_CONTEXT as context,
	type EpochMs,
	isChordError,
	type PiRoamPrincipal,
	until,
	uuidv7,
	Workspace,
} from "@earendil-works/pi-roam/v1";
import { Things } from "@earendil-works/pi-roam/v1/server";
import {
	ids,
	owner,
	person,
	TEST_MODEL_PROVIDER,
	type TestServer,
	testModelProvider,
	testServer,
	within,
} from "@earendil-works/pi-roam/v1/testing";
import { ArchitectureStore } from "../architecture-store.ts";
import { ChatStore } from "../chat-store.ts";
import { placeOf } from "../config.ts";
import { Jira } from "../contract.server.ts";
import { Boards, JiraSettings, OneBoard, OneTicket, ProjectSettings } from "../own.ts";
import { Architectures, type Asked } from "../own-architecture.ts";
import { Chat } from "../own-chat.ts";
import { FirstPrompt } from "../own-first-prompt.ts";
import { Rewrite } from "../own-rewrite.ts";
import { ProjectStore } from "../project-store.ts";
import { Savings } from "../savings-own.ts";
import { startStandInJira } from "./stand-in-jira.ts";

const ROOT = fileURLToPath(new URL("../", import.meta.url));

process.env.JIRA_BOARD_SERVER_TEST_KEY = "invented-key";

let folder: string;
let server: TestServer;

beforeEach(async () => {
	folder = await mkdtemp(join(tmpdir(), "jira-board-"));
	const admin = join(folder, "admin");
	await mkdir(admin);
	await writeFile(join(admin, "tenant.jira-board.json"), JSON.stringify({ jira: { way: "demo" } }));
	// The server loads no plugin that has the server's own packages inside (`node_modules`).
	const plugin = join(folder, "jira-board");
	await cp(ROOT, plugin, { recursive: true, filter: (from) => !/\/(?:node_modules|test)$/.test(from) });
	server = await testServer(
		{ plugins: [plugin, TEST_MODEL_PROVIDER], bases: "installed", admin: { folder: admin } },
		context,
	);
});

afterEach(async () => {
	await server.close(context);
	await rm(folder, { recursive: true, force: true });
});

/** Runs `run` as the owner, whose pages these are. */
const asOwner = async (run: (ctx: Ctx<PiRoamPrincipal>) => Promise<void>) =>
	server.host.root(run, context, { principal: await owner(server, context) });

/** Lets the file name the Jira at `address`. */
const nameJira = (address: string) =>
	writeFile(
		join(folder, "admin", "tenant.jira-board.json"),
		JSON.stringify({ jira: { way: "data-center", address, key: "$JIRA_BOARD_SERVER_TEST_KEY" } }),
	);

/** Ticks the project of the stand-in at `address`. */
const tickAt = (address: string) =>
	server.host.root(async (ctx) => {
		const project = { place: address, id: "10000", key: "DEMO", name: "Demo" };
		await (await ctx.get(ProjectStore, {})).tick({ ...project, on: true, revision: 0 }, ctx);
	}, context);

/** The page of the settings, once it has the projects. */
async function settingsIn(ctx: Ctx<PiRoamPrincipal>) {
	const settings = await ctx.get(JiraSettings, {});
	await until(settings.projects, (now) => now.kind === "projects", within("the projects", ctx));
	const rowOf = (id: string) => {
		const now = settings.projects.value;
		return now.kind === "projects" ? now.projects.find((one) => one.id === id) : undefined;
	};
	return { settings, rowOf };
}

describe("the last question of the chat", () => {
	it("goes from the page when a project loses its tick: its answer can be about tickets of that project", () =>
		asOwner(async (ctx) => {
			const board = await ctx.get(OneBoard, { board: "1" });
			await until(board.now, (now) => now.kind === "board", within("the board", ctx));
			const chat = await ctx.get(Chat, { board: "1" });
			const view = { query: "", people: [], epics: [], types: [], lanes: "none" as const, only: [], hidden: [] };
			const about = { site: "", text: "What is late?", open: null, shown: [], view, today: "2026-12-30" };
			await chat.ask({ id: uuidv7(), ...about }, ctx);
			await until(chat.last, (last) => last?.state.kind === "failed", within("the end of the question", ctx));
			const { settings } = await settingsIn(ctx);
			await settings.tick({ project: { site: "", id: "2" }, on: false, revision: 0 }, ctx);
			await until(chat.last, (last) => last === null, within("no question", ctx));
		}));
});

describe("the last architecture", () => {
	it("goes from the page when the project of one of its tickets loses its tick: it has their words", () =>
		asOwner(async (ctx) => {
			const board = await ctx.get(OneBoard, { board: "1" });
			await until(board.now, (now) => now.kind === "board", within("the board", ctx));
			const architectures = await ctx.get(Architectures, { board: "1" });
			const model = { provider: "none", model: "none", thinking: "low" as const };
			const asked = { id: uuidv7(), keys: ["TIDE-12", "PIER-10"], without: [], repository: null, model };
			const me = await owner(server, context);
			assert(me.kind === "person");
			const { person } = me;
			await server.host.root(async (root) => {
				const row = { board: "1", person, place: placeOf({ jira: { way: "demo" } }) ?? "" };
				const kept = JSON.stringify({ ...asked, state: { kind: "stopped" } });
				await (await root.get(ArchitectureStore, {})).put({ ...row, asked: kept }, root);
			}, context);
			await until(architectures.last, (last) => last?.id === asked.id, within("the architecture", ctx));
			const { settings } = await settingsIn(ctx);
			await settings.tick({ project: { site: "", id: "2" }, on: false, revision: 0 }, ctx);
			await until(architectures.last, (last) => last === null, within("no architecture", ctx));
		}));
});

describe("a text of a prompt", () => {
	let jira: Awaited<ReturnType<typeof startStandInJira>>;
	beforeEach(async () => {
		jira = await startStandInJira("Bearer invented-key", "data-center");
	});
	afterEach(() => jira.stop());

	/** The comments that Jira got. */
	const comments = () => jira.written().filter(({ url }) => url.pathname.endsWith("/comment")).length;

	/** Opens the board of the stand-in, as each page does. */
	const boardIn = async (ctx: Ctx<PiRoamPrincipal>) => {
		const board = await ctx.get(OneBoard, { board: "1" });
		const isIts = (now: typeof board.now.value) => now.kind === "board" && now.board.project.site === jira.url;
		await until(board.now, isIts, within("the board", ctx));
	};

	/**
	 * Presses until Jira refuses it, at the same time on two pages, then once more, while `replace` asks for a new text.
	 * Gives how often Jira got it.
	 */
	const pressed = async (
		press: (ctx: Ctx<PiRoamPrincipal>, isAgain: boolean) => Promise<{ kind: string }>,
		replace: () => Promise<unknown>,
	) => {
		const one = async (isAgain = false) =>
			server.host.root(async (ctx) => (await press(ctx, isAgain)).kind, context, {
				principal: await owner(server, context),
			});
		const before = comments();
		// Jira refused it: the next press may send it.
		jira.setMode("repeat-key-400");
		assert.equal(await one(), "refused");
		jira.setMode("cut-write");
		const ends = await Promise.allSettled([one(), one()]);
		assert.deepEqual(ends.map((end) => (end.status === "fulfilled" ? end.value : "refused")).sort(), [
			"refused",
			"unknown",
		]);
		jira.setMode("normal");
		// The answer was lost: only a press that says so sends it again, and then it is there.
		await assert.rejects(one());
		const arrived = jira.holdWrite();
		const sent = one(true);
		const early = sent.then((end) => assert.fail(`The press ended before Jira got it: ${end}`));
		const answer = await Promise.race([arrived, early]);
		// What becomes of it stands in the text: no new one takes its place meanwhile.
		try {
			await assert.rejects(replace());
		} finally {
			answer();
		}
		assert.equal(await sent, "done");
		await assert.rejects(one());
		await assert.rejects(one(true));
		return comments() - before;
	};

	it("goes to a ticket as one comment, from two pages and after a lost answer, and keeps its ticket and model", async () => {
		await tickAt(jira.url);
		await nameJira(jira.url);
		const me = await owner(server, context);
		assert(me.kind === "person");
		await asOwner(async (ctx) => {
			await boardIn(ctx);
			const site = jira.url;

			const id = uuidv7();
			const architecture = {
				...{ title: "One", requirements: [], conflicts: [], known: [], design: [], decisions: [] },
				...{ assumptions: [], steps: [], open: [], dropped: [] },
			};
			const none = { provider: "none", model: "none", thinking: "low" } as Asked["model"];
			const asked = { id, keys: ["DEMO-1"], without: [], repository: null, model: none };
			await server.host.root(async (root) => {
				const kept = JSON.stringify({ ...asked, state: { kind: "done", architecture, comments: [] } });
				const row = { board: "1", person: me.person, place: jira.url, asked: kept };
				await (await root.get(ArchitectureStore, {})).put(row, root);
			}, context);
			const architectures = await ctx.get(Architectures, { board: "1" });
			const sent = await pressed(
				async (page, isAgain) =>
					(await page.get(Architectures, { board: "1" })).comment(
						{ site, id, key: "DEMO-1", text: "The design", isAgain },
						page,
					),
				() => architectures.write({ ...asked, id: uuidv7(), site }, ctx),
			);
			assert.equal(sent, 3);
			const last = await until(architectures.last, (one) => one !== null, within("the architecture", ctx));
			assert(last?.state.kind === "done");
			assert.deepEqual(last.state.comments, [{ key: "DEMO-1", state: "done" }]);

			const pi = await server.host.root(async (root) => (await root.get(Things, {})).pi({}, root), context);
			const says = (task: string) =>
				JSON.stringify({ task, start: [], facts: [], unconfirmed: [], done: [], ask: [] });
			const made = [];
			for (const name of ["Alpha", "Beta"])
				made.push(await testModelProvider(server, { workspace: pi, by: me, name, script: [says(name)] }, context));
			const prompt = await ctx.get(FirstPrompt, { board: "1", key: "DEMO-1" });
			const written = () => {
				const now = prompt.now.value;
				assert(now.kind === "written", JSON.stringify(now));
				return now;
			};
			// Of two providers, one is that of new sessions: with each of them the text stays with the one that wrote it.
			for (const [at, provider] of made.entries()) {
				const model = { provider, model: "faux-1", thinking: "low" } as Parameters<typeof prompt.write>[0]["model"];
				await prompt.write({ site, repository: null, model }, ctx);
				await prompt.again({ id: written().id, without: ["P1"] }, ctx);
				assert.equal(written().prompt.task, ["Alpha", "Beta"][at]);
			}
			const text = written().id;
			const wentOut = await pressed(
				async (page, isAgain) =>
					(await page.get(FirstPrompt, { board: "1", key: "DEMO-1" })).put(
						{ site, id: text, as: "comment", isAgain },
						page,
					),
				() => prompt.again({ id: text, without: ["P1"] }, ctx),
			);
			assert.equal(wentOut, 3);
			assert.equal(written().comment, "done");

			// An answer of the chat stays while a change of it is on its way, but not for a mark that was left behind.
			const chat = await ctx.get(Chat, { board: "1" });
			const question = uuidv7();
			const change = { kind: "comment", key: "DEMO-1", text: "Done" };
			const part = { kind: "change", change, was: "", now: "Done", state: "sent", revision: 1 };
			const answer = { parts: [part], dropped: 0, seen: null };
			await server.host.root(async (root) => {
				const kept = JSON.stringify({ id: question, text: "Say it", state: { kind: "done", answer } });
				const row = { board: "1", person: me.person, place: `${jira.url} 10000`, question: kept, isClosed: false };
				await (await root.get(ChatStore, {})).put({ ...row, model: "", at: Date.now() as EpochMs }, root);
			}, context);
			await until(chat.last, (last) => last?.id === question, within("the answer of the chat", ctx));
			const mark = (state: "skipped" | "sent") => chat.mark({ id: question, part: 0, state, revision: 1 }, ctx);
			const arrived = jira.holdWrite();
			const onItsWay = (await ctx.get(OneBoard, { board: "1" })).comment({ site, key: "DEMO-1", text: "Done" }, ctx);
			const early = onItsWay.then((end) => assert.fail(`The comment ended before Jira got it: ${end.kind}`));
			const answerNow = await Promise.race([arrived, early]);
			const view = { query: "", people: [], epics: [], types: [], lanes: "none" as const, only: [], hidden: [] };
			const next = { id: uuidv7(), site, text: "And now?", open: null, shown: [], view, today: "2026-12-30" };
			const ends = await Promise.allSettled([
				chat.close({ id: question }, ctx),
				chat.ask(next, ctx),
				mark("skipped"),
				mark("sent"),
			]);
			answerNow();
			await onItsWay;
			const why = (end: (typeof ends)[number]) =>
				end.status === "rejected" && isChordError(end.reason)
					? (end.reason.details as { readonly message?: { readonly key?: string } } | undefined)?.message?.key
					: end.status;
			assert.deepEqual(ends.map(why), Array(4).fill("chatOnItsWay"));
			assert.equal(await mark("skipped"), true);
			await chat.close({ id: question }, ctx);

			// A ticket under another key gets no text: the page names the one of before.
			jira.move("DEMO-1", "DEMO-70");
			const [provider = ""] = made;
			const model = { provider, model: "faux-1", thinking: "low" } as Parameters<typeof prompt.write>[0]["model"];
			await prompt.write({ site, repository: null, model }, ctx);
			assert.deepEqual(
				[prompt.where.value, prompt.now.value],
				[{ kind: "moved", key: "DEMO-70" }, { kind: "idle" }],
			);
			const rewrite = await ctx.get(Rewrite, { board: "1", key: "DEMO-1" });
			assert.deepEqual(await rewrite.write({ site }, ctx), { kind: "moved", key: "DEMO-70" });
		});
	});
});

describe("a person who is not an owner", () => {
	it("reads and changes nothing, and neither does a session's agent, while an owner does both", async () => {
		const others: PiRoamPrincipal[] = [
			await person(server, { name: "Leo" }, context),
			{ kind: "worker", session: ids.session("s1") },
		];
		const refused = (error: unknown) => isChordError(error) && error.code === "forbidden";
		for (const principal of others) {
			const as = <T>(run: Parameters<typeof server.host.root<T>>[0]) =>
				server.host.root(run, context, { principal });
			await assert.rejects(
				as((ctx) => ctx.get(Boards, {})),
				refused,
			);
			await assert.rejects(
				as((ctx) => ctx.get(OneBoard, { board: "1" })),
				refused,
			);
			await assert.rejects(
				as((ctx) => ctx.get(OneTicket, { board: "1", key: "TIDE-11" })),
				refused,
			);
		}
		await server.host.root(
			async (ctx) => {
				const board = await ctx.get(OneBoard, { board: "1" });
				await until(board.now, (now) => now.kind === "board", within("the board", ctx));
				const edit = { kind: "points", was: 5, now: 8 } as const;
				assert.deepEqual(await board.edit({ site: "", key: "TIDE-11", edit }, ctx), { kind: "done" });
			},
			context,
			{ principal: await owner(server, context) },
		);
	});

	it("cannot open the session of a ticket, also with a role at Pi", async () => {
		const pi = await server.host.root(async (ctx) => (await ctx.get(Things, {})).pi({}, ctx), context);
		const leo = await person(server, { name: "Leo", in: [pi], role: "editor" }, context);
		const { session } = await server.host.root(
			async (ctx) => (await ctx.get(OneTicket, { board: "1", key: "TIDE-11" })).start({ site: "" }, ctx),
			context,
			{ principal: await owner(server, context) },
		);
		await assert.rejects(
			server.host.root((ctx) => ctx.get(Workspace, { workspace: session }), context, { principal: leo }),
			(error: unknown) => isChordError(error) && error.code === "forbidden",
		);
	});
});

describe("a ticket that was read before the settings named another Jira", () => {
	it("stays in sight, and what is written on it does not go to the new one", async () => {
		const jira = await startStandInJira("Bearer invented-key", "data-center");
		try {
			await server.host.root(
				async (ctx) => {
					const board = await ctx.get(OneBoard, { board: "1" });
					const ticket = await ctx.get(OneTicket, { board: "1", key: "TIDE-11" });
					await until(ticket.now, (now) => now.kind === "ticket", within("the ticket of the demo", ctx));
					await tickAt(jira.url);
					await nameJira(jira.url);
					await until(
						board.now,
						(now) => now.kind === "board" && now.board.project.site === jira.url,
						within("the board of the other Jira", ctx),
					);
					// That one has no such ticket: the details of before stay, with the reason.
					const now = await until(
						ticket.now,
						(now) => now.kind === "ticket" && now.trouble !== null,
						within("the failed read", ctx),
					);
					assert(now.kind === "ticket");
					const outcome = await board.comment({ site: now.site, key: now.details.ticket.key, text: "Mine" }, ctx);
					assert(outcome.kind === "refused" && outcome.trouble.why === "other-site");
					assert.deepEqual(jira.written(), []);
				},
				context,
				{ principal: await owner(server, context) },
			);
		} finally {
			await jira.stop();
		}
	});
});

describe("a project without a tick", () => {
	it("takes no write, also when the tick goes after the press", () =>
		asOwner(async (ctx) => {
			const { settings } = await settingsIn(ctx);
			const board = await ctx.get(OneBoard, { board: "1" });
			await until(board.now, (now) => now.kind === "board", within("the board", ctx));
			const edit = { kind: "points", was: 5, now: 8 } as const;
			// The demo answers after a time, as over a network: the tick goes meanwhile.
			const press = board.edit({ site: "", key: "TIDE-11", edit }, ctx);
			const tick = { project: { site: "", id: "1" }, revision: 0 };
			assert.equal(await settings.tick({ ...tick, on: false }, ctx), "saved");
			assert.deepEqual(await press, { kind: "refused", trouble: { why: "not-ticked", detail: "" } });
			assert.equal(await settings.tick({ ...tick, on: true, revision: 1 }, ctx), "saved");
			const ticket = await ctx.get(OneTicket, { board: "1", key: "TIDE-11" });
			const now = await until(ticket.now, (one) => one.kind === "ticket", within("the ticket", ctx));
			assert(now.kind === "ticket" && now.details.ticket.points === 5);
		}));

	it("shows no board and no ticket by their address", () =>
		asOwner(async (ctx) => {
			const { settings } = await settingsIn(ctx);
			await settings.tick({ project: { site: "", id: "2" }, on: false, revision: 0 }, ctx);
			const board = await ctx.get(OneBoard, { board: "3" });
			// Beside the board of a project that is ticked, as an address can have it.
			const ticket = await ctx.get(OneTicket, { board: "1", key: "PIER-10" });
			const isRead = ({ kind }: { readonly kind: string }) => kind !== "reading";
			const trouble = { why: "not-ticked", detail: "" };
			const shown = await until(board.now, isRead, within("the board", ctx));
			assert(shown.kind === "failed");
			assert.deepEqual(shown.trouble, trouble);
			const opened = await until(ticket.now, isRead, within("the ticket", ctx));
			assert.deepEqual(opened, { kind: "failed", trouble });
		}));

	it("gives another plugin no words of its tickets, and those of a ticked one without a person and a picture", async () => {
		const jira = await startStandInJira("Bearer invented-key", "data-center");
		const description =
			"Ask [~ada] first, or write to ada@example.invalid. Update to react@19.0.0, not [^a-z]+.\n\n!ada-at-the-pier.png|thumbnail!\n\n* See !map.png! and *the list of [~ada]*\n\n|!ada.png|width=9!|Pier|\n\nAuthor: Ada <git@ada.example>";
		Object.assign(jira.fieldsOf("DEMO-2"), { description });
		const text = () =>
			server.host.root(
				async (ctx) => (await ctx.get(Jira, {})).text({ site: jira.url, key: "DEMO-2" }, ctx),
				context,
			);
		try {
			await nameJira(jira.url);
			await asOwner(async (ctx) => {
				const { setup } = await ctx.get(Boards, {});
				await until(setup, (now) => now.kind === "ready" && now.site === jira.url, within("the new Jira", ctx));
			});
			assert.deepEqual(await text(), { kind: "failed", trouble: { why: "not-ticked", detail: "" } });
			await tickAt(jira.url);
			const said = await text();
			assert(said.kind === "text");
			const { description: words, ...others } = said;
			assert.deepEqual(others, {
				...{ kind: "text", key: "DEMO-2", title: "Fix retry backoff", labels: ["bug"] },
				...{ pictures: 3, comments: 1 },
			});
			for (const stays of ["Ask [a person] first", "react@19.0.0, not [^a-z]+", "the list of", "Pier"])
				assert.ok(words.includes(stays), stays);
			assert.doesNotMatch(words, /ada|map|png|thumbnail|width|example/);
		} finally {
			await jira.stop();
		}
	});

	it("is also the one with the same key and id at another Jira", async () => {
		const [first, second] = await Promise.all([
			startStandInJira("Bearer invented-key", "data-center"),
			startStandInJira("Bearer invented-key", "data-center"),
		]);
		try {
			await asOwner(async (ctx) => {
				await tickAt(first.url);
				await nameJira(first.url);
				const board = await ctx.get(OneBoard, { board: "1" });
				await until(
					board.now,
					(now) => now.kind === "board" && now.board.project.site === first.url,
					within("the board of the first Jira", ctx),
				);
				await nameJira(second.url);
				// What counts is the answer of the second one, not what the board shows until then.
				const isAnswered = () => second.asked.some(({ url }) => url.pathname.endsWith("/board/1/configuration"));
				const now = await until(
					board.now,
					(one) => isAnswered() && one.kind !== "reading",
					within("the second Jira", ctx),
				);
				assert(now.kind === "failed" && now.trouble.why === "not-ticked");
			});
		} finally {
			await Promise.all([first.stop(), second.stop()]);
		}
	});
});

describe("a change of the settings with an old revision", () => {
	it("changes nothing, and the page has the state of now", () =>
		asOwner(async (ctx) => {
			const { settings, rowOf } = await settingsIn(ctx);
			const project = { site: "", id: "1" };
			const one = await ctx.get(ProjectSettings, { site: "", project: "1" });
			const fields = () => {
				const now = one.now.value;
				return now.kind === "setup" ? now.setup.fields.find(({ id }) => id === "priority")?.card : undefined;
			};
			await until(one.now, (now) => now.kind === "setup", within("the fields", ctx));
			const off = { kind: "card", field: "priority", on: false } as const;
			assert.equal(await one.change({ revision: 0, change: off }, ctx), "saved");
			assert.equal(await one.change({ revision: 0, change: { ...off, on: true } }, ctx), "changed");
			assert.equal(await settings.tick({ project, on: false, revision: 0 }, ctx), "changed");
			assert.equal(fields(), false);
			assert.deepEqual([rowOf("1")?.ticked, rowOf("1")?.revision], [true, 1]);
		}));
});

type RootCtx = Ctx<PiRoamPrincipal>;
const contractOf = (ctx: RootCtx) => ctx.get(Jira, {});

describe("the record of what people do in Jira", () => {
	it("holds what they opened and changed, not what is read, and no key and no text of a ticket", async () => {
		const jira = await startStandInJira("Bearer invented-key", "data-center");
		try {
			await asOwner(async (ctx) => {
				await tickAt(jira.url);
				await nameJira(jira.url);
				const board = await ctx.get(OneBoard, { board: "1" });
				await until(
					board.now,
					(now) => now.kind === "board" && now.board.project.site === jira.url,
					within("the board", ctx),
				);
				const ticket = await ctx.get(OneTicket, { board: "1", key: "DEMO-2" });
				await until(ticket.now, (now) => now.kind === "ticket", within("the ticket", ctx));
				await ticket.seen({ by: "page" }, ctx);
				// Another plugin reads what fills its page: only what it tells counts.
				const others = <T>(run: (contract: Awaited<ReturnType<typeof contractOf>>, ctx: RootCtx) => Promise<T>) =>
					server.host.root(async (root) => run(await contractOf(root), root), context);
				const form = { project: { site: jira.url, id: "10000" }, type: "10001" };
				for (const _again of [1, 2])
					assert.equal((await others((contract, root) => contract.form(form, root))).kind, "form");
				const comment = { site: jira.url, key: "DEMO-2", text: "Words of a person" };
				assert.deepEqual(await board.comment(comment, ctx), { kind: "done" });
				const { months } = await ctx.get(Savings, {});
				// Nobody waits for the count, so it can end after the press.
				const isCounted = (rows: typeof months.value) =>
					["ticket", "comment"].every((kind) => rows.some((row) => row.kind === kind));
				const counts = () => months.value.map(({ kind, count }) => `${count} ${kind}`).sort();
				await until(months, isCounted, within("the count", ctx));
				assert.deepEqual(counts(), ["1 comment", "1 ticket"]);
				await others((contract, root) => contract.seen({ what: "form", by: "page" }, root));
				const isForm = (rows: typeof months.value) => rows.some(({ kind }) => kind === "form");
				await until(months, isForm, within("the form", ctx));
				assert.deepEqual(counts(), ["1 comment", "1 form", "1 ticket"]);
			});
			// All that the server stored, wherever it is.
			const files = await readdir(server.dataDir, { recursive: true, withFileTypes: true });
			for (const { parentPath, name } of files.filter((one) => one.isFile())) {
				const bytes = await readFile(join(parentPath, name));
				for (const secret of ["DEMO-2", "Fix retry backoff", "Words of a person"])
					assert(!bytes.includes(secret), `${secret} stands in ${name}`);
			}
		} finally {
			await jira.stop();
		}
	});
});

/** Makes one ticket through the contract and one from the board, and gives the lines that each of them has at Jira. */
async function linesOfBoth(ctx: Ctx<PiRoamPrincipal>, description: string): Promise<string[][]> {
	const project = { site: "", id: "1" };
	const story = "3";
	const made = await server.host.root(async (root) => {
		const ticket = { project, draft: { property: "tenant.test", id: "0a" }, account: "demo", type: story };
		const rest = { title: "Berth", description, epic: null, sprint: null, fields: [] };
		return (await root.get(Jira, {})).create({ ...ticket, ...rest }, root);
	}, context);
	assert(made.kind === "done");
	const board = await ctx.get(OneBoard, { board: "1" });
	const now = await until(board.now, (one) => one.kind === "board", within("the board", ctx));
	assert(now.kind === "board");
	const { columns, sprint } = now.board;
	const fresh = { draft: "0b", project, column: columns[0]?.id ?? "", type: story, summary: "Berth at sea" };
	const rest = { description, fields: [], epic: null, sprint: sprint?.id ?? null };
	assert.deepEqual(await board.create({ ...fresh, ...rest }, ctx), { kind: "done" });
	const after = board.now.value;
	const other = after.kind === "board" && after.board.tickets.find(({ summary }) => summary === "Berth at sea");
	assert(other);
	return Promise.all(
		[made.key, other.key].map(async (key) => {
			const ticket = await ctx.get(OneTicket, { board: "1", key });
			const one = await until(ticket.now, ({ kind }) => kind === "ticket", within("the ticket", ctx));
			assert(one.kind === "ticket");
			return one.details.description.map((block) =>
				"spans" in block ? block.spans.map((span) => span.text).join("") : block.kind,
			);
		}),
	);
}

describe("the text of a new ticket", () => {
	/** Puts a text of this test in the place of the one for a story. */
	const writeTemplate = async (ctx: Ctx<PiRoamPrincipal>) => {
		const { settings } = await settingsIn(ctx);
		const text = "## Alpha\n[Fill alpha]\n\n## Beta\n- [Fill beta]";
		assert.equal(await settings.write({ name: "story", text, revision: 0 }, ctx), "saved");
	};

	it("goes to Jira without the hints and the empty parts of the template", () =>
		asOwner(async (ctx) => {
			await writeTemplate(ctx);
			// The person filled one part, and has brackets of their own.
			const lines = await linesOfBoth(ctx, "## Alpha\nThe berth.\n[See the drawing]\n\n## Beta\n- [Fill beta]");
			const kept = ["Alpha", "The berth.", "[See the drawing]"];
			// The page of the board takes the hints out by itself: what it showed goes as it is.
			assert.deepEqual(lines, [kept, [...kept, "Beta", "[Fill beta]"]]);
		}));

	it("keeps a heading of the person without text, and a line in a block of code that looks like a hint", () =>
		asOwner(async (ctx) => {
			await writeTemplate(ctx);
			const code = "```\n[Fill beta]\n```";
			// Two empty lines do not end the code of a list.
			const inList = "- ```\n  key\n\n\n  [Fill beta]\n  ```";
			const text = `## Alpha\n[Fill alpha]\n\n## Mine\n\n## Beta\n${code}\n\n${inList}`;
			const [lines = []] = await linesOfBoth(ctx, text);
			// The marks of the code and its place in the list are not the person's words.
			const words = lines.map((line) => line.trim()).filter((line) => line !== "```");
			assert.deepEqual(words, ["Mine", "Beta", "[Fill beta]", "key", "[Fill beta]"]);
		}));
});
