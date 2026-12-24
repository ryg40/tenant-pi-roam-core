// What the owner typed goes away only when Walkr holds exactly that text.

import assert from "node:assert/strict";
import { afterEach, describe, it } from "node:test";
import { allow, constant, BACKGROUND_CONTEXT as context, type EpochMs } from "@earendil-works/pi-roam/v1";
import { ids } from "@earendil-works/pi-roam/v1/testing";
import { type PageStandIns, pageStandIns, type StandIn, standInValue } from "@earendil-works/pi-roam/v1/testing/page";
import { useHeld } from "@earendil-works/pi-roam/v1/web";
import { waitFor } from "@testing-library/dom";
import { CompareView } from "../compare-view.tsx";
import { FeedbackView } from "../feedback-view.tsx";
import type { ReadState } from "../travelr-own.ts";
import { type Compare, type Feedback, type Item, type Outcome, type Session, WalkrSession } from "../walkr-own.ts";

const ID = "20260102T030405Z-0123456789ab";
const head = {
	id: ID,
	title: "Three ways",
	brief: "Pick one.",
	repo: null,
	round: 1,
	previous: null,
	at: null,
	fresh: false,
	clarifications: [],
	outcome: null,
	received: null,
};

function Page() {
	const hold = useHeld(WalkrSession, { id: ID }, ["read", "session", "later"]);
	if (hold.kind !== "ready" || hold.held.data.session === null) return null;
	const { session } = hold.held.data;
	return session.mode === "compare" ? (
		<CompareView fresh={true} held={hold.held} session={session} />
	) : (
		<FeedbackView fresh={true} held={hold.held} session={session} />
	);
}

let page: PageStandIns;
afterEach(() => page.close(context));

/** The page with `first`; the test answers each write itself, and says what Walkr then holds. */
async function opened(first: Session) {
	const session = standInValue<Session | null>(first);
	const read = standInValue<ReadState>({ kind: "read", at: 1 as EpochMs, failure: null });
	const answer = Promise.withResolvers<Outcome>();
	const walkr: StandIn = {
		serve: (host) =>
			host.serve(
				WalkrSession,
				(_params, _principal, _admitted, self) => ({
					read: read.watch(self),
					session: session.watch(self),
					later: constant(null),
					refresh: async () => null,
					frame: async () => "",
					act: async () => await answer.promise,
				}),
				{ admit: () => constant(allow({})) },
			),
	};
	page = await pageStandIns(
		{ as: { person: ids.person("anna"), name: "Anna", owner: true }, serve: [walkr] },
		context,
	);
	page.render(<Page />);
	return {
		answers: (outcome: Outcome) => answer.resolve(outcome),
		holds: (now: Session) => {
			session.set(now);
			read.set({ kind: "read", at: 2 as EpochMs, failure: null });
		},
		field: (name: string) => page.screen.findByRole<HTMLTextAreaElement>("textbox", { name }),
		press: async (name: string) => page.user.click(await page.screen.findByRole("button", { name })),
	};
}

const itemOf = (id: string): Item => ({
	id,
	kind: "component",
	title: `Item ${id}`,
	summary: null,
	status: "open",
	decisions: ["accept"],
	parent: null,
	branch: null,
	settled: null,
	round: 1,
	now: { prompt: null, explanation: null, preview: null, recommended: null, options: [], response: null },
	before: [],
});

describe("the owner's words", () => {
	it("typed while an answer is on its way stay, and those that Walkr holds go", async () => {
		const [one, two] = [itemOf("one"), itemOf("two")];
		const session: Feedback = { ...head, mode: "feedback", note: null, answered: false, items: [one, two] };
		const { answers, holds } = await opened(session);
		const fields = await page.screen.findAllByRole<HTMLTextAreaElement>("textbox", { name: "Comment" });
		await page.user.type(fields[0]!, "First");
		await page.user.click(page.screen.getAllByRole("button", { name: "Accept" })[0]!);
		await page.user.type(fields[1]!, "Typed meanwhile");
		answers("saved");
		const response = { decision: "accept", pick: null, comment: "First", marks: 0, at: null } as const;
		holds({ ...session, answered: true, items: [{ ...one, now: { ...one.now, response } }, two] });
		await page.screen.findByText("You accepted it.");
		// The page has the reply: the other item can be sent.
		await waitFor(() =>
			assert.equal(page.screen.getByRole("button", { name: "Accept" }).matches(":disabled"), false),
		);
		const field = await page.screen.findByRole<HTMLTextAreaElement>("textbox", { name: "Comment" });
		assert.equal(field.value, "Typed meanwhile");
		assert.equal(document.querySelector("[data-walkr-unsent]"), null);
		assert.deepEqual(page.errors, []);
	});

	it("stay beside another answer that was there first, with a warning", async () => {
		const option = (id: string) => ({
			id,
			label: id.toUpperCase(),
			summary: null,
			content: { kind: "text", text: id, cut: false } as const,
		});
		const session: Compare = {
			...head,
			mode: "compare",
			source: null,
			options: [option("a"), option("b")],
			recommended: null,
			nextRounds: [],
			result: null,
		};
		const { answers, holds, field, press } = await opened(session);
		await page.user.type(await field("Comment on B"), "The same");
		await page.user.type(await field("Note"), "My long note");
		await page.user.click(page.screen.getAllByRole("button", { name: "Pick" })[1]!);
		await press("Submit");
		answers("other");
		holds({
			...session,
			result: {
				pick: "a",
				comments: [{ id: "b", text: "The same" }],
				note: null,
				next: null,
				marks: 0,
				at: null,
			},
		});
		await page.screen.findByText("Picked: A");
		await page.screen.findByText("Another answer was there first. Walkr keeps that one.");
		await waitFor(() => {
			const unsent = document.querySelector("[data-walkr-unsent]")?.textContent ?? "";
			assert.match(unsent, /My long note/);
			assert.match(unsent, /Pick B/);
			assert.doesNotMatch(unsent, /The same/, "Walkr holds this one");
		});
		await page.screen.findByRole("button", { name: "Copy: Note" });
		assert.deepEqual(page.errors, []);
	});
});
