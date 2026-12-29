// Focused HTTP and real-store tests: sign-out during holds and gated slow body, limits and malformed inputs, 50-question pinning and prune, and agent reload.

import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { cp, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { request as httpRequest } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import {
	ChordError,
	type Context,
	type Ctx,
	BACKGROUND_CONTEXT as context,
	createHost,
	defineFacet,
	type EpochMs,
	type Host,
	openStore,
	type PersonId,
	type PiRoamPrincipal,
	type RefState,
	Server,
	type SignInId,
	sqliteBackend,
	withAbortSignal,
} from "@earendil-works/pi-roam/v1";
import { callerKey, openNodeSqliteDatabase } from "@earendil-works/pi-roam/v1/server";
import { SignIns } from "@earendil-works/pi-roam/v1/server/sign-in";
import { owner, person, type TestServer, testServer } from "@earendil-works/pi-roam/v1/testing";
import { type AgentsSnapshot, agentStripOf, followHcAgents, windowMetaOf } from "../agents.ts";
import { DEFAULT_TIMINGS, type DeliveryHost, runQuestionLoop } from "../delivery.ts";
import type { DeskStore } from "../desk.ts";
import { type HcAgent, HcAgentsFollowed, type HcOverview, type HcWindowOverview } from "../joints.ts";
import { DESK_ROUTE, PRESS_ROUTE } from "../routes.ts";
import type { Source } from "../source.ts";
import { Store, type StoredPress, serveStore } from "../store.ts";
import {
	AGENTS_MAX,
	type Answer,
	type DeskWord,
	ENDED_MAX,
	isFinalState,
	PRESS_BODY_MAX,
	type PressWord,
	QUESTIONS_MAX,
	type SourceQuestion,
	WIRE_VERSION,
} from "../wire.ts";
import {
	CLOCK_KEY,
	DEFAULT_PARTS,
	FakeClock,
	RECOMMENDED_PARTS,
	STAND_IN_KEY,
	standInFiles,
	TestAgentSource,
	TWO_PARTS,
} from "./stand-in.ts";

const ROOT = fileURLToPath(new URL("../", import.meta.url));
const POST_BODY_GATE_KEY = "__phoneDeskPostEntered";
type IssuedSignIn = { readonly person: PersonId; readonly signIn: SignInId; readonly token: string };

async function preparePlugin(dir: string): Promise<string> {
	const pluginDir = join(dir, "phone-desk");
	await cp(ROOT, pluginDir, { recursive: true, filter: (from) => !/\/(?:node_modules|test)$/.test(from) });
	for (const [name, content] of Object.entries(standInFiles())) await writeFile(join(pluginDir, name), content);
	// Gate the server body read deterministically so slow-body revocation tests prove the first `verifyOwner` already passed.
	const routesPath = join(pluginDir, "routes.ts");
	const routes = await readFile(routesPath, "utf8");
	const patched = routes.replace(
		"raw = await request.json(PRESS_BODY_MAX);",
		`globalThis[${JSON.stringify(POST_BODY_GATE_KEY)}]?.(); raw = await request.json(PRESS_BODY_MAX);`,
	);
	assert.notEqual(patched, routes, "expected POST body read line in routes.ts");
	await writeFile(routesPath, patched);
	return pluginDir;
}

async function issueToken(
	server: TestServer,
	who: { readonly person: PersonId; readonly name: string },
	label = "phone",
): Promise<IssuedSignIn> {
	const issued = await server.host.root(
		async (ctx) =>
			(await ctx.get(SignIns, {})).issue(
				{ person: who.person, name: who.name, provider: "test", subject: who.person, label, kind: "device" },
				ctx,
			),
		context,
	);
	return { person: who.person, signIn: issued.signIn, token: issued.token };
}

async function issueOwnerToken(server: TestServer, label = "owner-phone"): Promise<IssuedSignIn> {
	const boss = await owner(server, context);
	if (boss.kind !== "person") throw new Error("owner is not a person");
	return issueToken(server, boss, label);
}

async function revokeToken(server: TestServer, issued: IssuedSignIn): Promise<void> {
	await server.host.root(
		async (ctx) => (await ctx.get(SignIns, {})).revoke({ person: issued.person, signIn: issued.signIn }, ctx),
		context,
	);
}

async function getDesk(
	server: TestServer,
	token: string,
	since = "",
	hold = 0,
): Promise<{ readonly status: number; readonly body: DeskWord | null }> {
	const res = await fetch(
		`http://127.0.0.1:${server.port}${DESK_ROUTE}?since=${encodeURIComponent(since)}&hold=${hold}`,
		{
			headers: { authorization: `Bearer ${token}` },
		},
	);
	const body = (res.headers.get("content-type") ?? "").startsWith("application/json")
		? ((await res.json()) as DeskWord)
		: null;
	if (body === null) await res.arrayBuffer();
	return { status: res.status, body };
}

async function postPress(
	server: TestServer,
	token: string,
	payload: unknown,
): Promise<{ readonly status: number; readonly body: PressWord | Record<string, unknown> | null }> {
	const res = await fetch(`http://127.0.0.1:${server.port}${PRESS_ROUTE}`, {
		method: "POST",
		headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
		body: typeof payload === "string" ? payload : JSON.stringify(payload),
	});
	const body = (res.headers.get("content-type") ?? "").startsWith("application/json")
		? ((await res.json()) as PressWord | Record<string, unknown>)
		: null;
	if (body === null) await res.arrayBuffer();
	return { status: res.status, body };
}

/** Streams a chunked `POST /press` and runs `midStream` ONLY after the server's first `verifyOwner` has passed and body reading has begun. */
function streamGatedPost(
	server: TestServer,
	token: string,
	firstChunk: string,
	restChunk: string,
	midStream: () => Promise<void>,
): Promise<{ readonly status: number; readonly text: string }> {
	const entered = Promise.withResolvers<void>();
	(globalThis as Record<string, unknown>)[POST_BODY_GATE_KEY] = () => entered.resolve();
	return new Promise((resolve, reject) => {
		const req = httpRequest(
			{
				hostname: "127.0.0.1",
				port: server.port,
				path: PRESS_ROUTE,
				method: "POST",
				headers: {
					authorization: `Bearer ${token}`,
					"content-type": "application/json",
					"transfer-encoding": "chunked",
				},
			},
			(res) => {
				const chunks: Buffer[] = [];
				res.on("data", (chunk: Buffer) => chunks.push(chunk));
				res.on("end", () => resolve({ status: res.statusCode ?? 0, text: Buffer.concat(chunks).toString("utf8") }));
			},
		);
		req.on("error", reject);
		req.write(firstChunk);
		void entered.promise
			.then(async () => {
				delete (globalThis as Record<string, unknown>)[POST_BODY_GATE_KEY];
				await midStream();
				req.write(restChunk);
				req.end();
			})
			.catch((err) => {
				delete (globalThis as Record<string, unknown>)[POST_BODY_GATE_KEY];
				req.destroy();
				reject(err);
			});
	});
}

async function waitDesk(
	server: TestServer,
	token: string,
	pred: (desk: DeskWord) => boolean,
	clock: FakeClock,
): Promise<DeskWord> {
	for (let i = 0; i < 60; i++) {
		const { status, body } = await getDesk(server, token, "", 0);
		assert.equal(status, 200);
		assert.ok(body !== null);
		if (pred(body)) return body;
		await clock.settle(6);
	}
	throw new Error("waitDesk did not satisfy predicate");
}

async function waitFinal(server: TestServer, token: string, pressId: string, clock: FakeClock): Promise<PressWord> {
	const desk = await waitDesk(
		server,
		token,
		(d) => d.presses.some((p) => p.press === pressId && isFinalState(p.state)),
		clock,
	);
	return desk.presses.find((p) => p.press === pressId)!;
}

const pickChoice = (q: SourceQuestion, idx = 0): readonly Answer[] =>
	q.parts.map((part) => ({ part: part.part, choices: [part.choices[idx]!.id], own: null }));
const newPressId = (): string => `p_${randomUUID()}`;
const setGlobals = (source: TestAgentSource, clock: FakeClock): void => {
	const g = globalThis as Record<string, unknown>;
	g[STAND_IN_KEY] = source;
	g[CLOCK_KEY] = clock;
};

describe("HTTP contract: sign-out gates, limits, malformed inputs, identities, and agent strip", () => {
	let folder: string;
	let server: TestServer;
	let clock: FakeClock;
	let source: TestAgentSource;
	let phoneA: IssuedSignIn;
	let phoneB: IssuedSignIn;
	let piName: string;

	before(async () => {
		folder = await mkdtemp(join(tmpdir(), "phone-desk-http-"));
		clock = new FakeClock();
		source = new TestAgentSource(() => clock.now());
		setGlobals(source, clock);
		server = await testServer({ plugins: [await preparePlugin(folder)], bases: "installed" }, context);
		phoneA = await issueOwnerToken(server, "phone-A");
		phoneB = await issueOwnerToken(server, "phone-B");
		piName = (await waitDesk(server, phoneA.token, (d) => d.state === "live", clock)).pi;
	});

	after(async () => {
		await server.close(context);
		await rm(folder, { recursive: true, force: true });
	});

	it("returns 401 when signed out during held GET /desk (eviction-gated 4-hold cap)", async () => {
		const doomed = await issueOwnerToken(server, "lost-hold");
		const snap = await waitDesk(server, doomed.token, (d) => d.state === "live", clock);
		const settled = [false, false, false, false, false];
		const holds = Array.from({ length: 5 }, (_, idx) =>
			getDesk(server, doomed.token, snap.cursor, 25).then((res) => {
				settled[idx] = true;
				return { idx, res };
			}),
		);
		const evicted = await Promise.race(holds);
		assert.equal(evicted.res.status, 200);
		assert.equal(settled.filter(Boolean).length, 1);

		await revokeToken(server, doomed);
		source.ask();
		const rest = await Promise.all(holds.filter((_, idx) => idx !== evicted.idx));
		for (const { res } of rest) {
			assert.equal(res.status, 401);
			assert.equal(res.body, null);
		}
	});

	it("returns 401 when signed out during a gated slow POST /press body (valid and malformed)", async () => {
		const doomedPost = await issueOwnerToken(server, "lost-post");
		const q = source.ask();
		await waitDesk(server, phoneA.token, (d) => d.questions.some((one) => one.q === q.q), clock);
		const pRev = newPressId();
		const validBody = JSON.stringify({
			v: 1,
			pi: piName,
			press: pRev,
			q: q.q,
			at: clock.now(),
			answers: pickChoice(q, 0),
		});

		const postRes = await streamGatedPost(server, doomedPost.token, validBody.slice(0, 20), validBody.slice(20), () =>
			revokeToken(server, doomedPost),
		);
		assert.equal(postRes.status, 401);
		assert.equal(source.deliveriesOf(q.q).length, 0);
		const persisted = await server.host.root(
			async (ctx) => (await ctx.get(Store, {})).getPress({ press: pRev }, ctx),
			context,
		);
		assert.equal(persisted, null);

		const doomedBad = await issueOwnerToken(server, "lost-bad");
		const badRes = await streamGatedPost(server, doomedBad.token, "{not", " json", () =>
			revokeToken(server, doomedBad),
		);
		assert.equal(badRes.status, 401);
	});

	it("rejects non-owners with 401 and malformed or >256 KiB presses with 400 v:1 (never 413)", async () => {
		const leo = await person(server, { name: "Leo" }, context);
		if (leo.kind !== "person") throw new Error("expected person");
		const leoToken = await issueToken(server, leo, "leo");
		assert.equal((await getDesk(server, leoToken.token, "", 0)).status, 401);
		assert.equal(
			(
				await postPress(server, leoToken.token, {
					v: 1,
					pi: piName,
					press: newPressId(),
					q: "q_1",
					at: 1,
					answers: [],
				})
			).status,
			401,
		);

		const malformed: readonly unknown[] = [
			"{bad json",
			{ v: 2, pi: piName, press: newPressId(), q: "q_1", at: 1, answers: [] },
			{ v: 1, pi: piName, press: "not-a-uuid", q: "q_1", at: 1, answers: [] },
			{ v: 1, pi: piName, press: newPressId(), q: "", at: 1, answers: [] },
			{
				v: 1,
				pi: piName,
				press: newPressId(),
				q: "q_1",
				at: 1,
				answers: Array.from({ length: 31 }, (_, i) => ({ part: `${i}`, choices: ["0"], own: null })),
			},
			{ v: 1, pi: piName, press: newPressId(), q: "q_1", at: 1, answers: [{ part: "0", choices: ["0"], own: 123 }] },
		];
		for (const bad of malformed) {
			const res = await postPress(server, phoneA.token, bad);
			assert.equal(res.status, 400);
			assert.equal((res.body as Record<string, unknown> | null)?.v, WIRE_VERSION);
		}

		const bigParts = Array.from({ length: 30 }, (_, i) => ({
			part: String(i),
			header: `P${i}`,
			text: `Q${i}`,
			many: false,
			own: true,
			need: true,
			picked: null,
			choices: [{ id: "0", label: "Ok", original: "Ok", text: "", recommended: true, risk: false }],
		}));
		const qCjk = source.ask({ parts: bigParts });
		await waitDesk(server, phoneA.token, (d) => d.questions.some((one) => one.q === qCjk.q), clock);
		const pCjk = newPressId();
		const cjkRes = await postPress(server, phoneA.token, {
			v: 1,
			pi: piName,
			press: pCjk,
			q: qCjk.q,
			at: clock.now(),
			answers: Array.from({ length: 30 }, (_, i) => ({ part: String(i), choices: [], own: "水".repeat(1000) })),
		});
		assert.equal(cjkRes.status, 200);
		assert.equal((await waitFinal(server, phoneA.token, pCjk, clock)).state, "arrived");

		const qPad = source.ask();
		await waitDesk(server, phoneA.token, (d) => d.questions.some((one) => one.q === qPad.q), clock);
		const baseExact = JSON.stringify({
			v: 1,
			pi: piName,
			press: newPressId(),
			q: qPad.q,
			at: clock.now(),
			answers: pickChoice(qPad, 0),
		});
		const exactJson = `${baseExact}${" ".repeat(PRESS_BODY_MAX - Buffer.byteLength(baseExact))}`;
		assert.equal((await postPress(server, phoneA.token, exactJson)).status, 200);

		const baseOver = JSON.stringify({
			v: 1,
			pi: piName,
			press: newPressId(),
			q: qPad.q,
			at: clock.now(),
			answers: pickChoice(qPad, 0),
		});
		const overJson = `${baseOver}${" ".repeat(PRESS_BODY_MAX + 1 - Buffer.byteLength(baseOver))}`;
		const overRes = await postPress(server, phoneA.token, overJson);
		assert.equal(overRes.status, 400);
		assert.equal((overRes.body as Record<string, unknown> | null)?.v, WIRE_VERSION);
	});

	it("handles name_used, idempotent replay, other_pi, unknown q, two-part, and original Recommended words", async () => {
		const qRec = source.ask({ parts: RECOMMENDED_PARTS });
		const snap = await waitDesk(server, phoneA.token, (d) => d.questions.some((one) => one.q === qRec.q), clock);
		const wireChoice = snap.questions.find((one) => one.q === qRec.q)!.parts[0]!.choices[0]!;
		assert.equal(wireChoice.label, "Tomatoes and beans");
		assert.equal("original" in wireChoice, false, "wire choice must not expose internal original field");

		const p1 = newPressId();
		const body = { v: 1, pi: piName, press: p1, q: qRec.q, at: clock.now(), answers: pickChoice(qRec, 0) };
		await postPress(server, phoneA.token, body);
		const f1 = await waitFinal(server, phoneA.token, p1, clock);
		assert.equal(f1.state, "arrived");
		assert.equal(f1.answer[0]?.words, "Tomatoes and beans (Recommended)");
		assert.equal(((await postPress(server, phoneA.token, body)).body as PressWord).state, "arrived");
		assert.equal(
			((await postPress(server, phoneA.token, { ...body, answers: pickChoice(qRec, 1) })).body as PressWord).why,
			"name_used",
		);

		// Second phone pressing same Recommended choice settles arrived (not already!) using persisted original words.
		const p2 = newPressId();
		await postPress(server, phoneB.token, {
			v: 1,
			pi: piName,
			press: p2,
			q: qRec.q,
			at: clock.now(),
			answers: pickChoice(qRec, 0),
		});
		assert.equal((await waitFinal(server, phoneB.token, p2, clock)).state, "arrived");

		// Unknown q -> refused gone; wrong pi on unknown q -> refused other_pi.
		const pUnk = newPressId();
		const unkWord = (
			await postPress(server, phoneA.token, {
				v: 1,
				pi: piName,
				press: pUnk,
				q: "q_never_shown_000000000000",
				at: clock.now(),
				answers: [{ part: "0", choices: ["0"], own: null }],
			})
		).body as PressWord;
		assert.equal(unkWord.state, "refused");
		assert.equal(unkWord.why, "gone");

		const pOtherPi = newPressId();
		await postPress(server, phoneA.token, {
			v: 1,
			pi: "pi_000000000000",
			press: pOtherPi,
			q: "q_other_pi_000000000000",
			at: clock.now(),
			answers: [{ part: "0", choices: ["0"], own: null }],
		});
		assert.equal((await waitFinal(server, phoneA.token, pOtherPi, clock)).why, "other_pi");

		// Multi-part: half refused bad_answer, full arrives with choice + own text.
		const qTwo = source.ask({ parts: TWO_PARTS });
		await waitDesk(server, phoneA.token, (d) => d.questions.some((one) => one.q === qTwo.q), clock);
		const pHalf = newPressId();
		await postPress(server, phoneA.token, {
			v: 1,
			pi: piName,
			press: pHalf,
			q: qTwo.q,
			at: clock.now(),
			answers: [{ part: "0", choices: ["0"], own: null }],
		});
		assert.equal((await waitFinal(server, phoneA.token, pHalf, clock)).why, "bad_answer");
		const pFull = newPressId();
		await postPress(server, phoneA.token, {
			v: 1,
			pi: piName,
			press: pFull,
			q: qTwo.q,
			at: clock.now(),
			answers: [
				{ part: "0", choices: [], own: "Long path" },
				{ part: "1", choices: ["0", "2"], own: "and rake" },
			],
		});
		const fFull = await waitFinal(server, phoneA.token, pFull, clock);
		assert.equal(fFull.state, "arrived");
		assert.deepEqual(fFull.answer, [
			{ part: "0", words: "Long path" },
			{ part: "1", words: "Tools A, Tools C, and rake" },
		]);
	});

	it("orders the agent strip capped at AGENTS_MAX, enriches role/space from hc-window, and handles reload", async () => {
		const groups = ["idle", "working", "done", "needs-you"] as const;
		const total = AGENTS_MAX + 40;
		const input: HcAgent[] = Array.from({ length: total }, (_, i) => ({
			address: `t${i}`,
			group: groups[i % 4]!,
			pinned: false,
			title: i === 0 ? "coordinator" : i % 5 === 0 ? "" : `agent-${i}`,
			program: "pi",
			space: "Space / workers",
			machine: "pi-box",
			folder: "",
			since: (1_700_000_000_000 + i) as EpochMs,
			turn: 1,
			quiet: false,
			commandr: false,
		}));
		// Prove first on a small list that t0 (named "coordinator" without hc role) is present and stays non-coordinator.
		const smallStrip = agentStripOf(input.slice(0, 4));
		const smallT0 = smallStrip.find((r) => r.address === "t0");
		assert.ok(smallT0 !== undefined, "t0 must be present in the small list");
		assert.equal("role" in smallT0, false, "terminal named coordinator without hc role must not get role");
		assert.equal("spaceId" in smallT0, false, "fallback without hc-window must omit spaceId");
		assert.equal("lead" in smallT0, false, "non-coordinator must omit lead");

		const strip = agentStripOf(input);
		assert.equal(strip.length, AGENTS_MAX);
		assert.equal(strip[0]?.group, "needs-you");
		assert.equal(strip[0]?.space, "Space / workers", "without an id the label goes out whole: the app cuts the tab");
		assert.equal("role" in strip[0]!, false, "empty role is omitted on the wire");
		assert.equal(
			strip.some((r) => r.address === "t0" && r.role === "coordinator"),
			false,
		);

		const idleCoordAddr = `t${total - 4}`; // group === "idle"
		const idleCommandrAddr = `t${total - 8}`; // group === "idle"
		const windowMeta = windowMetaOf({
			kind: "live",
			machines: [],
			spaces: [
				{
					id: "s1",
					kind: "space",
					name: "Renamed Space",
					machine: "pi-box",
					tabs: [
						{
							id: "tab1",
							name: "1",
							nodes: [
								{ within: null, kind: "row", share: 1, address: "", closed: false, front: false },
								{ within: 0, kind: "pane", share: 1, address: idleCoordAddr, closed: false, front: false },
								{ within: 0, kind: "pane", share: 1, address: "t0", closed: false, front: false },
							],
						},
					],
				},
			],
			terminals: [
				{
					address: idleCoordAddr,
					name: "lead",
					group: "idle",
					failed: false,
					pinned: false,
					title: "lead",
					program: "pi",
					role: "coordinator",
					folder: "",
					parent: "",
					created: 200,
					since: 1 as EpochMs,
					turn: 1,
				},
				{
					address: "t0",
					name: "coordinator",
					group: "idle",
					failed: false,
					pinned: false,
					title: "coordinator",
					program: "pi",
					role: "worker",
					folder: "",
					parent: "",
					created: 100,
					since: 1 as EpochMs,
					turn: 1,
				},
			],
			ended: [],
		});
		const withMeta = agentStripOf(
			input.map((a) => (a.address === idleCommandrAddr ? { ...a, commandr: true } : a)),
			windowMeta,
		);
		assert.equal(withMeta.length, AGENTS_MAX);
		assert.deepEqual(
			withMeta.filter((r) => r.commandr).map((r) => r.address),
			[idleCommandrAddr],
		);
		const coordRow = withMeta.find((r) => r.address === idleCoordAddr);
		assert.equal(coordRow?.role, "coordinator");
		assert.equal(coordRow?.space, "Renamed Space");
		assert.equal(coordRow?.spaceId, "s1");
		assert.equal(coordRow?.lead, true);

		// Two same-named spaces keep distinct spaceIds, "Garden / East" stays intact, and the newer working coordinator
		// leads even while an older coordinator in the same space waits (needs-you).
		const handoverAgents: HcAgent[] = [
			{
				address: "t1",
				group: "needs-you",
				pinned: false,
				title: "old-coord",
				program: "pi",
				space: "Garden / coordinator",
				machine: "pi-box",
				folder: "",
				since: 100 as EpochMs,
				turn: 1,
				quiet: false,
				commandr: false,
			},
			{
				address: "t2",
				group: "working",
				pinned: false,
				title: "new-coord",
				program: "pi",
				space: "Garden / coordinator",
				machine: "pi-box",
				folder: "",
				since: 200 as EpochMs,
				turn: 1,
				quiet: false,
				commandr: false,
			},
			{
				address: "t3",
				group: "idle",
				pinned: false,
				title: "second-garden",
				program: "pi",
				space: "Garden / coordinator",
				machine: "pi-box",
				folder: "",
				since: 300 as EpochMs,
				turn: 1,
				quiet: false,
				commandr: false,
			},
			{
				address: "t4",
				group: "working",
				pinned: false,
				title: "east",
				program: "pi",
				space: "Garden / East / workers",
				machine: "pi-box",
				folder: "",
				since: 400 as EpochMs,
				turn: 1,
				quiet: false,
				commandr: false,
			},
		];
		const handoverMeta = windowMetaOf({
			kind: "live",
			machines: [],
			spaces: [
				{
					id: "s1",
					kind: "space",
					name: "Garden",
					machine: "pi-box",
					tabs: [
						{
							id: "tab1",
							name: "coordinator",
							nodes: [
								{ within: null, kind: "row", share: 1, address: "", closed: false, front: false },
								{ within: 0, kind: "pane", share: 1, address: "t1", closed: false, front: false },
								{ within: 0, kind: "pane", share: 1, address: "t2", closed: false, front: false },
							],
						},
					],
				},
				{
					id: "s2",
					kind: "space",
					name: "Garden",
					machine: "pi-box",
					tabs: [
						{
							id: "tab2",
							name: "coordinator",
							nodes: [{ within: null, kind: "pane", share: 1, address: "t3", closed: false, front: false }],
						},
					],
				},
				{
					id: "s3",
					kind: "space",
					name: "Garden / East",
					machine: "pi-box",
					tabs: [
						{
							id: "tab3",
							name: "workers",
							nodes: [{ within: null, kind: "pane", share: 1, address: "t4", closed: false, front: false }],
						},
					],
				},
			],
			terminals: [
				{
					address: "t1",
					name: "old-coord",
					group: "needs-you",
					failed: false,
					pinned: false,
					title: "old-coord",
					program: "pi",
					role: "coordinator",
					folder: "",
					parent: "",
					created: 100,
					since: 100 as EpochMs,
					turn: 1,
				},
				{
					address: "t2",
					name: "new-coord",
					group: "working",
					failed: false,
					pinned: false,
					title: "new-coord",
					program: "pi",
					role: "coordinator",
					folder: "",
					parent: "t1",
					created: 200,
					since: 200 as EpochMs,
					turn: 1,
				},
				{
					address: "t3",
					name: "second-garden",
					group: "idle",
					failed: false,
					pinned: false,
					title: "second-garden",
					program: "pi",
					role: "coordinator",
					folder: "",
					parent: "",
					created: 150,
					since: 300 as EpochMs,
					turn: 1,
				},
				{
					address: "t4",
					name: "east",
					group: "working",
					failed: false,
					pinned: false,
					title: "east",
					program: "pi",
					role: "worker",
					folder: "",
					parent: "",
					created: 160,
					since: 400 as EpochMs,
					turn: 1,
				},
			],
			ended: [],
		});
		const handoverStrip = agentStripOf(handoverAgents, handoverMeta);
		assert.equal(handoverStrip[0]?.address, "t1", "flat wire order stays by group (needs-you first)");
		assert.equal(handoverStrip[0]?.lead, undefined, "older waiting coordinator must not lead");
		const newCoord = handoverStrip.find((r) => r.address === "t2");
		assert.equal(newCoord?.spaceId, "s1");
		assert.equal(newCoord?.lead, true, "newer working coordinator leads even while older waits");
		const secondGarden = handoverStrip.find((r) => r.address === "t3");
		assert.equal(secondGarden?.spaceId, "s2");
		assert.equal(secondGarden?.lead, true, "second same-named space keeps its own lead");
		const eastRow = handoverStrip.find((r) => r.address === "t4");
		assert.equal(eastRow?.spaceId, "s3");
		assert.equal(eastRow?.space, "Garden / East");

		// The chosen coordinator comes right after the waiting agents: it stays while there is room, and no other one leads
		// when there is none.
		const waitingAgents = (count: number): HcAgent[] =>
			Array.from({ length: count }, (_, i) => ({ ...handoverAgents[0]!, address: `w${i}` }));
		const idleAgents = waitingAgents(20).map((a, i): HcAgent => ({ ...a, address: `i${i}`, group: "idle" }));
		const leadsOf = (others: readonly HcAgent[]) => {
			const cut = agentStripOf([...idleAgents, ...others, ...handoverAgents], handoverMeta);
			assert.equal(cut.length, AGENTS_MAX);
			assert.ok(cut.some((r) => r.address === "t1" && r.lead === undefined));
			return cut.filter((r) => r.spaceId === "s1" && r.lead).map((r) => r.address);
		};
		assert.deepEqual(leadsOf(waitingAgents(AGENTS_MAX - 3)), ["t2"]);
		assert.deepEqual(leadsOf(waitingAgents(AGENTS_MAX - 1)), []);

		const states: AgentsSnapshot[] = [];
		let pushState: ((s: RefState) => Promise<void>) | undefined;
		let pushOverview: ((o: HcOverview) => Promise<void>) | undefined;
		let pushWinState: ((s: RefState) => Promise<void>) | undefined;
		let pushWinOverview: ((o: HcWindowOverview) => Promise<void>) | undefined;
		let watches = 0;
		const agentAbort = new AbortController();
		const fakeHost = {
			hold(contract: unknown) {
				if (contract !== HcAgentsFollowed) {
					const winRef = {
						state: {
							value: { kind: "loading" } as RefState,
							async watch() {
								return {
									value: winRef.state.value,
									start(fn: (call: { kind: "value"; value: RefState }) => Promise<void>) {
										pushWinState = async (value) => {
											winRef.state.value = value;
											await fn({ kind: "value", value });
										};
									},
									async stop() {},
								};
							},
						},
						overview: {
							async watch() {
								return {
									value: { kind: "connecting" } as HcWindowOverview,
									start(fn: (call: { kind: "value"; value: HcWindowOverview }) => Promise<void>) {
										pushWinOverview = async (value) => fn({ kind: "value", value });
									},
									async stop() {},
								};
							},
						},
						release() {},
					};
					return winRef;
				}
				const ref = {
					state: {
						value: { kind: "loading" } as RefState,
						async watch() {
							return {
								value: ref.state.value,
								start(fn: (call: { kind: "value"; value: RefState }) => Promise<void>) {
									pushState = async (value) => {
										ref.state.value = value;
										await fn({ kind: "value", value });
									};
								},
								async stop() {},
							};
						},
					},
					overview: {
						async watch() {
							watches++;
							const initial: HcOverview =
								watches === 1
									? { kind: "connecting" }
									: {
											kind: "live",
											machines: [],
											agents: [
												{
													address: "t2",
													group: "working",
													pinned: false,
													title: "reloaded",
													program: "pi",
													space: "S / 1",
													machine: "",
													folder: "",
													since: 1 as EpochMs,
													turn: 1,
													quiet: false,
													commandr: false,
												},
											],
										};
							return {
								value: initial,
								start(fn: (call: { kind: "value"; value: HcOverview }) => Promise<void>) {
									pushOverview = async (value) => fn({ kind: "value", value });
								},
								async stop() {},
							};
						},
					},
					release() {},
				};
				return ref;
			},
		} as unknown as Host<PiRoamPrincipal>;
		const followDone = followHcAgents(
			fakeHost,
			(snap) => states.push(snap),
			withAbortSignal(agentAbort.signal, context),
		);
		await clock.settle(6);
		assert.equal(states.at(-1)?.kind, "connecting");
		await pushState!({ kind: "live" });
		await clock.settle(6);
		await pushOverview!({
			kind: "live",
			machines: [],
			agents: [
				{
					address: "t1",
					group: "needs-you",
					pinned: false,
					title: "first",
					program: "pi",
					space: "S / coordinator",
					machine: "pi-box",
					folder: "",
					since: 1 as EpochMs,
					turn: 1,
					quiet: false,
					commandr: false,
				},
			],
		});
		assert.equal(states.at(-1)?.agents[0]?.name, "first");
		assert.equal(states.at(-1)?.agents[0]?.space, "S / coordinator");
		assert.equal(states.at(-1)?.agents[0]?.role, undefined);
		await pushWinState!({ kind: "live" });
		await clock.settle(6);
		await pushWinOverview!({
			kind: "live",
			machines: [],
			spaces: [
				{
					id: "s1",
					kind: "space",
					name: "Garden",
					machine: "pi-box",
					tabs: [
						{
							id: "tab1",
							name: "coordinator",
							nodes: [{ within: null, kind: "pane", share: 1, address: "t1", closed: false, front: false }],
						},
					],
				},
			],
			terminals: [
				{
					address: "t1",
					name: "first",
					group: "needs-you",
					failed: false,
					pinned: false,
					title: "first",
					program: "pi",
					role: "coordinator",
					folder: "",
					parent: "",
					created: 10,
					since: 1 as EpochMs,
					turn: 1,
				},
			],
			ended: [],
		});
		assert.equal(states.at(-1)?.agents[0]?.role, "coordinator");
		assert.equal(states.at(-1)?.agents[0]?.space, "Garden");
		assert.equal(states.at(-1)?.agents[0]?.spaceId, "s1");
		assert.equal(states.at(-1)?.agents[0]?.lead, true);
		await pushState!({ kind: "loading" });
		assert.deepEqual(states.at(-1), { kind: "connecting", agents: [], total: 0 });
		await pushState!({ kind: "live" });
		await clock.settle(6);
		assert.equal(states.at(-1)?.agents[0]?.name, "reloaded");
		await pushState!({
			kind: "failed",
			cause: { kind: "waiting", error: new ChordError({ code: "unavailable", message: "missing" }) },
			retryAt: undefined,
		});
		assert.equal(states.at(-1)?.kind, "absent");
		agentAbort.abort();
		await followDone;
	});
});

describe("The 50 questions and 30-day prune deletion", () => {
	it("pins 50 questions across restart, fits all 50 endings, and prunes old rows while keeping unsure/open", async () => {
		const folder = await mkdtemp(join(tmpdir(), "phone-desk-50-"));
		const clock = new FakeClock();
		const source = new TestAgentSource(() => clock.now());
		const pluginDir = await preparePlugin(folder);
		setGlobals(source, clock);
		let server = await testServer({ plugins: [pluginDir], bases: "installed" }, context);
		try {
			const phone = await issueOwnerToken(server, "p50");
			const piName = (await getDesk(server, phone.token, "", 0)).body!.pi;

			// 1. Create an unsure question and 49 more open questions (total 50 pinned).
			const baseAt = clock.now();
			const qUnsure = source.ask({ at: baseAt });
			await waitDesk(server, phone.token, (d) => d.questions.some((x) => x.q === qUnsure.q), clock);
			source.onSend = async () => ({ kind: "unknown" });
			const pUnsure = newPressId();
			await postPress(server, phone.token, {
				v: 1,
				pi: piName,
				press: pUnsure,
				q: qUnsure.q,
				at: clock.now(),
				answers: pickChoice(qUnsure, 0),
			});
			await clock.advance(3_500);
			assert.equal((await waitFinal(server, phone.token, pUnsure, clock)).state, "unsure");
			source.onSend = undefined;

			const extra: SourceQuestion[] = [];
			for (let i = 1; i < QUESTIONS_MAX; i++) extra.push(source.ask({ at: baseAt + i * 10 }));
			const beforeRestart = await waitDesk(server, phone.token, (d) => d.questions.length === QUESTIONS_MAX, clock);
			assert.equal(beforeRestart.questions.find((q) => q.q === qUnsure.q)?.kind, "terminal");

			// 2. Restart with an older 51st question; persisted 50 pin keeps older51 waiting.
			const dataDir1 = server.dataDir;
			await server.stop(context);
			const older51 = source.ask({ at: baseAt - 60_000 });
			server = await testServer({ plugins: [pluginDir], bases: "installed", dataDir: dataDir1 }, context);
			const afterRestart = await waitDesk(
				server,
				phone.token,
				(d) => d.state === "live" && d.questions.length === QUESTIONS_MAX,
				clock,
			);
			assert.equal(
				afterRestart.questions.some((q) => q.q === older51.q),
				false,
			);
			assert.equal(afterRestart.questions.find((q) => q.q === qUnsure.q)?.kind, "terminal");

			// 3. Keep qUnsure open through pruning and close the other 50 at once: all 50 fit in `ended` (`ENDED_MAX = 50`).
			for (const q of extra) source.open.delete(q.q);
			source.end(older51.q);
			const afterClose = await waitDesk(
				server,
				phone.token,
				(d) => d.questions.length === 1 && d.ended.length === ENDED_MAX,
				clock,
			);
			assert.equal(afterClose.questions[0]?.q, qUnsure.q);
			for (const q of [...extra, older51]) assert.ok(afterClose.ended.some((e) => e.q === q.q));

			// 4. Prune after 31 days: deletes closed unshown questions and old final presses, while keeping the open unsure question.
			const dataDir2 = server.dataDir;
			await server.stop(context);
			await clock.advance(31 * 24 * 60 * 60 * 1000);
			server = await testServer({ plugins: [pluginDir], bases: "installed", dataDir: dataDir2 }, context);
			await waitDesk(server, phone.token, (d) => d.state === "live", clock);
			const [prunedQ, prunedP, keptQ] = await server.host.root(async (ctx) => {
				const st = await ctx.get(Store, {});
				return Promise.all([
					st.question({ q: extra[0]!.q }, ctx),
					st.getPress({ press: pUnsure }, ctx),
					st.question({ q: qUnsure.q }, ctx),
				]);
			}, context);
			assert.equal(prunedQ, null, "closed question older than 30 days must be deleted");
			assert.equal(prunedP, null, "final press older than 30 days must be deleted");
			assert.equal(keptQ?.unsure, true, "open unsure question must survive 31-day restart prune");

			const pBlocked = newPressId();
			await postPress(server, phone.token, {
				v: 1,
				pi: piName,
				press: pBlocked,
				q: qUnsure.q,
				at: clock.now(),
				answers: pickChoice(qUnsure, 1),
			});
			const fBlocked = await waitFinal(server, phone.token, pBlocked, clock);
			assert.equal(fBlocked.state, "refused");
			assert.equal(fBlocked.why, "terminal");
			assert.equal(source.deliveriesOf(qUnsure.q).length, 0);
		} finally {
			const dataDir = server.dataDir;
			await server.close(context);
			await rm(dataDir, { recursive: true, force: true });
			await rm(folder, { recursive: true, force: true });
		}
	});

	it("enforces delivery rollback persistence and stale retry ceiling on the real SQLite store", async () => {
		const T0 = 1_798_150_000_000 as EpochMs;
		const dir = await mkdtemp(join(tmpdir(), "pd-m2-"));
		const st = await openStore(sqliteBackend(await openNodeSqliteDatabase(join(dir, "store.db"))), context);
		const host = createHost<PiRoamPrincipal>({
			address: Server(),
			principal: { kind: "server" },
			principalKey: callerKey,
			store: st,
			onError: (err) => assert.fail(`unexpected Chord error: ${err.kind}`),
		});
		try {
			await host.load([{ name: "tenant.phone-desk", facet: defineFacet((h) => serveStore(h)) }], context);
			const realStore = host.hold(Store, {}, context);
			try {
				const pi = await realStore.pi(context);
				let liveAns: { answer: [{ part: "0"; words: string }]; by: "" } | undefined;
				const makeHost = (
					store: DeskStore,
					clk: FakeClock,
					open?: SourceQuestion,
					source?: Source,
				): DeliveryHost => {
					const sig = new AbortController().signal;
					return {
						store,
						sourceByName: () => source,
						clock: clk,
						timings: { ...DEFAULT_TIMINGS, waitRetryMs: [1], sourceGuardMs: 0, reconnectRetryMs: [1] },
						stopSignal: sig,
						runSignal: () => sig,
						ensureRunning: () => {},
						liveCtx: () => context,
						runScoped: (_s, fn) => fn(context as unknown as Ctx),
						buildFacts: (_r, k) => {
							const confirmed =
								liveAns ??
								(k?.ended?.how === "answered" ? { answer: k.ended.answer, by: k.ended.by } : undefined);
							return {
								pi,
								deskState: "live",
								open: confirmed || k?.ended ? undefined : open,
								confirmed,
								unsure: false,
								sentLiveSince: undefined,
								lastLook: undefined,
								sentLookRetryAt: undefined,
								limits: DEFAULT_TIMINGS,
							};
						},
						lastCallAt: () => ({ prepare: -Infinity, send: -Infinity, look: -Infinity }),
						retainReceipt: () => {},
						recordPressRow: () => {},
						waitAction: async () => {},
					};
				};
				const writeUnclear = async (qId: string, ctx: Context) => {
					liveAns = { answer: [{ part: "0", words: "1,3" }], by: "" };
					await realStore.syncDesk(
						{
							live: false,
							open: [],
							ended: [{ source: "dialogs", q: qId, how: "answered", ...liveAns, at: T0 }],
							now: T0,
							refreshMs: 1_000,
						},
						ctx,
					);
				};
				for (const failWait of [false, true]) {
					liveAns = undefined;
					const qId = `q_m2_${failWait ? 1 : 0}`;
					const openQ: SourceQuestion = {
						q: qId,
						kind: "dialog",
						address: "t_m2",
						from: "a",
						space: "",
						at: T0,
						quiet: false,
						open: true,
						note: "",
						version: "v1",
						lookup: { item: qId },
						real: true,
						parts: DEFAULT_PARTS,
					};
					await realStore.syncDesk(
						{
							live: true,
							open: [
								{
									source: "dialogs",
									q: qId,
									address: "t_m2",
									at: T0,
									real: true,
									lookup: openQ.lookup,
									parts: [...DEFAULT_PARTS],
								},
							],
							ended: [],
							now: T0,
							refreshMs: 1_000,
						},
						context,
					);
					const pressId = `p_00000000-0000-4000-8000-00000000000${failWait ? "2" : "1"}`;
					await realStore.take(
						{
							press: pressId,
							pi,
							q: qId,
							signIn: "si",
							hash: "h",
							answers: [{ part: "0", choices: [], own: "1,,3" }],
							at: T0,
						},
						context,
					);
					let failedOnce = false;
					let sendCalls = 0;
					const beforeFinal: (StoredPress | null)[] = [];
					const mClock = new FakeClock(T0);
					const wrapped: DeskStore = {
						...realStore,
						step: async (args, ctx) => {
							if (args.op.kind === "final") beforeFinal.push(await realStore.getPress({ press: pressId }, ctx));
							if (failWait && args.op.kind === "written_wait" && !failedOnce) {
								failedOnce = true;
								await writeUnclear(qId, ctx);
								throw new Error("wait write failed once");
							}
							const res = await realStore.step(args, ctx);
							if (!failWait && args.op.kind === "sent" && res.kind === "ok") await writeUnclear(qId, ctx);
							return res;
						},
					};
					const src: Source = {
						name: "dialogs",
						timeouts: { prepareMs: 5_000, sendMs: 5_000, lookMs: 5_000 },
						follow: async () => {},
						prepare: async () => ({ kind: "ready" }),
						send: async () => {
							sendCalls++;
							return { kind: "not_now", why: "waits" };
						},
						look: async () => ({ kind: "unknown" }),
					};
					const loopP = runQuestionLoop(qId, makeHost(wrapped, mClock, openQ, src));
					await mClock.advance(50);
					await loopP;
					const fin = await realStore.getPress({ press: pressId }, context);
					assert.ok(fin?.state === "refused" && fin.why === "gone" && sendCalls === (failWait ? 1 : 0));
					assert.equal(beforeFinal[0]?.step, "written", "rollback must persist step=written before final");
					assert.equal(beforeFinal[0]?.why, "waits", "rollback must persist why=waits before final");
				}
				const stuckId = "p_00000000-0000-4000-8000-000000000009";
				await realStore.take(
					{
						press: stuckId,
						pi: "pi_other",
						q: "q_stuck",
						signIn: "si",
						hash: "hs",
						answers: [{ part: "0", choices: ["0"], own: null }],
						at: T0,
					},
					context,
				);
				let staleCalls = 0;
				const stuckStore: DeskStore = {
					...realStore,
					step: async (a, c) => {
						staleCalls++;
						return { kind: "stale", row: await realStore.getPress({ press: a.press }, c) };
					},
				};
				await runQuestionLoop("q_stuck", makeHost(stuckStore, new FakeClock(T0)));
				assert.ok(staleCalls >= 1 && staleCalls <= 8, `expected bounded stale retries, got ${staleCalls}`);
				assert.equal((await realStore.getPress({ press: stuckId }, context))?.open, true);
			} finally {
				realStore.release();
			}
		} finally {
			await host.close(context);
			await st.close(context);
			await rm(dir, { recursive: true, force: true });
		}
	});
});
