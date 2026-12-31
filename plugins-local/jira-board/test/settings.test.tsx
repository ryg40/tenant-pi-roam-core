// The settings page as a person uses it: a tick that leads to a board, a field that Jira wants, and words that stay.

import assert from "node:assert/strict";
import { afterEach, beforeEach, describe, it } from "node:test";
import { allow, constant, BACKGROUND_CONTEXT as context, type EpochMs } from "@earendil-works/pi-roam/v1";
import { ids } from "@earendil-works/pi-roam/v1/testing";
import { type PageStandIns, pageStandIns, type StandIn, standInValue } from "@earendil-works/pi-roam/v1/testing/page";
import { waitFor, within } from "@testing-library/dom";
import { useMemo, useState } from "react";
import { BoardPage } from "../board-page.tsx";
import { DemoJira } from "../demo.ts";
import type { Shown } from "../hold.ts";
import { settingsEn } from "../messages-settings.ts";
import {
	type BoardList,
	type BoardNow,
	Boards,
	type FieldRow,
	JiraSettings,
	OneBoard,
	type ProjectRow,
	ProjectSettings,
	type ProjectSetupNow,
	type ProjectsNow,
	type SetupChange,
	type Template,
} from "../own.ts";

const PROJECT: ProjectRow = {
	site: "",
	id: "1",
	key: "TIDE",
	name: "Tide",
	style: "company",
	ticked: false,
	revision: 0,
};
const STORY: Template = { name: "story", hint: "", text: "The first text", changed: false, revision: 0 };

/** The page at an address of its own. */
function Page() {
	const [value, go] = useState<Shown>({ kind: "board", board: null, ticket: null });
	const route = useMemo(() => ({ value, inner: [], go, replace: go }), [value]);
	return <BoardPage focus={null} path={[]} root={null} route={route} />;
}

let page: PageStandIns;
let changes: SetupChange[];
/** What another window saves; the page hears of it only by `tell`. */
let story: Template;
let tell: () => void;

beforeEach(async () => {
	const jira = new DemoJira();
	const { board } = await jira.board("1");
	const bug = board.types.find(({ mark }) => mark === "bug");
	assert(bug !== undefined);
	changes = [];
	story = STORY;
	const pier: FieldRow = {
		...{
			id: "customfield_1",
			name: "Affected pier",
			kind: "line",
			choices: null,
			card: null,
			ticket: false,
			isReadOnly: false,
		},
		...{ form: [{ type: bug.id, state: "needed" }], value: null },
	};
	const market: FieldRow = { ...pier, id: "customfield_2", name: "Market", ticket: true, isReadOnly: true, form: [] };
	const read = { at: Date.now() as EpochMs, trouble: null, partial: false, hides: { card: [], ticket: [] } };
	const boardNow = standInValue<BoardNow>({ kind: "board", board, ...read });
	const projects = standInValue<ProjectsNow>({ kind: "projects", projects: [PROJECT], at: 0 as EpochMs });
	const list = standInValue<BoardList>({ kind: "list", boards: [], first: null });
	const templates = standInValue<Template[]>([story]);
	tell = () => templates.set([story]);
	const project = { ...PROJECT, ticked: true, revision: 1 };
	const setup = { project, types: [bug], fields: [pier, market], goals: [], goal: null };
	const again = async () => null;
	const people = async () => [];
	const nothing = async () => ({ kind: "done" }) as const;
	const server: StandIn = {
		serve: (host) => {
			const admit = { admit: () => constant(allow({})) };
			host.serve(
				Boards,
				(_params, _principal, _admitted, self) => ({
					setup: constant({ kind: "ready", way: "demo", site: "" } as const),
					list: list.watch(self),
					again,
				}),
				admit,
			);
			host.serve(
				JiraSettings,
				(_params, _principal, _admitted, self) => ({
					key: constant(null),
					projects: projects.watch(self),
					templates: templates.watch(self),
					again: async () => true,
					seen: again,
					tick: async ({ on }) => {
						const one = { id: board.id, name: board.name, project, style: board.style };
						projects.set({ kind: "projects", projects: [{ ...project, ticked: on }], at: 0 as EpochMs });
						list.set({ kind: "list", boards: on ? [one] : [], first: on ? board.id : null });
						return "saved";
					},
					write: async ({ text, revision }) => {
						if (revision !== story.revision) return "changed";
						story = { ...story, text: text ?? STORY.text, changed: text !== null, revision: revision + 1 };
						tell();
						return "saved";
					},
				}),
				admit,
			);
			host.serve(
				ProjectSettings,
				() => ({
					now: constant<ProjectSetupNow>({ kind: "setup", setup }),
					again,
					seen: again,
					change: async ({ change }) => {
						changes.push(change);
						return "saved";
					},
					people,
				}),
				admit,
			);
			host.serve(
				OneBoard,
				(_params, _principal, _admitted, self) => ({
					now: boardNow.watch(self),
					again: async () => true,
					...{ seen: again, move: nothing, edit: nothing, comment: nothing, create: nothing, people },
				}),
				admit,
			);
		},
	};
	page = await pageStandIns(
		{ as: { person: ids.person("anna"), name: "Anna", owner: true }, serve: [server] },
		context,
	);
	page.render(<Page />);
});

afterEach(() => page.close(context));

const found = <T extends Element>(selector: string) =>
	waitFor(() => {
		const element = document.querySelector<T>(selector);
		assert(element !== null, selector);
		return element;
	});

/** Ticks the project on the page that opens where nothing is ticked. */
const tick = async () => page.user.click(await found('[data-jb-project="TIDE"] [role="checkbox"]'));

describe("the settings of the board", () => {
	it("open where no project is ticked, and lead to the board of the project that a person ticks", async () => {
		await tick();
		await page.user.click(await found("[data-jb-open-board]"));
		await found('[data-jb-board="1"] [data-jb-card]');
	});

	it("keep a field in the form of a type that Jira refuses without it, and name one that you can only read", async () => {
		await tick();
		const type = await found<HTMLElement>('[data-jb-field="customfield_1"] [data-needed]');
		await page.user.click(type);
		const fields = within(await found<HTMLElement>("[data-jb-project-fields]"));
		await waitFor(() => assert.match(fields.getByRole("status").textContent ?? "", /Affected pier/));
		assert.equal(type.getAttribute("aria-pressed"), "true");
		assert.deepEqual(changes, []);
		const market = await found<HTMLElement>('[data-jb-field="customfield_2"]');
		assert(market.textContent?.includes(settingsEn.settingsReadOnly));
	});

	it("keep the words of a person when somebody else saved the text first", async () => {
		const input = await found<HTMLTextAreaElement>('[data-jb-text-input="story"]');
		await page.user.type(input, " and mine");
		story = { ...story, text: "Theirs", changed: true, revision: 7 };
		await page.user.click(await found("[data-jb-text-save]"));
		await waitFor(() => assert(input.closest("section")?.querySelector('[role="alert"]') !== null));
		tell();
		await found("[data-jb-text-over]");
		assert.equal(input.value, "The first text and mine");
		assert.equal(story.text, "Theirs");
	});
});
