// The Prompt Builder: each way out gets the string that shows, and an answer of the model only changes the list of the
// chosen prompts, while the person did not change it.
import assert from "node:assert/strict";
import { afterEach, beforeEach, it } from "node:test";
import { allow, constant, BACKGROUND_CONTEXT as context, defineFacet, ordered } from "@earendil-works/pi-roam/v1";
import type { ModelId, ProviderId } from "@earendil-works/pi-roam/v1/providers";
import { ids } from "@earendil-works/pi-roam/v1/testing";
import { type PageStandIns, pageStandIns, type StandIn, standInRows } from "@earendil-works/pi-roam/v1/testing/page";
import { Components, componentOf } from "@earendil-works/pi-roam/v1/web";
import { waitFor } from "@testing-library/dom";
import { ToBox } from "../chat-contract.ts";
import { type SentSaid, ToCoordinator } from "../coordinator-contract.ts";
import { Finder } from "../finder.tsx";
import type { Entry, Library } from "../library.ts";
import { Rating, Ratings } from "../own.ts";
import { Finding, type FindModel, type Outcome } from "../own-finding.ts";
import web from "../web.tsx";

const entry = (name: string): Entry => ({
	kind: "prompt",
	name,
	title: name,
	topic: "debug",
	weight: "light",
	description: `What ${name} is for.`,
	also: "",
	source: `skills/${name}/SKILL.md`,
	text: `\nThe text of ${name}.\n`,
	needs: { prompts: [], skills: [], files: [], programs: [], cursor: false, subagents: false, unknown: [] },
	fileCount: 0,
	files: [],
	original: null,
});
const library: Library = {
	source: { repository: "https://example.com/texts", folder: "texts", commit: "0".repeat(40), licence: "MIT License" },
	sets: [],
	entries: ["cause", "plain", "shape"].map(entry),
};

let page: PageStandIns;
let copied: string[];
let put: string[];
let sent: { readonly address: string; readonly text: string; readonly onSaid: (said: SentSaid) => void }[];
/** The questions that the model got, each with the way to answer it. */
let asked: { readonly request: string; readonly answer: (outcome: Outcome) => void }[];
const { fetch } = globalThis;
const element = <E extends HTMLElement>(selector: string) => document.querySelector<E>(selector)!;
const press = (selector: string) => page.user.click(element(selector));
const chosen = () =>
	[...document.querySelectorAll<HTMLElement>("[data-prompts-chosen]")].map(({ dataset }) => dataset.promptsChosen);

const chat = {
	name: "tenant.hc-chat",
	facet: defineFacet((_host, self) =>
		self.contribute(Components, [
			componentOf(ToBox, ({ children }) =>
				children({
					chat: "worker-1",
					put: (text, onSaid) => {
						put.push(text);
						onSaid({ isIn: true, words: "In." });
					},
				}),
			),
			componentOf(ToCoordinator, ({ children }) =>
				children({
					all: [{ address: "a-1", name: "coordinator", space: "shop", shut: undefined }],
					usual: "a-1",
					send: (address, text, onSaid) => void sent.push({ address, text, onSaid }),
				}),
			),
		]),
	),
};

beforeEach(async () => {
	[copied, put, sent, asked] = [[], [], [], []];
	globalThis.fetch = async () => Response.json(library);
	const rows = standInRows("ratings", ordered(Rating, { key: ["name"], order: ["name"] }), []);
	const model: FindModel = {
		...{ kind: "model", name: "Light", provider: "Stand-in", from: "light" },
		choice: { provider: ids.thing("models") as ProviderId, model: "light" as ModelId, thinking: "low" },
	};
	const server: StandIn = {
		serve: (host) => {
			host.serve(
				Ratings,
				(_params, _principal, _admitted, self) => ({
					ratings: rows.list(self, "ratings").value,
					rate: async () => null,
					unrate: async () => null,
				}),
				{ admit: () => constant(allow({})) },
			);
			host.serve(
				Finding,
				() => ({
					model: constant(model),
					find: ({ request }) => new Promise<Outcome>((answer) => asked.push({ request, answer })),
					stop: async () => null,
					choose: async () => null,
				}),
				{ admit: () => constant(allow({})) },
			);
		},
	};
	page = await pageStandIns(
		{
			as: { person: ids.person("anna"), name: "Anna", owner: true },
			builtIns: ["things"],
			facets: [{ name: "tenant.useful-prompts", facet: web }, chat],
			serve: [rows, server],
		},
		context,
	);
	page.render(<Finder focusAt={0} place="page" />);
	Object.defineProperty(navigator, "clipboard", {
		configurable: true,
		value: { writeText: async (text: string) => void copied.push(text) },
	});
	await waitFor(() => assert.equal(element("[data-prompts-find]") !== null, true));
	await waitFor(() => assert.equal(element("[data-prompts-row=cause]") !== null, true));
});

afterEach(async () => {
	globalThis.fetch = fetch;
	await page.close(context);
});

it("copies, puts into the chat and sends the string that shows: request, changed order, changed text", async () => {
	await page.user.type(element("[data-prompts-request]"), "Fix the login.");
	await press("[data-prompts-select=cause]");
	await press("[data-prompts-select=shape]");
	await press("[data-prompts-chosen=shape] [data-prompts-up]");
	assert.deepEqual(chosen(), ["shape", "cause"]);
	await press("[data-prompts-row=cause] [aria-expanded]");
	await page.user.type(element("[data-prompts-text=cause]"), "Not a guess.");
	await press("[data-prompts-see]");
	const { value } = element<HTMLTextAreaElement>("[data-prompts-built]");
	assert.equal(
		value,
		[
			"Fix the login.",
			"Use these 2 prompts for it, in this order.",
			"===== 1. shape =====",
			"The text of shape.",
			"===== 2. cause =====",
			"The text of cause.\nNot a guess.",
		].join("\n\n"),
	);
	assert.deepEqual([copied, put, sent], [[], [], []]);
	await press("[data-prompts-copy-together]");
	await press("[data-prompts-put=together]");
	await press("[data-prompts-send]");
	await waitFor(() => assert.deepEqual(copied, [value]));
	assert.deepEqual(put, [value]);
	assert.deepEqual(
		sent.map(({ address, text }) => [address, text]),
		[["a-1", value]],
	);
	// Until somebody says what came of it, a second press sends nothing.
	await press("[data-prompts-send]");
	assert.equal(sent.length, 1);
	sent[0]!.onSaid({ kind: "sent", words: "Sent to shop." });
	await page.screen.findByText("Sent to shop.", { selector: "[data-prompts-sent=sent]" });
	assert.deepEqual(page.errors, []);
});

it("sends a text one time until it changes, and says what came of it also when the builder is folded", async () => {
	const line = () => element("[data-prompts-sent]")?.textContent;
	const texts = () => sent.map(({ text }) => text);
	await page.user.type(element("[data-prompts-request]"), "Fix it");
	await press("[data-prompts-send]");
	await press("[data-prompts-builder-fold]");
	sent[0]!.onSaid({ kind: "sent", words: "Sent to shop." });
	await waitFor(() => assert.equal(line(), "Sent to shop."));
	await press("[data-prompts-builder-fold]");
	assert.equal(line(), "Sent to shop.");
	await press("[data-prompts-send]");
	assert.deepEqual(texts(), ["Fix it"]);

	await page.user.type(element("[data-prompts-request]"), " now");
	// The line does not read as if it were about the new text.
	assert.match(line() ?? "", /.+Sent to shop\.$/);
	await press("[data-prompts-send]");
	assert.deepEqual(texts(), ["Fix it", "Fix it now"]);
	assert.deepEqual(page.errors, []);
});

it("takes a key that is held as one press of a button, and as many line breaks in the request", async () => {
	const request = element<HTMLTextAreaElement>("[data-prompts-request]");
	await page.user.type(request, "Fix it{Enter>3/}");
	assert.equal(request.value, "Fix it\n\n\n");
	for (const button of ["[data-prompts-put=together]", "[data-prompts-copy-together]"]) {
		element(button).focus();
		await page.user.keyboard("{Enter>5/}");
	}
	assert.deepEqual([put.length, copied.length], [1, 1]);
	assert.deepEqual(page.errors, []);
});

it("takes the answer of the model into the list, but not over a change since the press, and sends nothing", async () => {
	const answer = (name: string): Outcome => ({
		kind: "done",
		picks: [{ component: "Prompt", name, why: `It fits ${name}.` }],
	});
	await page.user.type(element("[data-prompts-request]"), "Fix the login.");
	await press("[data-prompts-find]");
	await waitFor(() => assert.equal(asked.length, 1));
	asked[0]!.answer(answer("cause"));
	await waitFor(() => assert.deepEqual(chosen(), ["cause"]));
	assert.equal(element("[data-prompts-reason]").textContent, "It fits cause.");

	await press("[data-prompts-find]");
	await waitFor(() => assert.equal(asked.length, 2));
	await press("[data-prompts-select=plain]");
	asked[1]!.answer(answer("shape"));
	await waitFor(() => assert.equal(element("[data-prompts-beside]") !== null, true));
	assert.deepEqual(chosen(), ["cause", "plain"]);
	await press("[data-prompts-take]");
	assert.deepEqual(chosen(), ["shape"]);

	await press("[data-prompts-find]");
	await waitFor(() => assert.equal(asked.length, 3));
	asked[2]!.answer({ kind: "done", picks: [] });
	await waitFor(() => assert.equal(element("[data-prompts-find-state]").dataset.promptsFindState, "done"));
	assert.notEqual(element("[data-prompts-find-said]").textContent, "");
	assert.deepEqual(chosen(), ["shape"]);
	assert.equal(element<HTMLTextAreaElement>("[data-prompts-request]").value, "Fix the login.");
	assert.deepEqual([copied, put, sent], [[], [], []]);
	assert.deepEqual(page.errors, []);
});
