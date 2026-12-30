// My stars and the selected prompts on the page: "Save" keeps the stars and the list follows them, "Cancel" changes
// nothing, several texts are copied as one in the order in which they were selected, and a refused copy is no change of a
// text.
import assert from "node:assert/strict";
import { afterEach, beforeEach, it } from "node:test";
import { allow, constant, BACKGROUND_CONTEXT as context, ordered } from "@earendil-works/pi-roam/v1";
import { ids } from "@earendil-works/pi-roam/v1/testing";
import { type PageStandIns, pageStandIns, type StandIn, standInRows } from "@earendil-works/pi-roam/v1/testing/page";
import { waitFor } from "@testing-library/dom";
import { Finder } from "../finder.tsx";
import type { Topic } from "../groups.ts";
import { type Concept, cardOf, type Entry, type Library } from "../library.ts";
import { Rating, Ratings } from "../own.ts";
import web from "../web.tsx";

const entry = (name: string, topic: Topic, text: string): Entry => ({
	kind: "prompt",
	name,
	title: name,
	topic,
	weight: "light",
	description: `What ${name} is for.`,
	also: "",
	source: `skills/${name}/SKILL.md`,
	text,
	needs: { prompts: [], skills: [], files: [], programs: [], cursor: false, subagents: false, unknown: [] },
	fileCount: 0,
	files: [],
	original: null,
});
const cause: Concept = {
	...entry("cause", "debug", "\nFind where it starts.\n"),
	kind: "concept",
	idea: "Most repairs start too early.",
};
const library: Library = {
	source: { repository: "https://example.com/texts", folder: "texts", commit: "0".repeat(40), licence: "MIT License" },
	sets: [],
	entries: [
		entry("plain", "write", "\nUse easy words.\n"),
		entry("principle-shape", "design", "\nDraw the parts first.\n"),
		cause,
	],
};

let page: PageStandIns;
let copied: string[];
const { fetch } = globalThis;
const element = <E extends HTMLElement>(selector: string) => document.querySelector<E>(selector)!;
const press = (selector: string) => page.user.click(element(selector));
const names = () =>
	[...document.querySelectorAll<HTMLElement>("[data-prompts-row]")].map(({ dataset }) => dataset.promptsRow);
/** How many stars of a row show filled. */
const starsOf = (name: string) =>
	document.querySelectorAll(`[data-prompts-row=${name}] [data-prompts-star] [data-filled]`).length;

beforeEach(async () => {
	copied = [];
	globalThis.fetch = async () => Response.json(library);
	const rows = standInRows("ratings", ordered(Rating, { key: ["name"], order: ["name"] }), []);
	let kept: readonly Rating[] = [];
	const keep = (next: readonly Rating[]) => {
		kept = next;
		rows.set([...next]);
		return null;
	};
	const ratings: StandIn = {
		serve: (host) =>
			host.serve(
				Ratings,
				(_params, _principal, _admitted, self) => ({
					ratings: rows.list(self, "ratings").value,
					rate: async (rating) => keep([...kept.filter(({ name }) => name !== rating.name), rating]),
					unrate: async ({ name }) => keep(kept.filter((one) => one.name !== name)),
				}),
				{ admit: () => constant(allow({})) },
			),
	};
	page = await pageStandIns(
		{
			as: { person: ids.person("anna"), name: "Anna", owner: true },
			builtIns: ["things"],
			facets: [{ name: "tenant.useful-prompts", facet: web }],
			serve: [rows, ratings],
		},
		context,
	);
	page.render(<Finder focusAt={0} place="page" />);
	Object.defineProperty(navigator, "clipboard", {
		configurable: true,
		value: { writeText: async (text: string) => void copied.push(text) },
	});
	await waitFor(() => assert.equal(element("[data-prompts-row=cause] [data-prompts-star]:enabled") !== null, true));
});

afterEach(async () => {
	globalThis.fetch = fetch;
	await page.close(context);
});

it("shows the stars after Save and sorts by them, and Cancel leaves them as they were", async () => {
	await page.user.selectOptions(element("[data-prompts-show-by]"), "stars");
	assert.deepEqual(names(), ["plain", "principle-shape", "cause"]);
	await press("[data-prompts-row=cause] [data-prompts-star='3']");
	await waitFor(() => assert.equal(document.activeElement?.matches("[data-prompts-stars-save]"), true));
	await page.user.keyboard("{Enter}");
	await waitFor(() => assert.equal(starsOf("cause"), 3));
	assert.deepEqual(names(), ["cause", "plain", "principle-shape"]);
	// The row went to another group, and the focus with it.
	await waitFor(() => assert.equal(document.activeElement?.matches("[data-prompts-row=cause] *"), true));
	await press("[data-prompts-row=cause] [data-prompts-star='1']");
	await waitFor(() =>
		assert.equal(element("[data-prompts-stars-popup] [aria-pressed=true]")?.dataset.promptsChoose, "1"),
	);
	await press("[data-prompts-stars-cancel]");
	await waitFor(() => assert.equal(element("[data-prompts-stars-popup]") === null, true));
	assert.equal(starsOf("cause"), 3);
	assert.deepEqual(page.errors, []);
});

it("copies the selected texts together in the order of their selection, two of them as the person changed them", async () => {
	await press("[data-prompts-select=cause]");
	await press("[data-prompts-select=plain]");
	await press("[data-prompts-select=principle-shape]");
	await press("[data-prompts-row=plain] [aria-expanded]");
	await page.user.type(element("[data-prompts-text=plain]"), "And short ones.");
	await press("[data-prompts-row=cause] [aria-expanded]");
	await page.user.type(element("[data-prompts-text=cause]"), "Not a guess.");
	await press("[data-prompts-copy-together]");
	await waitFor(() => assert.equal(copied.length, 1));
	// Each short title before its own text.
	const places = [
		"===== 1. cause =====",
		"Find where it starts.\nNot a guess.",
		"===== 2. plain =====",
		"Use easy words.\nAnd short ones.",
		"===== 3. shape =====",
		"Draw the parts first.",
	].map((part) => copied[0]!.indexOf(part));
	assert.ok(!places.includes(-1), `${places}`);
	assert.deepEqual(
		places,
		places.toSorted((a, b) => a - b),
	);
	assert.deepEqual(page.errors, []);
});

it("without a clipboard gives the whole card to copy by hand, and the card is not the text of the entry", async () => {
	const { clipboard } = navigator;
	Object.defineProperty(navigator, "clipboard", { configurable: true, value: undefined });
	await press("[data-prompts-row=cause] [aria-expanded]");
	const card = cardOf(cause, cause.text);
	const isSelected = () => {
		const field = element<HTMLTextAreaElement>("[data-prompts-refused]");
		assert.equal(document.activeElement === field, true);
		assert.equal(field.value.slice(field.selectionStart, field.selectionEnd), card);
	};
	await press("[data-prompts-card]");
	await waitFor(isSelected);
	// The same one again, after a press into the field took the selection away.
	element<HTMLTextAreaElement>("[data-prompts-refused]").setSelectionRange(0, 0);
	await press("[data-prompts-card]");
	await waitFor(isSelected);
	Object.defineProperty(navigator, "clipboard", { configurable: true, value: clipboard });
	await press("[data-prompts-select=cause]");
	await waitFor(() => assert.equal(element("[data-prompts-refused]") === null, true));
	await press("[data-prompts-copy-together]");
	await waitFor(() => assert.deepEqual(copied, [cause.text]));
	assert.deepEqual(page.errors, []);
});
