// A text of another plugin that waits for the box does not go to the agent a second time.
import assert from "node:assert/strict";
import { afterEach, describe, it } from "node:test";
import { allow, constant, BACKGROUND_CONTEXT as context, type EpochMs, ordered } from "@earendil-works/pi-roam/v1";
import { ids } from "@earendil-works/pi-roam/v1/testing";
import {
	type PageStandIns,
	pageStandIns,
	type StandIn,
	standInRows,
	standInValue,
} from "@earendil-works/pi-roam/v1/testing/page";
import { plugin, useHeld, usePageSlot } from "@earendil-works/pi-roam/v1/web";
import { waitFor } from "@testing-library/dom";
import { UNREAD } from "../follow.ts";
import { Foot } from "../foot.tsx";
import { HcThread, type Head, type Outcome, Row } from "../own.ts";

/** As another plugin declares it (README, "Addresses"). */
const Offer = plugin("tenant.hc-chat").pageSlot<readonly string[]>("offer", { initial: [] });
const OFFERED = ["Fix test", "Write notes"];

function Page() {
	const thread = useHeld(HcThread, { address: "t1" }, ["head", "list"]);
	const [, setOffer] = usePageSlot(Offer, "t1");
	return thread.kind === "ready" ? (
		<>
			<button onClick={() => setOffer(OFFERED)} type="button">
				Offer
			</button>
			<Foot address="t1" held={thread.held} />
		</>
	) : null;
}

let page: PageStandIns;
afterEach(() => page.close(context));

describe("a text that waits while the same one is on its way", () => {
	it("is dropped when the message is proven or accepted; another one and typed words stay", async () => {
		const head = standInValue<Head>({ ...UNREAD, link: "live", session: "s1", write: "yes", state: "idle" });
		const rows = standInRows("rows", ordered(Row, { key: ["key"], order: ["n"], direction: "desc" }), []);
		const sent: string[] = [];
		const accepted = Promise.withResolvers<Outcome>();
		const done: Outcome = { result: "accepted", why: "bridge", reason: "" };
		const thread: StandIn = {
			serve: (host) =>
				host.serve(
					HcThread,
					(_params, _principal, _admitted, self) => ({
						head: head.watch(self),
						list: rows.list(self, "list", { first: 1 }).value,
						more: async () => null,
						body: async () => null,
						again: async () => null,
						send: async ({ text }) =>
							sent.push(text) === 1 ? { result: "unconfirmed", why: "lost", reason: "" } : accepted.promise,
						stop: async () => done,
						answer: async () => done,
					}),
					{ admit: () => constant(allow({})) },
				),
		};
		page = await pageStandIns(
			{ as: { person: ids.person("anna"), name: "Anna", owner: true }, serve: [rows, thread] },
			context,
		);
		page.render(<Page />);
		const box = await page.screen.findByRole<HTMLTextAreaElement>("textbox", { name: "Message" });
		const press = async (name: string) => page.user.click(await page.screen.findByRole("button", { name }));
		const shows = (text: string) => waitFor(() => assert.equal(box.value, text));

		await page.user.type(box, "Fix test");
		await press("Send");
		await page.screen.findByRole("button", { name: "Drop it" });
		await press("Offer");
		await page.user.clear(box);
		await page.user.type(box, "By hand");
		const item = { kind: "prompt", text: "Fix test", from: "owner" } as const;
		rows.set([{ key: "9|p", n: 1, at: Date.now() as EpochMs, cut: false, item }]);
		await shows("By hand\n\nWrite notes");

		await press("Send");
		await waitFor(() => assert.equal(sent.length, 2));
		await press("Offer");
		accepted.resolve(done);
		// The message had "Write notes" as its last paragraph.
		await shows("Fix test");
		assert.deepEqual(sent, ["Fix test", "By hand\n\nWrite notes"]);
		assert.deepEqual(page.errors, []);
	});
});
