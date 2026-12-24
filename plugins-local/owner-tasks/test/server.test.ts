// The server against a stand-in producer, a stand-in push service and no hc: owners only, no answer for what the owner
// did not see, and one notice for one task.
import assert from "node:assert/strict";
import { createECDH, randomBytes } from "node:crypto";
import { cp, mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, afterEach, before, beforeEach, describe, it, mock } from "node:test";
import { fileURLToPath } from "node:url";
import {
	BACKGROUND_CONTEXT as context,
	isChordError,
	type PiRoamPrincipal,
	sleep,
	until,
} from "@earendil-works/pi-roam/v1";
import { SignIns } from "@earendil-works/pi-roam/v1/server/sign-in";
import { ids, owner, person, type TestServer, testServer, within } from "@earendil-works/pi-roam/v1/testing";
import { type Coordinator, Notices, type Overview, OwnerTasks, type Press } from "../own.ts";
import { standInProducer } from "./stand-in-producer.ts";

const ROOT = fileURLToPath(new URL("../", import.meta.url));

const MERGE = { label: "A", text: "Merge the branch", choices: ["Merge it", "Leave it"] };

let folder: string;
let producer: Awaited<ReturnType<typeof standInProducer>>;
let server: TestServer;
let boss: PiRoamPrincipal;
/** The pushes that went out, by the address of their device. */
const pushed: string[] = [];
const hcSocket = process.env.HC_SOCKET;

before(async () => {
	folder = await mkdtemp(join(tmpdir(), "owner-tasks-"));
	// No real core, and below no real producer: the plugin's usual places are the owner's own.
	process.env.HC_SOCKET = join(folder, "no-core.sock");
	producer = await standInProducer();
	const admin = join(folder, "admin");
	await mkdir(admin);
	await writeFile(join(admin, "tenant.owner-tasks.json"), JSON.stringify({ producers: [{ url: producer.url }] }));
	// A real server for its sign-ins. It loads no plugin that has the server's own packages inside (`node_modules`).
	const plugin = join(folder, "owner-tasks");
	await cp(ROOT, plugin, { recursive: true, filter: (from) => !/\/(?:node_modules|test)$/.test(from) });
	server = await testServer({ plugins: [plugin], bases: "installed", admin: { folder: admin } }, context);
	boss = await signedIn();
});

after(async () => {
	await server.close(context);
	producer.stop();
	await rm(folder, { recursive: true, force: true });
	if (hcSocket === undefined) delete process.env.HC_SOCKET;
	else process.env.HC_SOCKET = hcSocket;
});

beforeEach(() => {
	const real = globalThis.fetch;
	mock.method(globalThis, "fetch", async (to: string | URL | Request, init?: RequestInit) => {
		if (!String(to).startsWith("https://fcm.googleapis.com/")) return real(to, init);
		pushed.push(String(to));
		return new Response(null, { status: 201 });
	});
	producer.draw("t1", "Space", "1", [MERGE]);
});

afterEach(() => mock.restoreAll());

/** The owner with a real sign-in, as a page has it. */
async function signedIn(): Promise<PiRoamPrincipal> {
	const who = await owner(server, context);
	if (who.kind !== "person") throw new Error("an owner that is no person");
	const { signIn } = await server.host.root(
		async (ctx) =>
			(await ctx.get(SignIns, {})).issue(
				{
					person: who.person,
					name: who.name,
					provider: "test",
					subject: who.person,
					label: "test",
					kind: "browser",
				},
				ctx,
			),
		context,
	);
	return { ...who, signIn };
}

/** The coordinator `t1` once `test` holds, and the presses on it, as the owner. */
const asOwner = (
	body: (
		shown: (what: string, test: (t1: Coordinator | undefined) => boolean) => Promise<Coordinator | undefined>,
		press: (press: Press) => Promise<unknown>,
	) => Promise<void>,
) =>
	server.host.root(
		async (ctx) => {
			const tasks = await ctx.get(OwnerTasks, {});
			const t1 = (now: Overview) =>
				now.kind === "list" ? now.coordinators.find(({ address }) => address === "t1") : undefined;
			await body(
				async (what, test) => t1(await until(tasks.overview, (now) => test(t1(now)), within(what, ctx))),
				(press) => tasks.press(press, ctx),
			);
		},
		context,
		{ principal: boss },
	);

const forbidden = (error: unknown) => isChordError(error) && error.code === "forbidden";

describe("a person who is not an owner", () => {
	it("gets no task and no notices, and neither does a session's agent", async () => {
		await asOwner(async (shown) => {
			const t1 = await shown("the task", (now) => now?.tasks.length === 1);
			assert.deepEqual(
				t1?.tasks.map(({ text, lines, choices }) => [text, lines, choices.map((choice) => choice.text)]),
				[["Merge the branch", ["https://example.com/A"], ["Merge it", "Leave it"]]],
			);
		});
		const others: PiRoamPrincipal[] = [
			await person(server, { name: "Leo" }, context),
			{ kind: "worker", session: ids.session("s1") },
		];
		for (const principal of others)
			for (const type of [OwnerTasks, Notices])
				await assert.rejects(
					server.host.root((ctx) => ctx.get(type, {}), context, { principal }),
					forbidden,
				);
	});
});

describe("an answer", () => {
	it("is refused, and not sent, when its task changed or is gone", async () => {
		await asOwner(async (shown, press) => {
			const t1 = await shown("the task", (now) => now?.revision === "1");
			const [task] = t1?.tasks ?? [];
			assert.ok(task);
			const answer: Press = {
				kind: "choose",
				address: "t1",
				revision: "1",
				key: task.key,
				choice: "A0",
				text: "Merge it",
			};
			const why = (text: string) => (error: unknown) => error instanceof Error && error.message.includes(text);

			producer.draw("t1", "Space", "2", [{ ...MERGE, choices: ["Delete it", "Leave it"] }]);
			await shown("the new report", (now) => now?.revision === "2");
			await assert.rejects(press(answer), why("changed"));
			// Also when the page has the new report and the words of the choice are the old ones.
			await assert.rejects(press({ ...answer, revision: "2" }), why("changed"));

			producer.draw("t1", "Space", "3", [{ label: "A", text: "Pay the bill", choices: ["Merge it"] }]);
			await shown("another task", (now) => now?.revision === "3");
			await assert.rejects(press({ ...answer, revision: "3" }), why("changed"));

			producer.drop("t1");
			await shown("no task", (now) => now === undefined);
			await assert.rejects(press(answer), why("gone"));
			assert.deepEqual(producer.clicks, []);
		});
	});

	it("is not done when a new report overtakes it", async () => {
		await asOwner(async (shown, press) => {
			const t1 = await shown("the task", (now) => now?.revision === "1");
			const [task] = t1?.tasks ?? [];
			assert.ok(task);
			const pressed = press({
				kind: "own",
				address: "t1",
				revision: "1",
				key: task.key,
				text: "Merge it on Monday",
			});
			// The producer has the click, and draws the same task in a new report without the answer.
			const refused = assert.rejects(
				pressed,
				(error: unknown) => error instanceof Error && error.message.includes("changed"),
			);
			const inTime = within("the click", context);
			while (producer.clicks.length === 0) await sleep(10, inTime);
			producer.draw("t1", "Space", "2", [MERGE]);
			await refused;
			assert.equal(producer.clicks.length, 1, "it is not sent again");
		});
	});
});

describe("one task", () => {
	it("gives one notice, also in a newer report and after a lost link", async () => {
		const curve = createECDH("prime256v1");
		const keys = { p256dh: curve.generateKeys("base64url"), auth: randomBytes(16).toString("base64url") };
		const set = (endpoint: string, tasks: boolean) =>
			server.host.root(
				async (ctx) =>
					(await ctx.get(Notices, {})).set({ endpoint, wants: { tasks, blocked: true, done: "off" }, keys }, ctx),
				context,
				{ principal: boss },
			);
		const device = "https://fcm.googleapis.com/fcm/send/one";
		await set(device, true);
		// A device whose switch for tasks is off.
		await set("https://fcm.googleapis.com/fcm/send/two", false);
		const pay = { label: "B", text: "Pay the bill now", choices: [] };
		await asOwner(async (shown) => {
			await shown("the task of before", (now) => now?.tasks.length === 1);
			assert.deepEqual(pushed, [], "a task that was seen before gives none");
			producer.draw("t1", "Space", "4", [MERGE, pay]);
			await shown("both tasks", (now) => now?.tasks.length === 2);
			// The same question with another letter in a newer report.
			producer.draw("t1", "Space", "5", [{ ...pay, label: "A" }]);
			await shown("the newer report", (now) => now?.revision === "5");
			producer.cut();
			await shown("the lost link", (now) => now === undefined);
			await shown("the task again", (now) => now?.revision === "5");
			// A second notice would be on its way now.
			await sleep(500, context);
			assert.deepEqual(pushed, [device]);
		});
	});
});
