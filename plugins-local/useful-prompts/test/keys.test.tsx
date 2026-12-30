// The keys of the search, with a field beside it that stands for a terminal: what is copied is the text of the marked row,
// and the focus stays in the search, so no key goes on to the terminal.
import assert from "node:assert/strict";
import { afterEach, beforeEach, it } from "node:test";
import { BACKGROUND_CONTEXT as context, defineFacet } from "@earendil-works/pi-roam/v1";
import { ids } from "@earendil-works/pi-roam/v1/testing";
import { type PageStandIns, pageStandIns } from "@earendil-works/pi-roam/v1/testing/page";
import { type Command, Components, command, componentOf, useCommand } from "@earendil-works/pi-roam/v1/web";
import { waitFor } from "@testing-library/dom";
import { type PutSaid, ToBox } from "../chat-contract.ts";
import type { Copyable, Library } from "../library.ts";
import { messages } from "../messages.ts";
import { RailPanelView } from "../rail-panel.tsx";
import web from "../web.tsx";

/** A text that names nothing. */
const plain = (text: string): Copyable => ({
	text,
	needs: { prompts: [], skills: [], files: [], programs: [], cursor: false, subagents: false, unknown: [] },
	fileCount: 0,
	files: [],
});
const about = {
	kind: "prompt",
	topic: "write",
	weight: "light",
	also: "",
	source: "skills/some/SKILL.md",
} as const;
const deeper = {
	...plain("Make it deeper,\nnot bigger.\n"),
	...about,
	name: "deeper",
	title: "deeper",
	description: "Rewrite a prompt.",
	original: null,
};
/** The one that has both texts. */
const both = {
	...plain("Let several agents look.\n"),
	...about,
	name: "look",
	title: "look",
	description: "Review a change.",
	original: plain("Spawn the reviewers.\n"),
};
const library: Library = {
	source: { repository: "https://example.com/texts", folder: "texts", commit: "0".repeat(40), licence: "MIT License" },
	sets: [],
	entries: [deeper, both],
};

/** A command of the page around the search, with a key of two presses. */
const Around: Command = { id: "tenant.around.run", title: messages.message("title"), keys: ["ctrl+k p"] };
function AroundView() {
	useCommand(Around, () => void ran.push(Around.id));
	return null;
}

let page: PageStandIns;
let ran: string[];
let copied: string[];
let reached: string[];
/** The Escapes that came to the document, where the drawer around the rail listens. */
let escapes: number;
const onEscape = ({ key }: KeyboardEvent) => {
	if (key === "Escape") escapes += 1;
};
const { fetch } = globalThis;
const element = <E extends HTMLElement>(selector: string) => document.querySelector<E>(selector)!;
const inSearch = () => document.activeElement?.matches("[data-prompts-search]") === true;

/** What the stand-in of the chat got, with its answers. */
let puts: { readonly text: string; readonly onSaid: (said: PutSaid) => void }[];
const chat = {
	name: "tenant.hc-chat",
	facet: defineFacet((_host, self) =>
		self.contribute(Components, [
			componentOf(ToBox, ({ children }) =>
				children({ chat: "worker-1", put: (text, onSaid) => void puts.push({ text, onSaid }) }),
			),
		]),
	),
};

/** The page, with the plugin of the chats or without it. */
async function open(hasChat: boolean) {
	copied = [];
	puts = [];
	reached = [];
	ran = [];
	escapes = 0;
	globalThis.fetch = async () => Response.json(library);
	page = await pageStandIns(
		{
			as: { person: ids.person("anna"), name: "Anna", owner: true },
			builtIns: ["things"],
			facets: [
				{ name: "tenant.useful-prompts", facet: web },
				{ name: "tenant.around", facet: defineFacet((_host, self) => command(self, Around)) },
				...(hasChat ? [chat] : []),
			],
		},
		context,
	);
	document.addEventListener("keydown", onEscape);
	page.render(
		<>
			<textarea aria-label="terminal" onKeyDown={({ key }) => reached.push(key)} />
			<AroundView />
			<RailPanelView />
		</>,
	);
	Object.defineProperty(navigator, "clipboard", {
		configurable: true,
		value: { writeText: async (text: string) => void copied.push(text) },
	});
	await waitFor(() => assert.ok(element("[data-prompts-list]") !== null));
}

beforeEach(() => open(false));

afterEach(async () => {
	globalThis.fetch = fetch;
	document.removeEventListener("keydown", onEscape);
	await page.close(context);
});

it("copies the marked row by keys alone, and gives no key to the terminal", async () => {
	element("textarea").focus();
	await page.user.keyboard("{Alt>}{Shift>}P{/Shift}{/Alt}");
	await waitFor(() => assert.ok(inSearch()));
	reached.length = 0;
	await page.user.keyboard("deeper{ArrowDown}{ArrowUp}{Enter}");
	await waitFor(() => assert.equal(copied.length, 1));
	assert.equal(copied[0], deeper.text);
	// The first Escape is for the search alone, the second one for what is around it.
	await page.user.keyboard("{Escape}");
	assert.equal(element<HTMLInputElement>("[data-prompts-search]").value, "");
	assert.equal(escapes, 0);
	await page.user.keyboard("{Escape}");
	assert.equal(escapes, 1);
	// Escape ends a key of two presses that waits, so the next letter is text.
	await page.user.keyboard("deeper{Control>}k{/Control}{Escape}p");
	assert.equal(element<HTMLInputElement>("[data-prompts-search]").value, "p");
	assert.deepEqual([ran, escapes], [[], 1]);
	await page.user.keyboard("{Backspace}look{Enter}");
	await waitFor(() => assert.equal(copied.length, 2));
	assert.ok(inSearch());
	assert.deepEqual(reached, []);
	assert.deepEqual(page.errors, []);
});

it("without a clipboard selects the whole text for the person, but not when they type on before the refusal", async () => {
	const late = Promise.withResolvers<void>();
	Object.defineProperty(navigator, "clipboard", {
		configurable: true,
		value: { writeText: () => late.promise },
	});
	await page.user.type(element("[data-prompts-search]"), "deep{Enter}er");
	late.reject(new Error("refused"));
	await new Promise((resolve) => setTimeout(resolve));
	assert.ok(inSearch());
	assert.ok(element("[data-prompts-refused]") === null);
	// Nor when they changed the open text, or copied another row.
	const refuses = Promise.withResolvers<void>();
	const writes = [refuses.promise];
	Object.defineProperty(navigator, "clipboard", {
		configurable: true,
		value: { writeText: () => writes.shift() },
	});
	await page.user.clear(element("[data-prompts-search]"));
	await page.user.click(element(`[data-prompts-row=${both.name}] [aria-expanded]`));
	await page.user.click(element(`[data-prompts-copy=${both.name}]`));
	await page.user.type(element("[data-prompts-text]"), "mine");
	refuses.reject(new Error("refused"));
	await new Promise((resolve) => setTimeout(resolve));
	assert.equal(element<HTMLTextAreaElement>("[data-prompts-text]").value, `${both.text}mine`);
	assert.ok(element("[role=alert]") === null);
	const second = Promise.withResolvers<void>();
	writes.push(second.promise, Promise.resolve());
	await page.user.click(element("[data-prompts-copy=deeper]"));
	await page.user.click(element(`[data-prompts-copy=${both.name}]`));
	second.reject(new Error("refused"));
	await new Promise((resolve) => setTimeout(resolve));
	assert.ok(element("[data-prompts-refused]") === null);
	Object.defineProperty(navigator, "clipboard", { configurable: true, value: undefined });
	await page.user.click(element("[data-prompts-copy=deeper]"));
	await waitFor(() => assert.ok(element("[data-prompts-row=deeper] [data-prompts-refused]") !== null));
	const field = element<HTMLTextAreaElement>("[data-prompts-refused]");
	await waitFor(() => assert.equal(document.activeElement === field, true));
	assert.equal(field.value.slice(field.selectionStart, field.selectionEnd), deeper.text);
	assert.deepEqual(page.errors, []);
});

it("copies the text that shows: the original after its button, and the change of the person", async () => {
	await page.user.click(element(`[data-prompts-row=${both.name}] [aria-expanded]`));
	await page.user.click(element("[data-prompts-original=text]"));
	await page.user.click(element(`[data-prompts-copy=${both.name}]`));
	await waitFor(() => assert.equal(copied.length, 1));
	assert.equal(copied[0], both.original.text);
	await page.user.click(element("[data-prompts-original=original]"));
	await page.user.type(element("[data-prompts-text]"), "!");
	await page.user.click(element(`[data-prompts-copy=${both.name}]`));
	await waitFor(() => assert.equal(copied.length, 2));
	assert.equal(copied[1], `${both.text}!`);
	assert.deepEqual(page.errors, []);
});

it("gives the chat the text that shows, and says what the chat says; without the chats there is no button", async () => {
	assert.ok(element("[data-prompts-put]") === null);
	await page.close(context);
	await open(true);
	await page.user.click(element("[data-prompts-row=deeper] [aria-expanded]"));
	await page.user.type(element("[data-prompts-text]"), "!");
	await page.user.click(element("[data-prompts-put=deeper]"));
	assert.deepEqual([puts.map(({ text }) => text), copied], [[`${deeper.text}!`], []]);
	puts[0]!.onSaid({ isIn: false, words: "Not put in." });
	await page.screen.findByText("Not put in.", { selector: "[data-prompts-said=false]" });
	assert.deepEqual(page.errors, []);
});
