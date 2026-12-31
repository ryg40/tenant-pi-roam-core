// "New ticket" as a person fills it in: what stays of the typed words, and what stops a press.

import assert from "node:assert/strict";
import { afterEach, beforeEach, describe, it } from "node:test";
import { allow, constant, BACKGROUND_CONTEXT as context, type EpochMs } from "@earendil-works/pi-roam/v1";
import { ids } from "@earendil-works/pi-roam/v1/testing";
import { type PageStandIns, pageStandIns } from "@earendil-works/pi-roam/v1/testing/page";
import { waitFor } from "@testing-library/dom";
import { DemoJira } from "../demo.ts";
import { useBoard } from "../hold.ts";
import { NewTicket } from "../new-ticket.tsx";
import { type BoardNow, type Fresh, OneBoard } from "../own.ts";
import { demoForms } from "./demo-form.ts";

function Page() {
	const hold = useBoard("1");
	if (hold.kind !== "ready" || hold.held.data.now.kind !== "board") return null;
	return <NewTicket board={hold.held.data.now.board} held={hold.held} />;
}

let page: PageStandIns;
let creates: Fresh[];

beforeEach(async () => {
	const { board } = await new DemoJira().board("1");
	const read = { trouble: null, partial: false, hides: { card: [], ticket: [] } };
	const now: BoardNow = { kind: "board", board, at: Date.now() as EpochMs, ...read };
	const serveForms = await demoForms();
	const unused = async () => Promise.reject(new Error("not used here"));
	creates = [];
	const as = { person: ids.person("anna"), name: "Anna", owner: true };
	const jira = {
		serve: (host: Parameters<typeof serveForms>[0]) => {
			serveForms(host);
			host.serve(
				OneBoard,
				() => ({
					now: constant(now),
					again: async () => true,
					seen: async () => null,
					...{ move: unused, edit: unused, comment: unused, people: async () => [] },
					create: async (fresh) => {
						creates.push(fresh);
						return { kind: "done" as const };
					},
				}),
				{ admit: () => constant(allow({})) },
			);
		},
	};
	page = await pageStandIns({ as, serve: [jira] }, context);
	page.render(<Page />);
	await press("[data-jb-new-ticket]");
});

afterEach(() => page.close(context));

const found = <T extends Element>(selector: string) =>
	waitFor(() => {
		const element = document.querySelector<T>(selector);
		assert(element !== null, selector);
		return element;
	});

const press = async (selector: string) => page.user.click(await found(selector));

const title = () => found<HTMLInputElement>("[data-jb-new-summary]");
const text = () => found<HTMLTextAreaElement>("[data-jb-new-text]");

/** Chooses the line `name` in the list that the button `selector` opens. */
async function choose(selector: string, name: string) {
	await press(selector);
	const line = await waitFor(() => {
		const its = [...document.querySelectorAll('[data-open] [role="option"]')].find(
			(one) => one.textContent?.trim() === name,
		);
		assert(its !== undefined, name);
		return its;
	});
	await page.user.click(line);
	await waitFor(() => assert(document.querySelector(`${selector}[data-popup-open]`) === null));
	assert.equal((await found(selector)).textContent?.trim(), name);
}

const PIER = '[data-jb-new-field="pier"] button';

describe("the dialog for a new ticket", () => {
	it("keeps the type, the title, the text and a field when it is closed and opened again", async () => {
		await choose("[data-jb-new-type]", "Bug");
		await page.user.type(await title(), "Gulls on the ramp");
		await page.user.clear(await text());
		await page.user.type(await text(), "They sit there.");
		await choose(PIER, "South pier");
		await press("[data-jb-new-close]");
		await waitFor(() => assert(document.querySelector("[data-jb-new-dialog]") === null));
		await press("[data-jb-new-ticket]");
		assert.equal((await title()).value, "Gulls on the ramp");
		assert.equal((await text()).value, "They sit there.");
		assert.equal((await found(PIER)).textContent, "South pier");
	});

	it("gives another type its own text, but keeps a typed one until the person asks for it", async () => {
		const start = async (name: string) =>
			waitFor(async () => assert.equal((await text()).value, `## A ${name}\n[Say more]`));
		await start("story");
		await choose("[data-jb-new-type]", "Task");
		await start("task");
		await page.user.type(await text(), "!");
		await choose("[data-jb-new-type]", "Bug");
		await found(PIER);
		assert.equal((await text()).value, "## A task\n[Say more]!");
		await press("[data-jb-new-text-swap]");
		await start("bug");
	});

	it("sends nothing while a field that Jira needs is empty, names it and goes to it", async () => {
		await choose("[data-jb-new-type]", "Bug");
		await page.user.type(await title(), "Gulls on the ramp");
		await found(PIER);
		await press("[data-jb-new-submit]");
		assert.match((await found("[data-jb-new-error]")).textContent ?? "", /Affected pier/);
		assert.ok(document.activeElement === (await found(PIER)), "the focus is in the field for the pier");
		assert.equal(creates.length, 0);
		await choose(PIER, "North pier");
		await press("[data-jb-new-submit]");
		await waitFor(() => assert.equal(creates.length, 1));
		const pier = creates[0]?.fields.find(({ id }) => id === "pier")?.value;
		assert.equal(pier?.kind === "picked" && pier.picked[0]?.id, "north");
		// The server sends the text as it comes: the page takes the hints out.
		assert.equal(creates[0]?.description, "");
	});
});
