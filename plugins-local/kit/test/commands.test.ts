// The command rules on a real server with a real session worker, whose model calls bash and the terminal tools: a refused
// command does not run, and no command runs while the rule file is missing or broken.

import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, describe, it } from "node:test";
import {
	type Ctx,
	BACKGROUND_CONTEXT as context,
	type FolderPath,
	idOf,
	type PiRoamPrincipal,
	type SessionId,
	sessionOf,
	ThingsList,
	until,
	uuidv7,
	type WorkspaceId,
	withTicks,
} from "@earendil-works/pi-roam/v1";
import { Project } from "@earendil-works/pi-roam/v1/coding";
import { makeWorkspace, Things } from "@earendil-works/pi-roam/v1/server";
import { AgentConversation, AgentKind, SessionWorkspace } from "@earendil-works/pi-roam/v1/sessions";
import {
	callAnswer,
	ids,
	owner,
	type PagePerson,
	person,
	TEST_MODEL_PROVIDER,
	type TestServer,
	testModelProvider,
	testServer,
	within,
} from "@earendil-works/pi-roam/v1/testing";
import type { ConversationView, EntryRecord } from "@earendil-works/pi-roam/v1/web";
import { PRIVATE, pluginCopy, put, RULE_FILE, standInSource, take } from "./stand-in-source.ts";

let server: TestServer;
let source: string;
let folder: FolderPath;
let me: PagePerson;
let home: WorkspaceId;

before(async () => {
	source = await mkdtemp(join(tmpdir(), "kit-source-"));
	folder = ids.folder(await mkdtemp(join(tmpdir(), "kit-work-")));
	await standInSource(source);
	const plugin = await pluginCopy(source);
	server = await testServer({ plugins: [plugin, TEST_MODEL_PROVIDER] }, context);
	await configure({ source });
	me = await owner(server, context);
	home = await server.host.root(async (ctx) => {
		const things = await ctx.get(Things, {});
		const by = { kind: "person", person: me.person } as const;
		const workspace = await things.pi({}, ctx);
		return (await makeWorkspace(things, Project, { workspace, name: "Home", input: { folder }, by }, ctx)).workspace;
	}, context);
});

after(async () => {
	await server?.close(context);
	await rm(source, { recursive: true, force: true });
	await rm(folder, { recursive: true, force: true });
});

describe("a command", () => {
	it("runs when no rule refuses it", async () => {
		await toolResult("touch allowed.txt");
		assert.ok(existsSync(join(folder, "allowed.txt")));
	});

	it("does not run when a rule refuses it", async () => {
		assert.match(await toolResult("true; touch refused.txt"), new RegExp(`refuse this command: ${PRIVATE.reason}`));
		assert.equal(existsSync(join(folder, "refused.txt")), false);
	});

	it("does not run when a rule wants a question", async () => {
		assert.match(await toolResult("touch asked.txt"), /Ask first/);
		assert.equal(existsSync(join(folder, "asked.txt")), false);
	});

	it("does not run in a terminal either, also after a key or a control character on the same line", async () => {
		const typed = [
			["C-u", "touch refused-a.txt", "Enter"],
			["x", "BSpace", "touch refused-b.txt", "Enter"],
			["touch", "S-Space", "refused-c.txt", "End", "Enter"],
			["x\x15touch refused-d.txt\r"],
			["touch", "End", " refused-e.txt", "Enter"],
		];
		const code = `const said = [];
await tools.pi__terminals__tools__open({ name: "w" });
for (const keys of ${JSON.stringify(typed)}) {
	try { await tools.pi__terminals__tools__send({ window: "w", keys }); said.push("sent"); }
	catch (error) { said.push(String(error).includes("refuse this command") ? "refused" : String(error)); }
}
const keys = ["C-u", "touch typed.txt; echo made-$((40+2))", "Enter"];
await tools.pi__terminals__tools__send({ window: "w", keys, match: "made-42" });
await tools.pi__terminals__tools__close({ window: "w" });
return said;`;
		assert.match(
			await resultOf(callAnswer("codemode", { code })),
			/\["refused","refused","refused","refused","refused"\]/,
		);
		assert.ok(existsSync(join(folder, "typed.txt")));
		for (const each of "abcde") assert.equal(existsSync(join(folder, `refused-${each}.txt`)), false);
	});

	it("does not run in a session with a guest either, who gets no words of the rule", async () => {
		const said = await toolResult("touch refused.txt", "with a guest");
		assert.match(said, /refuse this command/);
		assert.doesNotMatch(said, new RegExp(PRIVATE.reason));
		assert.equal(existsSync(join(folder, "refused.txt")), false);
	});
});

describe("no command runs, and the agent is told why", () => {
	const broken: readonly (readonly [name: string, breaks: () => Promise<void>])[] = [
		["the rule file is missing", () => take(source, RULE_FILE)],
		["the rule file is broken", () => put(source, RULE_FILE, "export const COMMAND_RULES = {")],
		[
			"the rule file holds no rule",
			() => put(source, RULE_FILE, "export const COMMAND_RULES = {}, denyReason = () => {};"),
		],
		[
			"a rule has no reason",
			() => put(source, RULE_FILE, 'export const COMMAND_RULES = { a: { action: "deny" } }, denyReason = () => {};'),
		],
	];
	for (const [name, breaks] of broken)
		it(`while ${name}`, async () => {
			await breaks();
			try {
				assert.match(await toolResult("touch unjudged.txt"), /gave no answer, so the command did not run/);
				assert.equal(existsSync(join(folder, "unjudged.txt")), false);
			} finally {
				await put(source, RULE_FILE);
			}
		});

	it("while the config file names no source", async () => {
		await configure({});
		assert.match(await toolResult("touch unjudged.txt"), /no `source` is set/);
		assert.equal(existsSync(join(folder, "unjudged.txt")), false);
	});
});

/** Writes the plugin's config file; the server follows it. */
async function configure(value: object): Promise<void> {
	await writeFile(join(server.dataDir, "tenant.kit.json"), JSON.stringify(value), { mode: 0o600 });
}

/** What the model got for a call of bash with `command` in a new session. */
function toolResult(command: string, who?: "with a guest"): Promise<string> {
	return resultOf(callAnswer("bash", { command }), who);
}

/** What the model got for the tool call `call` in a new session. */
async function resultOf(call: ReturnType<typeof callAnswer>, who?: "with a guest"): Promise<string> {
	const script = [call, "Done."];
	const provider = await testModelProvider(server, { workspace: home, by: me, script }, context);
	const model = { provider, model: ids.model("faux-1"), thinking: "off" } as const;
	const session = await server.host.root(async (ctx) => {
		const things = await ctx.get(Things, {});
		const by = { kind: "person", person: me.person } as const;
		const input = { workspace: home, name: "Errands", input: { model }, by };
		return sessionOf((await makeWorkspace(things, SessionWorkspace, input, ctx)).workspace);
	}, context);
	if (who === "with a guest") await person(server, { name: "Leo", in: [session], role: "viewer" }, context);
	const client = await server.client(me, context);
	return client.root(async (ctx) => {
		const main = await mainOf(session, ctx);
		await withTicks(main, "send")!.submit({ parts: ["Go."], whenBusy: "steer", requestId: uuidv7() }, ctx);
		const { view } = withTicks(main, "read")!;
		const now = await until(view, (view) => answered(view as ConversationView | null), within("the answer", ctx));
		return lastToolResult(now as ConversationView);
	}, context);
}

async function mainOf(session: SessionId, ctx: Ctx<PiRoamPrincipal>) {
	const things = await ctx.get(ThingsList, { workspace: session, kind: AgentKind.name, from: "" });
	const [row] = (await until(things.list, (list) => list.rows.length > 0, within("the agent's row", ctx))).rows;
	const agent = await ctx.get(AgentKind.contract, { workspace: session, thing: idOf(AgentKind, row!)! });
	const main = (await until(agent.main, (key) => key !== null, within("the main conversation", ctx)))!;
	return ctx.get(AgentConversation, { session, conversation: main });
}

function answered(view: ConversationView | null): boolean {
	return (
		view?.entries.some((entry) => entry.kind === "pi.assistant" && textOf(entry, "assistant") === "Done.") ?? false
	);
}

function lastToolResult(view: ConversationView): string {
	const result = view.entries.filter((entry) => entry.kind === "pi.tool-result").at(-1);
	return result === undefined ? "" : textOf(result, "toolResult");
}

function textOf(entry: EntryRecord, role: "assistant" | "toolResult"): string {
	const message = entry.model?.[0];
	if (message?.role !== role) return "";
	return message.content.map((part) => (part.type === "text" ? part.text : "")).join("");
}
