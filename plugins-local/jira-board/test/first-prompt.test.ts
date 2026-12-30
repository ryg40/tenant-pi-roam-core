// What stands between the sources of a first prompt, the model and Jira: nothing private goes to the model, a wrong quote
// does not come through, and the text of others in a description stays as it is.

import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdir, mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, it } from "node:test";
import { BACKGROUND_CONTEXT as context } from "@earendil-works/pi-roam/v1";
import type { ModelChoice } from "@earendil-works/pi-roam/v1/harness";
import { blocksOf } from "../adf.ts";
import { checkedPrompt, promptText, ticketFor } from "../first-prompt.ts";
import { partIn, placedInAdf, placedInWiki } from "../first-prompt-part.ts";
import { type AskModel, lookFor, writeFrom } from "../first-prompt-run.ts";
import type { Details } from "../own.ts";
import type { Found } from "../search.ts";
import { wikiBlocks } from "../wiki.ts";

const MODEL = { provider: "stand-in", model: "any", thinking: "low" } as unknown as ModelChoice;

const NOTHING = { start: [], facts: [], unconfirmed: [], done: [], ask: [] };

const KEY = `ghp_${"Zq8".repeat(8)}`;

/** Looks and writes as the server does. Gives what a model got, one message after the other. */
async function sentFor(ticket: string, folder: string) {
	const sent: string[] = [];
	const answers = [{ words: ["receipt"] }, { task: "Send the receipt again.", ...NOTHING }];
	const ask: AskModel = async (_model, message, read) => {
		sent.push(message);
		const checked = read(JSON.stringify(answers[sent.length - 1]));
		assert(checked.kind === "fits");
		return { kind: "done", value: checked.value };
	};
	const looked = await lookFor(ticket, folder, MODEL, ask, () => {}, context);
	assert(looked.kind === "found");
	await writeFrom(looked.from, MODEL, ask, () => {}, context);
	return { sent, searched: looked.from.searched };
}

/** A repository with the one document `text`. */
async function repositoryWith(text: string): Promise<string> {
	const folder = await mkdtemp(join(tmpdir(), "first-prompt-"));
	await mkdir(join(folder, "docs"));
	await writeFile(join(folder, "docs", "mail.md"), text);
	const git = (...args: string[]) => execFileSync("git", ["-C", folder, ...args]);
	git("init", "-q");
	git("add", "docs/mail.md");
	const by = ["-c", "user.name=Ada", "-c", "user.email=ada@example.invalid", "-c", "core.hooksPath=/dev/null"];
	git(...by, "commit", "-q", "-m", "Mail");
	return folder;
}

const passage = (text: string): Found => ({
	...{ id: "P1", kind: "document", path: "docs/mail.md", heading: "Mail", date: "2026-11-20", isShared: false },
	text,
});

const paragraph = (text: string) => ({ type: "paragraph", content: [{ type: "text", text }] });

/** A table of one row whose first cell is a head. */
const columnOfHeads = (head: string, ...cells: string[]) => ({
	type: "table",
	content: [
		{
			type: "tableRow",
			content: [
				{ type: "tableHeader", content: [paragraph(head)] },
				...cells.map((cell) => ({ type: "tableCell", content: [paragraph(cell)] })),
			],
		},
	],
});

describe("the search for a first prompt", () => {
	it("keeps a passage with a key or a password away from the model", async () => {
		const folder = await repositoryWith(
			`# Mail\n\nThe mail worker sends each receipt.\n\nThe receipt server has the password: $Fake5\n\n${"The mail worker signs in to the server of the receipts. ".repeat(12)}Its key is ${KEY}.\n`,
		);
		const { sent, searched } = await sentFor("Send the receipt again", folder);
		const last = sent.at(-1) ?? "";
		assert(last.includes("The mail worker sends each receipt."));
		// All parts of the long paragraph stay here, not only the one with the key.
		assert.equal(last.includes(KEY) || last.includes("$Fake5") || last.includes("signs in to the server"), false);
		assert(searched !== null && searched.found === 1 && searched.held > 0);
	});

	it("keeps a key in the ticket away from both models", async () => {
		const folder = await repositoryWith("# Mail\n\nThe mail worker sends each receipt.\n");
		const said = (text: string) => [{ kind: "text", depth: 0, spans: [{ text, marks: [], href: "", as: "text" }] }];
		const details = {
			...{
				ticket: { key: "TIDE-1", type: { name: "Bug" }, status: { name: "Open" }, summary: "Send it again" },
				href: "",
			},
			description: said(`The mail server takes ${KEY} from the worker`),
			comments: [
				{
					by: null,
					at: 0,
					body: said(
						'The password for staging: abc12\nThe password for live: (test123)\nThe password for tests: "$DEMO2026!"\nPassword:        Tipu8Pond\nPassword: “horse Battery7”\nPassword: abc12 / API key: Maple4Reed\n~~Password:~~ ~~"mia Acorn5"~~\nPasswords:\n99. Birch6Reed\n100. Cedar8Reed\nPasscode: 4826. Tap OK.',
					),
				},
				{
					by: null,
					at: 0,
					body: blocksOf({ type: "doc", content: [columnOfHeads("Live", "Password", "TestFrog8")] }),
				},
				{
					by: null,
					at: 0,
					body: [
						{
							kind: "table",
							head: true,
							rows: [
								["User", "Password"],
								["ada", "GreenMeadow"],
							].map((row) => row.map((text) => [{ text, marks: [], href: "", as: "text" }])),
						},
					],
				},
			],
		} as unknown as Details;
		const { sent } = await sentFor(ticketFor(details), folder);
		assert.equal(sent.length, 2);
		for (const message of sent) {
			assert(message.includes("The mail server takes") && message.includes("Tap OK."));
			assert.equal(
				/abc12|test123|DEMO2026|Tipu8Pond|Battery7|Maple4Reed|GreenMeadow|Acorn5|Birch6Reed|Cedar8Reed|TestFrog8|4826/.test(
					message,
				) || message.includes(KEY),
				false,
			);
		}
	});
});

const DAY = "2026-12-30";

describe("the check of a first prompt", () => {
	it("takes out a quote and a file that do not stand in a source, and quotes no shared document", () => {
		const text = "The receipt is not stored. A receipt that is made later shows the prices of that day.";
		const factOf = (quote: string) => ({ say: "Store the receipt.", from: "P1", quote });
		const said = {
			...{ ...NOTHING, task: "Send the receipt again." },
			start: ["Open file.ts."],
			facts: [factOf("The receipt is not stored."), factOf("The receipt is never stored.")],
			unconfirmed: [
				{
					...factOf("shows the prices of that day"),
					say: "Old prices stay.",
					from: "P2",
					check: "Look at a receipt.",
				},
			],
		};
		const checked = checkedPrompt(JSON.stringify(said), "Send the receipt again, see profile.ts", [
			passage(text),
			{ ...passage(text), id: "P2", isShared: true },
		]);
		assert(checked.kind === "fits");
		assert.deepEqual(checked.value.wrong, [
			{ kind: "quote", text: "The receipt is never stored." },
			{ kind: "path", text: "Open file.ts." },
		]);
		const prompt = promptText(checked.value, DAY);
		assert(prompt.includes("The receipt is not stored."));
		assert(prompt.includes("Old prices stay."));
		assert.equal(prompt.includes("never stored") || prompt.includes("prices of that day"), false);
	});
});

describe("a second first prompt", () => {
	const textOf = (task: string, day: string) => promptText({ ...NOTHING, task, wrong: [] }, day);
	const FIRST = textOf("The first task.", "2026-12-01");
	const SECOND = textOf("The second task.", DAY);

	it("leaves every other block in Jira Cloud as it is", () => {
		const above = [
			{ type: "panel", attrs: { panelType: "note" }, content: [paragraph("Ask Ada first.")] },
			{ type: "mediaSingle", attrs: { layout: "center" }, content: [{ type: "media", attrs: { id: "m1" } }] },
		];
		const below = paragraph("Somebody wrote this after it.");
		const one = placedInAdf({ type: "doc", version: 1, content: above }, FIRST, null);
		assert(one.kind === "placed");
		const { content } = one.description as { content: unknown[] };
		const was = { type: "doc", version: 1, content: [...content, below] };
		const two = placedInAdf(was, SECOND, partIn(blocksOf(was)));
		assert(two.kind === "placed");
		const after = (two.description as { content: unknown[] }).content;
		assert.deepEqual([...after.slice(0, 2), after.at(-1)], [...above, below]);
		assert.equal(JSON.stringify(after).includes("The first task."), false);
		assert(JSON.stringify(after).includes("The second task."));
	});

	it("leaves every other letter in Jira Data Center as it is", () => {
		const above = "h2. What goes wrong\r\n|| Day || Time ||\r\n!picture.png!  \r\n\r\n";
		const below = "\r\n\r\n Somebody wrote this after it. ";
		const one = placedInWiki(above, FIRST, null);
		assert(one.kind === "placed");
		const was = `${one.description}${below}`;
		const two = placedInWiki(was, SECOND, partIn(wikiBlocks(was)));
		assert(two.kind === "placed");
		const after = String(two.description);
		assert(after.startsWith(above) && after.endsWith(below));
		assert.equal(after.includes("The first task."), false);
		assert(after.includes("The second task."));
	});

	it("does not go over one that somebody changed at its end", () => {
		const one = placedInWiki("Text", FIRST, null);
		assert(one.kind === "placed");
		const cut = String(one.description).replace(/End of the first prompt.*/, "My own words.");
		assert.deepEqual(placedInWiki(cut, SECOND, partIn(wikiBlocks(String(one.description)))), { kind: "unclear" });
	});

	it("does not go over a correction of the same day, and is not written twice", () => {
		const one = placedInWiki("Text", FIRST, null);
		assert(one.kind === "placed");
		const was = partIn(wikiBlocks(String(one.description)));
		const corrected = String(one.description).replace("The first task.", "The task as a teammate put it.");
		assert.deepEqual(placedInWiki(corrected, SECOND, was), { kind: "changed" });
		assert.deepEqual(placedInWiki(String(one.description), FIRST, null), { kind: "there" });
	});
});
