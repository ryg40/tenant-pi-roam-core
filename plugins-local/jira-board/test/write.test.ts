// Tests for what goes to Jira: only to ticked projects, never without a required field, and never over somebody's change.

import assert from "node:assert/strict";
import { afterEach, beforeEach, describe, it } from "node:test";
import { BACKGROUND_CONTEXT, withAbortSignal } from "@earendil-works/pi-roam/v1";
import { cloudWords, wikiWords } from "../description.ts";
import { Desk } from "../desk.ts";
import { Interactions } from "../interactions.ts";
import { RestJira } from "../jira.ts";
import type { Edit, EditField, FieldEntry, FieldValue } from "../own.ts";
import { projectsAt } from "../project-store.ts";
import { wikiBlocks } from "../wiki.ts";
import { startStandInJira } from "./stand-in-jira.ts";

process.env.JIRA_BOARD_WRITE_TEST_KEY = "invented-key";

/** The project of the stand-in that is ticked, and the one of its help desk, which has customers. */
const TICKED = "10000";
const HELP = "20000";

let server: Awaited<ReturnType<typeof startStandInJira>>;
let jira: RestJira;

beforeEach(async () => {
	const pair = Buffer.from("ada@example.invalid:invented-key").toString("base64");
	server = await startStandInJira(`Basic ${pair}`);
	jira = new RestJira(
		{ way: "cloud", address: server.url, email: "ada@example.invalid", key: "$JIRA_BOARD_WRITE_TEST_KEY" },
		{ doneDays: 14 },
		async (project) => project === TICKED || project === HELP,
	);
});

afterEach(() => server.stop());

const signal = () => AbortSignal.timeout(10_000);

describe("a ticket that somebody moved to a project without a tick", () => {
	it("gets no move, no edit and no comment", async () => {
		const { board } = await jira.board("1", signal());
		server.fieldsOf("DEMO-1").project = { id: "30000" };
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
			await jira.comment("DEMO-1", "Mine", "team"),
		];
		assert.deepEqual(server.written(), []);
		for (const outcome of outcomes) assert(outcome.kind === "refused" && outcome.trouble.why === "not-ticked");
	});
});

/** Whether the customer reads the comments that the ticket got after the ones that it had. */
const newOn = (key: string, had: number) =>
	server
		.commentsOf(key)
		.slice(had)
		.map(({ isPublic }) => isPublic);

describe("a comment in a service desk project", () => {
	it("is an internal note unless the person chose the customer", async () => {
		const had = server.commentsOf("HELP-1").length;
		assert.deepEqual(await jira.comment("HELP-1", "For us", "team"), { kind: "done" });
		assert.deepEqual(await jira.comment("HELP-1", "For you", "customer"), { kind: "done" });
		assert.deepEqual(newOn("HELP-1", had), [false, true]);
	});

	it("goes no other way when Jira Cloud refuses the internal note", async () => {
		// No customer made this ticket, so the API of the service desk does not have it.
		const outcomes = [
			await jira.comment("HELP-2", "For us", "team"),
			await jira.firstPrompt("HELP-2", { text: "Look", to: { kind: "comment" } }),
		];
		for (const outcome of outcomes) assert(outcome.kind === "refused" && outcome.isNote === true);
		const path = "/rest/servicedeskapi/request/HELP-2/comment";
		assert.deepEqual(
			server.written().map(({ url }) => url.pathname),
			[path, path],
		);
	});

	it("is not sent when the ticket moves there while the type of its project is read", async () => {
		const places = [TICKED];
		// The first read finds it in the project without customers, each later one in the help desk.
		Object.defineProperty(server.fieldsOf("DEMO-1"), "project", {
			enumerable: true,
			get: () => ({ id: places.shift() ?? HELP }),
		});
		const outcome = await jira.comment("DEMO-1", "For us", "team");
		assert.deepEqual(server.written(), []);
		assert.deepEqual(outcome, { kind: "moved" });
	});

	it("is an internal note with the property on a Data Center, and a reply says that it is none", async () => {
		const other = await startStandInJira("Bearer invented-key", "data-center");
		try {
			const settings = { way: "data-center", address: other.url, key: "$JIRA_BOARD_WRITE_TEST_KEY" } as const;
			const jira = new RestJira(settings, { doneDays: 14 }, async () => true);
			await jira.comment("HELP-1", "For us", "team");
			await jira.comment("HELP-1", "For you", "customer");
			const mark = (internal: boolean) => [{ key: "sd.public.comment", value: { internal } }];
			assert.deepEqual(
				other.written().map(({ body }) => body),
				[
					{ body: "For us", properties: mark(true) },
					{ body: "For you", properties: mark(false) },
				],
			);
		} finally {
			await other.stop();
		}
	});

	it("is an internal note when the type of the project can not be read, whatever the page asked for", async () => {
		const had = server.commentsOf("HELP-1").length;
		server.setMode("no-projects");
		assert.deepEqual(await jira.comment("HELP-1", "For us", "team"), { kind: "done" });
		// The person wanted this one to be public: the page has to say that it is not.
		assert.deepEqual(await jira.comment("HELP-1", "For you", "customer"), { kind: "done", isPublic: false });
		assert.deepEqual(newOn("HELP-1", had), [false, false]);
	});

	it("is an internal note when it is a first prompt", async () => {
		const had = server.commentsOf("HELP-1").length;
		assert.deepEqual(await jira.firstPrompt("HELP-1", { text: "## Task\nLook at it", to: { kind: "comment" } }), {
			kind: "done",
		});
		assert.deepEqual(newOn("HELP-1", had), [false]);
	});

	it("is reported when Jira made the internal note public", async () => {
		server.setMode("all-public");
		const exposed = { kind: "done", isPublic: true };
		assert.deepEqual(await jira.comment("HELP-1", "For us", "team"), exposed);
		assert.deepEqual(await jira.firstPrompt("HELP-1", { text: "Look", to: { kind: "comment" } }), exposed);
		// The person wanted this one to be public.
		assert.deepEqual(await jira.comment("HELP-1", "For you", "customer"), { kind: "done" });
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

	it("stay in Jira together with a first prompt that is saved at the same time", async () => {
		describedAs(paragraph("Show the plan."));
		const { board, edit } = await read();
		const [rewrite, prompt] = await Promise.all([
			jira.edit(board, "DEMO-1", edit),
			jira.firstPrompt("DEMO-1", { text: "Look at the crane.", to: { kind: "description", was: null } }),
		]);
		assert.deepEqual(rewrite, { kind: "done" });
		const description = JSON.stringify(server.fieldsOf("DEMO-1").description);
		assert.match(description, /The plan shows\./);
		if (prompt.kind !== "changed") assert.match(description, /Look at the crane\./);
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

describe("a field of an open ticket", () => {
	const CRITERIA = "customfield_10202";
	const FIELDS = [
		...["01", "02", "03", "04", "05", "06", "07", "08", "09", "12"].map((id) => `customfield_102${id}`),
		...["components", "customfield_10117"],
	];
	/** The client of a stand-in that is a Data Center. */
	const dataCenter = async () => {
		await server.stop();
		server = await startStandInJira("Bearer invented-key", "data-center");
		return new RestJira(
			{ way: "data-center", address: server.url, key: "$JIRA_BOARD_WRITE_TEST_KEY" },
			{ doneDays: 14 },
			async (project) => project === TICKED,
		);
	};
	const open = async (jira: RestJira) => {
		const { board } = await jira.board("1", signal());
		const details = await jira.details(board, "DEMO-9", FIELDS, signal());
		const changeOf = (id: string) => details.others.find((one) => one.id === id)?.change;
		const fieldOf = (id: string): EditField => {
			if (details.epicField?.id === id) return details.epicField;
			const change = changeOf(id);
			assert(change?.kind === "here", `${id}: ${change?.kind}`);
			return change.field;
		};
		return { board, changeOf, fieldOf };
	};
	const text = (words: string): FieldValue => ({ kind: "text", text: words });
	const picked = (...ids: readonly string[]): FieldValue => ({
		kind: "picked",
		picked: ids.map((id) => ({ id, name: id })),
	});
	const field = (id: string, value: unknown) => ({ fields: { [id]: value } });
	const line = { type: "doc", version: 1, content: [{ type: "paragraph", content: [{ type: "text", text: "Dry" }] }] };

	/** For each kind: its field, a new value, and what Jira gets for the value and for none. */
	const COMMON: readonly (readonly [string, FieldValue, unknown, unknown])[] = [
		["customfield_10201", text("quay-8"), "quay-8", null],
		["customfield_10203", text("2.5"), 2.5, null],
		["customfield_10204", text("2027-02-01"), "2027-02-01", null],
		["customfield_10205", text("2027-02-01T08:00:00.000Z"), "2027-02-01T08:00:00.000+0000", null],
		["customfield_10206", picked("2"), { id: "2" }, null],
		["customfield_10207", picked("9", "3"), [{ id: "9" }, { id: "3" }], []],
		["components", picked("2"), [{ id: "2" }], []],
		["customfield_10208", { kind: "words", words: ["dock", "lift"] }, ["dock", "lift"], []],
	];
	/** `value` with its choices out of those that the ticket offers. */
	const offered = ({ id, choices }: EditField, value: FieldValue | null): FieldValue | null => {
		if (value?.kind !== "picked" || choices === null) return value;
		const picked = value.picked.map((one) => {
			const choice = choices.find((each) => each.id === one.id);
			assert(choice !== undefined, `${id} does not offer ${one.id}`);
			return choice;
		});
		return { kind: "picked", picked };
	};
	const written = async (jira: RestJira, cases: typeof COMMON) => {
		for (const [id, now, sent, none] of cases) {
			const bodyOf = (value: unknown) => (id === "parent" && value === NO_PARENT ? NO_PARENT : field(id, value));
			for (const [next, body] of [[now, sent] as const, [null, none] as const]) {
				const { board, fieldOf } = await open(jira);
				server.clearAsked();
				const its = fieldOf(id);
				const edit = { kind: "field", id, was: its.value, now: offered(its, next) } as const;
				assert.deepEqual(await jira.edit(board, "DEMO-9", edit), { kind: "done" }, id);
				assert.deepEqual(
					server.written().map((one) => one.body),
					[bodyOf(body)],
				);
				if (its.kind === "ticket") assert.deepEqual((await open(jira)).fieldOf(id).value, next);
			}
			assert.equal((await open(jira)).fieldOf(id).value, null, id);
		}
	};
	const NO_PARENT = { update: { parent: [{ set: { none: true } }] } };

	it("goes to Jira Cloud in the form of its kind, and can be emptied", async () => {
		await written(jira, [
			...COMMON,
			["customfield_10209", picked("acc-mo"), { accountId: "acc-mo" }, null],
			[CRITERIA, text("Dry"), line, null],
			["parent", text("DEMO-200"), { key: "DEMO-200" }, NO_PARENT],
		]);
		const { board, fieldOf } = await open(jira);
		const { value: was } = fieldOf("customfield_10212");
		server.clearAsked();
		const outcome = await jira.edit(board, "DEMO-9", { kind: "field", id: "customfield_10212", was, now: null });
		assert.deepEqual([outcome, server.written()], [{ kind: "needs", fields: ["Risk"] }, []]);
	});

	it("goes to a Data Center in the form of its kind, and can be emptied", async () => {
		await written(await dataCenter(), [
			...COMMON,
			["customfield_10209", picked("mo"), { name: "mo" }, null],
			[CRITERIA, text("**Dry**"), "*Dry*", null],
			["customfield_10014", text("DEMO-200"), "DEMO-200", null],
		]);
	});

	it("is not written when somebody changed it in Jira meanwhile", async () => {
		const { board, fieldOf } = await open(jira);
		const was = fieldOf("customfield_10206").value;
		server.fieldsOf("DEMO-9").customfield_10206 = { id: "3", value: "Service" };
		const edit = { kind: "field", id: "customfield_10206", was, now: picked("2") } as const;
		assert.deepEqual(await jira.edit(board, "DEMO-9", edit), { kind: "changed" });
		assert.deepEqual(server.written(), []);
	});

	it("gets one of two values that are saved at the same time, and the other one is not lost in silence", async () => {
		const { board, fieldOf } = await open(jira);
		const id = "customfield_10206";
		const was = fieldOf(id).value;
		const values = ["2", "3"];
		const save = (value: string) => jira.edit(board, "DEMO-9", { kind: "field", id, was, now: picked(value) });
		const kinds = (await Promise.all(values.map(save))).map(({ kind }) => kind);
		assert.deepEqual(kinds.toSorted(), ["changed", "done"]);
		assert.equal(server.fieldsOf("DEMO-9")[id].id, values[kinds.indexOf("done")]);
	});

	it("has no control when Jira does not let this person change it, and the server does not write it", async () => {
		const { board, changeOf } = await open(jira);
		assert.deepEqual(changeOf("customfield_10117"), { kind: "none" });
		const edit = { kind: "field", id: "customfield_10117", was: text("contract-12"), now: null } as const;
		const outcome = await jira.edit(board, "DEMO-9", edit);
		assert(outcome.kind === "refused" && outcome.trouble.why === "rights");

		// Jira lets this person change this one, but the settings do not show it.
		const end = new AbortController();
		const { promise: read, resolve } = Promise.withResolvers<void>();
		const rows = projectsAt([], "").map((one) => ({ ...one, id: TICKED, key: "DEMO" }));
		const desk = new Desk(
			new Interactions(jira),
			"1",
			() => resolve(),
			() => rows.slice(0, 1),
		);
		const following = desk.follow(withAbortSignal(end.signal, BACKGROUND_CONTEXT));
		await read;
		const hidden = { kind: "field", id: "customfield_10201", was: text("quay-7"), now: null } as const;
		const answer = await desk.edit(board.project.site, "DEMO-9", hidden);
		end.abort();
		await following;
		assert(answer.kind === "refused" && answer.trouble.why === "rights");
		assert.deepEqual(server.written(), []);
	});

	const words = (value: string, ...marks: object[]) => ({
		...{ type: "text", text: value },
		...(marks.length > 0 && { marks }),
	});
	const paragraph = (...content: object[]) => ({ type: "paragraph", content });
	const item = (...content: object[]) => ({ type: "listItem", content });
	const link = { type: "link", attrs: { href: "https://quay.example/plan" } };
	/** Paragraphs, lists and links, with `word` in the middle of them. */
	const documentWith = (word: string) => ({
		...{ type: "doc", version: 1 },
		content: [
			paragraph(words("The crane "), words("must", { type: "strong" }), words(` ${word} here.`)),
			paragraph(words("See "), words("the plan", link), { type: "hardBreak" }, words("before 5 * 3 snake_case!")),
			{
				type: "bulletList",
				content: [
					item(paragraph(words("Rails are dry")), {
						type: "orderedList",
						content: [item(paragraph(words("North"))), item(paragraph(words("South")))],
					}),
					item(
						paragraph(words("https://quay.example", { type: "link", attrs: { href: "https://quay.example" } })),
					),
				],
			},
			paragraph(words("Then it ends.")),
		],
	});
	/** The same in wiki text. */
	const wikiWith = (word: string) =>
		[
			`h2. Crane\nIt *must* ${word} here!\n[the plan|https://quay.example/plan] for snake_case`,
			"* Rails\n*# North\n*# South\n* https://quay.example\n\nThen it ends.",
		].join("\n");
	/** Changes one word of the long text, as the editor does. */
	const changeWord = async (jira: RestJira, raw: unknown) => {
		server.fieldsOf("DEMO-9")[CRITERIA] = raw;
		const { board, fieldOf } = await open(jira);
		const { value: was } = fieldOf(CRITERIA);
		assert(was?.kind === "text");
		const now = text(was.text.replace("stand", "move"));
		assert.deepEqual(await jira.edit(board, "DEMO-9", { kind: "field", id: CRITERIA, was, now }), { kind: "done" });
	};

	it("keeps all else of a long text with paragraphs, lists and links when one word changes", async () => {
		await changeWord(jira, documentWith("stand"));
		assert.deepEqual(server.fieldsOf("DEMO-9")[CRITERIA], documentWith("move"));
		await changeWord(await dataCenter(), wikiWith("stand"));
		// What it says: Jira shows an empty line around a block, and an address in brackets, the same.
		assert.deepEqual(wikiBlocks(server.fieldsOf("DEMO-9")[CRITERIA]), wikiBlocks(wikiWith("move")));
	});

	it("can not be changed when its long text has more than Markdown can hold", async () => {
		const cell = { type: "tableCell", content: [paragraph(words("Env"))] };
		const documents = {
			table: { type: "table", content: [{ type: "tableRow", content: [cell] }] },
			panel: { type: "panel", attrs: { panelType: "info" }, content: [paragraph(words("Look"))] },
			mention: paragraph({ type: "mention", attrs: { id: "acc-ada", text: "@Ada" } }),
			picture: { type: "mediaSingle", content: [{ type: "media", attrs: { id: "plan", type: "file" } }] },
			color: paragraph(words("Red", { type: "textColor", attrs: { color: "#ff0000" } })),
			underline: paragraph(words("Look", { type: "underline" })),
			card: paragraph({ type: "inlineCard", attrs: { url: "https://quay.example" } }),
			tasks: {
				type: "taskList",
				content: [{ type: "taskItem", attrs: { state: "TODO" }, content: [words("Look")] }],
			},
			"signs of Markdown": paragraph(words("a **b** c")),
			"a blank for a signature": paragraph(words("Signed: "), words("\u00a0".repeat(10), { type: "underline" })),
			"an indented line": paragraph(words("spec:"), { type: "hardBreak" }, words("\u00a0\u00a0enabled: true")),
		};
		const { board, fieldOf } = await open(jira);
		const { value: was } = fieldOf(CRITERIA);
		for (const [name, part] of Object.entries(documents)) {
			const content = [paragraph(words("Before")), part, paragraph(words("After"))];
			server.fieldsOf("DEMO-9")[CRITERIA] = { type: "doc", version: 1, content };
			assert.deepEqual((await open(jira)).changeOf(CRITERIA), { kind: "in-jira" }, name);
			const edit = { kind: "field", id: CRITERIA, was, now: text("Mine") } as const;
			assert.deepEqual(await jira.edit(board, "DEMO-9", edit), { kind: "changed" }, name);
		}
		assert.deepEqual(server.written(), []);

		const old = await dataCenter();
		for (const part of [
			...["||Env||", "|a|b|", "{panel}Look{panel}", "[~ada]", "!plan.png!", "{color:red}Red{color}", "[^plan.pdf]"],
			...["{noformat}a{noformat}", "a ^b^ c", "[mail|mailto:a@example.com]", "- dash", "a **b** c", "{toc}"],
		]) {
			server.fieldsOf("DEMO-9")[CRITERIA] = `Before\n${part}\n\nAfter`;
			assert.deepEqual((await open(old)).changeOf(CRITERIA), { kind: "in-jira" }, part);
		}
	});
});
