// Tests for what goes to Jira: only to ticked projects, never without a required field, and never over somebody's change.

import assert from "node:assert/strict";
import { afterEach, beforeEach, describe, it } from "node:test";
import { cloudWords, wikiWords } from "../description.ts";
import { RestJira } from "../jira.ts";
import type { Edit, FieldEntry } from "../own.ts";
import { startStandInJira } from "./stand-in-jira.ts";

process.env.JIRA_BOARD_WRITE_TEST_KEY = "invented-key";

/** The project of the stand-in: the only one that is ticked. */
const TICKED = "10000";

let server: Awaited<ReturnType<typeof startStandInJira>>;
let jira: RestJira;

beforeEach(async () => {
	const pair = Buffer.from("ada@example.invalid:invented-key").toString("base64");
	server = await startStandInJira(`Basic ${pair}`);
	jira = new RestJira(
		{ way: "cloud", address: server.url, email: "ada@example.invalid", key: "$JIRA_BOARD_WRITE_TEST_KEY" },
		{ doneDays: 14 },
		async (project) => project === TICKED,
	);
});

afterEach(() => server.stop());

const signal = () => AbortSignal.timeout(10_000);

describe("a ticket that somebody moved to a project without a tick", () => {
	it("gets no move, no edit and no comment", async () => {
		const { board } = await jira.board("1", signal());
		server.fieldsOf("DEMO-1").project = { id: "20000" };
		const outcomes = [
			await jira.move(board, { key: "DEMO-1", column: "3", seen: "1", way: null, beside: null }),
			await jira.move(board, {
				key: "DEMO-1",
				column: "1",
				seen: "1",
				way: null,
				beside: { side: "after", key: "DEMO-2" },
			}),
			await jira.edit(board, "DEMO-1", { kind: "summary", was: "Implement REST core", now: "Mine" }),
			await jira.edit(board, "DEMO-1", { kind: "labels", was: ["api"], now: [] }),
			await jira.comment("DEMO-1", "Mine"),
		];
		assert.deepEqual(server.written(), []);
		for (const outcome of outcomes) assert(outcome.kind === "refused" && outcome.trouble.why === "not-ticked");
	});
});

describe("a new ticket", () => {
	it("knows the required field of the third type", async () => {
		const types = await jira.types(TICKED, signal());
		const task = types.find(({ type }) => type.name === "Task");
		assert.deepEqual(
			task?.fields.filter(({ required }) => required).map(({ name }) => name),
			["Cost centre"],
		);
	});

	it("is not sent while a required field is empty", async () => {
		const made = await jira.make({
			project: TICKED,
			draft: { property: "tenant.test", id: "d1" },
			account: await jira.account(signal()),
			type: "10003",
			title: "Renew the certificate",
			description: "",
			epic: null,
			sprint: null,
			fields: [{ id: "customfield_10050", value: null }],
		});
		assert(made.kind === "needs");
		assert.deepEqual(
			made.fields.map(({ id }) => id),
			["customfield_10050"],
		);
		assert.deepEqual(server.written(), []);
	});
});

/** An answer that one ticket needed: the others get it too. */
const LABELS: FieldEntry = { id: "labels", value: { kind: "words", words: ["shipped"] } };

describe("finished work", () => {
	it("stays where it is when no board shows its status", async () => {
		// No column has the status of this other ticket.
		server.fieldsOf("DEMO-1").status = server.fieldsOf("DEMO-6").status;
		const stopped = await jira.finish("DEMO-1", null, []);
		assert(stopped.kind === "stands" && stopped.why === "no-way");
		assert.deepEqual(server.written(), []);
	});

	it("goes over the steps to done, stops for a field, and moves nothing when it is there", async () => {
		const stopped = await jira.finish("DEMO-1", null, [LABELS]);
		assert(stopped.kind === "needs");
		assert.equal(stopped.status.name, "Review");
		const [reason] = stopped.fields;
		assert(reason !== undefined);
		const fields: FieldEntry[] = [{ id: reason.id, value: { kind: "text", text: "It is live" } }, LABELS];
		const done = await jira.finish("DEMO-1", null, fields);
		assert(done.kind === "done");
		assert.equal(server.fieldsOf("DEMO-1").status.name, "Done");
		assert.equal(server.fieldsOf("DEMO-1")[reason.id], "It is live");
		// The way to the review only offered the labels: an answer for them does not go to Jira.
		assert.deepEqual(
			server.written().map(({ body }) => body),
			[{ transition: { id: "21" } }, { transition: { id: "51" }, fields: { [reason.id]: "It is live" } }],
		);
		server.clearAsked();
		assert.deepEqual(await jira.finish("DEMO-1", null, fields), done);
		assert.deepEqual(server.written(), []);
	});
});

describe("an edit of labels", () => {
	it("keeps a label that another person added meanwhile", async () => {
		const { board } = await jira.board("1", signal());
		server.fieldsOf("DEMO-1").labels = ["api", "urgent"];
		assert.deepEqual(await jira.edit(board, "DEMO-1", { kind: "labels", was: ["api"], now: ["docs"] }), {
			kind: "done",
		});
		assert.deepEqual(new Set(server.fieldsOf("DEMO-1").labels), new Set(["urgent", "docs"]));
		// The change itself says only what the person did: a whole list would lose a label that comes a moment later.
		const [sent, ...others] = server.written();
		assert.deepEqual(others, []);
		assert.deepEqual(sent?.body, { update: { labels: [{ add: "docs" }, { remove: "api" }] } });
	});
});

describe("a new title and text", () => {
	const PICTURE = { type: "mediaSingle", content: [{ type: "media", attrs: { id: "plan", type: "file" } }] };
	const TABLE = { type: "table", content: [{ type: "tableRow", content: [{ type: "tableCell", content: [] }] }] };
	const paragraph = (text: string) => ({ type: "paragraph", content: [{ type: "text", text }] });
	const describedAs = (...content: unknown[]) => {
		server.fieldsOf("DEMO-1").description = { type: "doc", version: 1, content };
	};
	const read = async () => {
		const { board } = await jira.board("1", signal());
		const { words } = await jira.editable(board, "DEMO-1", signal());
		const now = { title: "Show the plan", text: "The plan shows." };
		return { board, edit: { kind: "description", was: words.mark, now } satisfies Edit };
	};

	it("are not sent when the text changed in Jira since it was read", async () => {
		describedAs(paragraph("Show the plan."));
		const { board, edit } = await read();
		describedAs(paragraph("Show the plan, and the price."));
		assert.deepEqual(await jira.edit(board, "DEMO-1", edit), { kind: "changed" });
		assert.deepEqual(server.written(), []);
	});

	it("leave a heading with a picture as it is on a Data Center", () => {
		const words = wikiWords("Show the plan", "h2. Look !plan.png!\n\nIt has to show.");
		const { description } = words.put({ title: words.title, text: "The plan shows." });
		assert.equal(description, "The plan shows.\n\nh2. Look !plan.png!");
	});

	it("bring each hidden password back as it was, on Jira Cloud and on a Data Center", () => {
		const text = (words: string, ...marks: string[]) => ({
			...{ type: "text", text: words },
			...(marks.length === 0 ? {} : { marks: marks.map((type) => ({ type })) }),
		});
		const document = {
			...{ type: "doc", version: 1 },
			content: [
				{ type: "paragraph", content: [text("Password: Fake*abc*123")] },
				{ type: "paragraph", content: [text("Password: "), text("Fa_ke\\#x`9", "code"), text(" for all")] },
			],
		};
		const cloud = cloudWords("Password: Fake*title*1", document);
		assert.doesNotMatch(cloud.title + cloud.text, /Fa/);
		assert.deepEqual(cloud.put(cloud), { title: "Password: Fake*title*1", description: document });

		const source = "Password: Fake\\*abc\\*123\n\nPassword: {{Fa_ke|x9}} for all";
		const wiki = wikiWords("Log in", source);
		assert.doesNotMatch(wiki.text, /Fa/);
		assert.equal(wiki.put(wiki).description, source);
	});

	it("leave a picture and a table below the new text as they are", async () => {
		describedAs(paragraph("See this:"), PICTURE, TABLE, paragraph("It has to show."));
		const { board, edit } = await read();
		assert.deepEqual(await jira.edit(board, "DEMO-1", edit), { kind: "done" });
		const { summary, description } = server.fieldsOf("DEMO-1");
		assert.equal(summary, "Show the plan");
		assert.deepEqual(description.content, [paragraph("The plan shows."), PICTURE, TABLE]);
	});
});
