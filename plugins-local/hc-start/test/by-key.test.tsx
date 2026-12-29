// The start and the close by key, with the page's real facet: the page holds the calls before the first key, a key never
// reads the list, and a refusal comes back.
import assert from "node:assert/strict";
import { afterEach, it } from "node:test";
import { allow, constant, BACKGROUND_CONTEXT as context } from "@earendil-works/pi-roam/v1";
import { ids } from "@earendil-works/pi-roam/v1/testing";
import { type PageStandIns, pageStandIns } from "@earendil-works/pi-roam/v1/testing/page";
import { waitFor } from "@testing-library/dom";
import { useState } from "react";
import { CloseByKey, ShellStart } from "../by-key.tsx";
import { HcStart, HcStartActions, type ShellClosed, type ShellOrder, type Started } from "../own.ts";
import web from "../web.tsx";

let page: PageStandIns | undefined;
afterEach(() => page?.close(context));

it("sends the first key without a trip for the hold, and never holds the list", async () => {
	let boardHolds = 0;
	let actionHolds = 0;
	const shells: ShellOrder[] = [];
	const closes: string[] = [];
	let nextStart: Started = { kind: "started", address: "t2" };
	let nextClose: ShellClosed = { kind: "changed" };
	let triggerSplit: (() => void) | undefined;
	let triggerClose: (() => void) | undefined;

	page = await pageStandIns(
		{
			as: { person: ids.person("anna"), name: "Anna", owner: true },
			serve: [
				{
					serve: (host) => {
						host.serve(
							HcStart,
							() => {
								boardHolds += 1;
								throw new Error("HcStart must not be held by key actions");
							},
							{ admit: () => constant(allow({})) },
						);
						host.serve(
							HcStartActions,
							() => {
								actionHolds += 1;
								return {
									programs: async () => assert.fail("no key asks for it"),
									openFirst: async () => assert.fail("no key asks for it"),
									start: async () => assert.fail("no key asks for it"),
									startShell: async (order): Promise<Started> => {
										shells.push(order);
										return nextStart;
									},
									closeShell: async ({ address }): Promise<ShellClosed> => {
										closes.push(address);
										return nextClose;
									},
								};
							},
							{ admit: () => constant(allow({})) },
						);
					},
				},
			],
			builtIns: ["things", "layout"],
			facets: [{ name: "tenant.hc-start", facet: web }],
		},
		context,
	);

	const started: string[] = [];
	const refused: string[] = [];
	const closed: string[] = [];
	let asks = 0;
	function Harness() {
		const [splitKey, setSplitKey] = useState(0);
		const [closeKey, setCloseKey] = useState(0);
		triggerSplit = () => setSplitKey((n) => n + 1);
		triggerClose = () => setCloseKey((n) => n + 1);
		return (
			<>
				{splitKey > 0 ? (
					<ShellStart
						ask={{ address: "t1", created: 1, side: "right" }}
						key={`s-${splitKey}`}
						onRefused={(why) => refused.push(why)}
						onStarted={(address) => started.push(address)}
					/>
				) : null}
				{closeKey > 0 ? (
					<CloseByKey
						address="t2"
						created={2}
						key={`c-${closeKey}`}
						onAsks={() => {
							asks += 1;
						}}
						onClose={() => closed.push("t2")}
						onEnded={() => {}}
					>
						{(error) => <span>{error}</span>}
					</CloseByKey>
				) : null}
			</>
		);
	}

	page.render(<Harness />);
	await waitFor(() => assert.equal(actionHolds, 1));
	assert.equal(boardHolds, 0, "no key was pressed yet, and nothing reads the list");

	triggerSplit!();
	await waitFor(() => assert.deepEqual(started, ["t2"]));
	assert.equal(actionHolds, 1, "the key took the hold of the page");
	assert.equal(boardHolds, 0);
	assert.equal(shells.length, 1);
	assert.equal(shells[0]?.beside, "t1");
	assert.equal(shells[0]?.side, "right");

	nextStart = { kind: "refused", why: "folder", detail: "/gone" };
	triggerSplit!();
	await waitFor(() => assert.equal(refused.length, 1));

	triggerClose!();
	await waitFor(() => assert.deepEqual(closed, ["t2"]));
	nextClose = { kind: "asks" };
	triggerClose!();
	await waitFor(() => assert.equal(asks, 1));
	assert.deepEqual(closes, ["t2", "t2"]);
	assert.equal(boardHolds, 0);
	assert.deepEqual(page.errors, []);
});
