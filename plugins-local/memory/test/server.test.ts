// The memories on a real server, against a stand-in for OpenViking: owners only, the key in no answer and no error, and
// no read that lets OpenViking run a tool.
import assert from "node:assert/strict";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import { inspect } from "node:util";
import {
	type Ctx,
	BACKGROUND_CONTEXT as context,
	isChordError,
	type PiRoamPrincipal,
	type Reference,
	until,
} from "@earendil-works/pi-roam/v1";
import { ids, owner, person, testPlugin, within } from "@earendil-works/pi-roam/v1/testing";
import { Memories } from "../own.ts";
import { PATH, standInOpenViking, TEXT } from "./stand-in-openviking.ts";

const ROOT = fileURLToPath(new URL("../", import.meta.url));
const KEY = "key-that-must-not-show";

let folder: string;
let openViking: Awaited<ReturnType<typeof standInOpenViking>>;
let host: Awaited<ReturnType<typeof testPlugin>>;
let before: NodeJS.ProcessEnv;

beforeEach(async () => {
	folder = await mkdtemp(join(tmpdir(), "memory-"));
	openViking = await standInOpenViking(KEY);
	// The plugin finds the stand-in alone: never the server and the key of who runs the test.
	before = { ...process.env };
	for (const name of Object.keys(process.env)) if (name.startsWith("OPENVIKING_")) delete process.env[name];
	process.env.OPENVIKING_CLI_CONFIG_FILE = join(folder, "ovcli.conf");
	await configure(openViking.url);
	host = await testPlugin(ROOT, { kind: "server" }, context);
});

afterEach(async () => {
	await host?.close(context);
	await openViking.stop();
	await rm(folder, { recursive: true, force: true });
	process.env = before;
});

const configure = (url: string, key = KEY) =>
	writeFile(join(folder, "ovcli.conf"), JSON.stringify({ url, api_key: key }));

/** Runs `body` with the memories, held as `principal`. */
const holding = <T>(
	principal: PiRoamPrincipal,
	body: (memories: Reference<typeof Memories>, ctx: Ctx<PiRoamPrincipal>) => Promise<T>,
) => host.host.root(async (ctx) => await body(await ctx.get(Memories, {}), ctx), context, { principal });

describe("who may read the memories", () => {
	it("is no other person and no session's agent, and nothing is asked for them", async () => {
		const others: PiRoamPrincipal[] = [
			await person(host, { name: "Leo" }, context),
			{ kind: "worker", session: ids.session("s1") },
		];
		for (const principal of others)
			await assert.rejects(
				holding(principal, async () => {}),
				(error) => isChordError(error) && error.code === "forbidden",
			);
		assert.deepEqual(openViking.asked, []);
	});
});

describe("opening a memory", () => {
	it("sends a line limit, so that OpenViking runs no tool that the text names", async () => {
		const me = await owner(host, context);
		await holding(me, async (memories, ctx) => {
			assert.equal((await memories.open({ path: PATH }, ctx)).text, TEXT);
			assert.ok(openViking.asked.includes("GET /api/v1/content/read"));
			assert.equal(openViking.toolRuns, 0);
		});
	});
});

describe("the key", () => {
	it("goes to the server and is in no answer and no error", async () => {
		const me = await owner(host, context);
		await holding(me, async (memories, ctx) => {
			await memories.begin(ctx);
			await until(memories.catalogue, ({ kind }) => kind === "read", within("the catalogue", ctx));
			await until(memories.server, ({ at }) => at !== null, within("the server", ctx));
			const calls = [
				() => memories.rows({ project: null, kind: null, from: 0 }, ctx),
				() => memories.open({ path: PATH }, ctx),
				() => memories.search({ text: "password", by: "meaning" }, ctx),
				() => memories.search({ text: "password", by: "text" }, ctx),
			];
			/** All that a page gets now: the state, and what each call answers or how it fails. */
			const all = async () => {
				await memories.refresh(ctx);
				const answers = await Promise.allSettled(calls.map((call) => call()));
				const said = inspect([memories.catalogue.value, memories.server.value, answers], { depth: null });
				assert.ok(!said.includes(KEY), said);
				return answers.map(({ status }) => status);
			};
			assert.deepEqual(await all(), ["fulfilled", "fulfilled", "fulfilled", "fulfilled"]);
			assert.equal((await memories.open({ path: PATH }, ctx)).text, TEXT, "a privacy reference stays a reference");
			assert.deepEqual(openViking.unsigned, []);

			// The rows come from the last catalogue; the reads and the searches fail.
			const failed = ["fulfilled", "rejected", "rejected", "rejected"];
			for (const mode of ["refuses", "breaks", "no-json", "redirects"] as const) {
				openViking.mode = mode;
				assert.deepEqual(await all(), failed, mode);
			}
			// `fetch` names a header's value in its own error when the value can't be sent.
			await configure(openViking.url, `${KEY}\nx`);
			assert.deepEqual(await all(), failed, "a key that is no header");
			await writeFile(join(folder, "ovcli.conf"), `{ "api_key": "${KEY}" oops`);
			assert.deepEqual(await all(), failed, "a broken file");
			await configure("http://127.0.0.1:1");
			assert.deepEqual(await all(), failed, "no server");
		});
	});
});
