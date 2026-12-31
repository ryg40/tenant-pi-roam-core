// The foot of a chat with one request that waits, against a stand-in of the thread.
import assert from "node:assert/strict";
import { allow, constant, BACKGROUND_CONTEXT as context, ordered } from "@earendil-works/pi-roam/v1";
import { ids } from "@earendil-works/pi-roam/v1/testing";
import { pageStandIns, type StandIn, standInRows, standInValue } from "@earendil-works/pi-roam/v1/testing/page";
import { useHeld } from "@earendil-works/pi-roam/v1/web";
import { waitFor } from "@testing-library/dom";
import { UNREAD } from "../follow.ts";
import { Foot } from "../foot.tsx";
import { HcThread, type Head, type Outcome, type Request, type RequestAnswer, Row } from "../own.ts";
import { terminalPage } from "./terminal-page.ts";

/** A permission that waits. */
export const ASKED: Request = {
	id: "r1",
	rev: 1,
	item: "",
	digest: "",
	kind: "permission",
	summary: "",
	tool: "",
	arg: "",
	argCut: false,
	questions: [],
	decisions: ["accept", "decline"],
	freeText: false,
};

function Page() {
	const thread = useHeld(HcThread, { address: "t1" }, ["head", "list"]);
	return thread.kind === "ready" ? <Foot address="t1" held={thread.held} /> : null;
}

/**
 * A page with `request` waiting: `replace` puts another one in its place, and `sent` has the answers
 * that went out. `change` changes the head. The caller closes it.
 */
export async function waiting(request: Request) {
	const head = (now: Request): Head => ({
		...UNREAD,
		link: "live",
		confirmed: true,
		session: "s1",
		write: "yes",
		state: "blocked",
		waitsFor: now.kind,
		requests: [now],
	});
	const shown = standInValue<Head>(head(request));
	const rows = standInRows("rows", ordered(Row, { key: ["key"], order: ["n"], direction: "desc" }), []);
	const sent: RequestAnswer[] = [];
	const done: Outcome = { result: "accepted", why: "bridge", reason: "" };
	const thread: StandIn = {
		serve: (host) =>
			host.serve(
				HcThread,
				(_params, _principal, _admitted, self) => ({
					head: shown.watch(self),
					list: rows.list(self, "list", { first: 1 }).value,
					more: async () => null,
					body: async () => null,
					again: async () => null,
					send: async () => done,
					stop: async () => done,
					answer: async (answer) => {
						sent.push(answer);
						return done;
					},
				}),
				{ admit: () => constant(allow({})) },
			),
	};
	const page = await pageStandIns(
		{ as: { person: ids.person("anna"), name: "Anna", owner: true }, serve: [rows, thread], ...terminalPage },
		context,
	);
	page.render(<Page />);
	const button = (name: string) => page.screen.findByRole<HTMLButtonElement>("button", { name });
	const takesPress = (name: string) => waitFor(async () => assert.equal((await button(name)).disabled, false));
	const change = (part: Partial<Head>) => shown.set({ ...shown.value, ...part });
	return { page, button, takesPress, sent, change, replace: (next: Request) => shown.set(head(next)) };
}
