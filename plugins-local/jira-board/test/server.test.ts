// The server with the demo: owners only.

import assert from "node:assert/strict";
import { cp, mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import {
	BACKGROUND_CONTEXT as context,
	isChordError,
	type PiRoamPrincipal,
	until,
	Workspace,
} from "@earendil-works/pi-roam/v1";
import { Things } from "@earendil-works/pi-roam/v1/server";
import { ids, owner, person, type TestServer, testServer, within } from "@earendil-works/pi-roam/v1/testing";
import { Boards, OneBoard, OneTicket } from "../own.ts";

const ROOT = fileURLToPath(new URL("../", import.meta.url));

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
	server = await testServer({ plugins: [plugin], bases: "installed", admin: { folder: admin } }, context);
});

afterEach(async () => {
	await server.close(context);
	await rm(folder, { recursive: true, force: true });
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
				assert.deepEqual(await board.edit({ key: "TIDE-11", edit }, ctx), { kind: "done" });
			},
			context,
			{ principal: await owner(server, context) },
		);
	});

	it("cannot open the session of a ticket, also with a role at Pi", async () => {
		const pi = await server.host.root(async (ctx) => (await ctx.get(Things, {})).pi({}, ctx), context);
		const leo = await person(server, { name: "Leo", in: [pi], role: "editor" }, context);
		const { session } = await server.host.root(
			async (ctx) => (await ctx.get(OneTicket, { board: "1", key: "TIDE-11" })).start(ctx),
			context,
			{ principal: await owner(server, context) },
		);
		await assert.rejects(
			server.host.root((ctx) => ctx.get(Workspace, { workspace: session }), context, { principal: leo }),
			(error: unknown) => isChordError(error) && error.code === "forbidden",
		);
	});
});
