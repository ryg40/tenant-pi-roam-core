// Who gets the owner's parts: the prompt and the tools of a session that only the owner can open, and of the same
// session once a person who is no owner has a role there or elsewhere in the Pi; and that no answer holds the memory's key.
// Not here: a group and the agents of another session.

import assert from "node:assert/strict";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, it } from "node:test";
import { BACKGROUND_CONTEXT as context, isChordError, type PiRoamPrincipal, until } from "@earendil-works/pi-roam/v1";
import { Project } from "@earendil-works/pi-roam/v1/coding";
import { fauxAssistantMessage, makeWorkspace, Things } from "@earendil-works/pi-roam/v1/server";
import {
	ids,
	owner,
	person,
	TEST_MODEL_PROVIDER,
	type TestHarness,
	type TestServer,
	testHarness,
	testServer,
	within,
} from "@earendil-works/pi-roam/v1/testing";
import { KitSession, KitSources } from "../own.ts";
import { PRIVATE, pluginCopy, standInSource } from "./stand-in-source.ts";

let server: TestServer;
let agent: TestHarness;
let source: string;

beforeEach(async () => {
	source = await mkdtemp(join(tmpdir(), "kit-source-"));
	await standInSource(source);
	const plugin = await pluginCopy(source);
	server = await testServer({ plugins: [plugin, TEST_MODEL_PROVIDER] }, context);
	await writeFile(join(server.dataDir, "tenant.kit.json"), JSON.stringify({ source }), { mode: 0o600 });
	agent = await testHarness(server, { plugins: [plugin] }, context);
});

afterEach(async () => {
	await agent?.close(context);
	await server?.close(context);
	await rm(source, { recursive: true, force: true });
});

/** The whole prompt of the session's next request. */
async function prompt(): Promise<string> {
	agent.respond([fauxAssistantMessage("Done.")]);
	await agent.ask("Go.", context);
	return [...agent.sections().values()].join("\n");
}

/** Runs `body` with the session's object, held as `principal`. */
const asWorker = <T>(body: Parameters<typeof server.host.root<T>>[0], principal: PiRoamPrincipal = worker()) =>
	server.host.root(body, context, { principal });
const worker = (): PiRoamPrincipal => ({ kind: "worker", session: agent.session });

/** What the session's worker gets from each private member of the object. */
const members = () =>
	asWorker(async (ctx) => {
		const kit = await ctx.get(KitSession, { session: agent.session });
		await until(kit.owners, (owners) => !owners, within("the guest", ctx));
		const forbidden = (error: unknown) => isChordError(error) && error.code === "forbidden";
		await assert.rejects(kit.searchMemory({ query: "x" }, ctx), forbidden);
		await assert.rejects(kit.readMemory({ uri: "viking://user/x/memories/a.md" }, ctx), forbidden);
		return Promise.all((["language", "report", "skills"] as const).map((part) => kit.text({ part }, ctx)));
	});

describe("a session that only the owner can open", () => {
	it("gets the language rules, the report form, the skills for the model and the memory tools", async () => {
		const text = await prompt();
		assert.match(text, new RegExp(PRIVATE.language));
		assert.match(text, /REPORT\.md/);
		assert.match(text, new RegExp(PRIVATE.skill));
		assert.doesNotMatch(text, new RegExp(PRIVATE.hidden));
		assert.match(text, /tenant__kit__tools/);
	});

	it("gets no key and no private value from the memory, also not from an error", async () => {
		const said = await asWorker(async (ctx) => {
			const kit = await ctx.get(KitSession, { session: agent.session });
			await until(kit.owners, (owners) => owners, within("the owner", ctx));
			const { notes } = await kit.searchMemory({ query: "x" }, ctx);
			const note = await kit.readMemory({ uri: "viking://user/x/memories/a.md" }, ctx);
			const wrong = await kit
				.readMemory({ uri: "viking://user/x/wrong" }, ctx)
				.catch((error: unknown) => String(error));
			const secret = await kit
				.readMemory({ uri: "viking://user/x/privacy/b" }, ctx)
				.catch((error: unknown) => String(error));
			return { notes, note, wrong, secret };
		});
		assert.equal(said.notes.length, 1);
		assert.match(said.note.text, new RegExp(PRIVATE.note));
		assert.match(String(said.wrong), /status 500/);
		assert.match(String(said.secret), /no note that agents may read/);
		assert.doesNotMatch(JSON.stringify([said, await prompt()]), new RegExp(PRIVATE.key));
	});
});

describe("a session that others can reach gets no private text and no memory tool", () => {
	const reach = {
		"a person with a role there": () =>
			person(server, { name: "Leo", in: [agent.workspace], role: "viewer" }, context),
		"a person with a role elsewhere, whose agents can write to it": async () => {
			const by = { kind: "person", person: (await owner(server, context)).person } as const;
			const { workspace } = await server.host.root(async (ctx) => {
				const things = await ctx.get(Things, {});
				const input = {
					workspace: await things.pi({}, ctx),
					name: "Other",
					input: { folder: ids.folder(source) },
					by,
				};
				return makeWorkspace(things, Project, input, ctx);
			}, context);
			await person(server, { name: "Leo", in: [workspace], role: "viewer" }, context);
		},
	};
	for (const [who, shares] of Object.entries(reach))
		it(who, async () => {
			await shares();
			assert.deepEqual(await members(), ["", "", ""]);
			const text = await prompt();
			for (const word of [PRIVATE.language, PRIVATE.skill, "REPORT.md", source, "tenant__kit__tools"])
				assert.ok(!text.includes(word), `the prompt holds: ${word}`);
		});

	it("and answers nobody but the session's own worker, and its state only an owner", async () => {
		const leo = await person(server, { name: "Leo", in: [agent.workspace], role: "admin" }, context);
		const forbidden = (error: unknown) => isChordError(error) && error.code === "forbidden";
		for (const principal of [leo, { kind: "worker", session: ids.session("s1") }] as PiRoamPrincipal[]) {
			await assert.rejects(
				asWorker(async (ctx) => void (await ctx.get(KitSession, { session: agent.session })), principal),
				forbidden,
			);
			await assert.rejects(
				asWorker(async (ctx) => void (await ctx.get(KitSources, {})), principal),
				forbidden,
			);
		}
	});
});
