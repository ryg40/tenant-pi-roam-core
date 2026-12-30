// What the page tells the server for the savings report: what a person opened, not what the page reads by itself.

import assert from "node:assert/strict";
import { afterEach, beforeEach, describe, it } from "node:test";
import { allow, constant, BACKGROUND_CONTEXT as context, type EpochMs } from "@earendil-works/pi-roam/v1";
import { ids } from "@earendil-works/pi-roam/v1/testing";
import { type PageStandIns, pageStandIns, type StandIn } from "@earendil-works/pi-roam/v1/testing/page";
import { waitFor } from "@testing-library/dom";
import { useMemo, useState } from "react";
import { BoardPage } from "../board-page.tsx";
import { DemoJira } from "../demo.ts";
import type { Shown } from "../hold.ts";
import { type BoardList, type BoardNow, Boards, OneBoard } from "../own.ts";
import { demoForms } from "./demo-form.ts";

/** The page of one tab. */
function Tab({ name }: { readonly name: string }) {
	const [value, go] = useState<Shown>({ kind: "board", board: null, ticket: null });
	const route = useMemo(() => ({ value, inner: [], go, replace: go }), [value]);
	return (
		<section data-tab={name}>
			<BoardPage focus={null} path={[]} root={null} route={route} />
		</section>
	);
}

let page: PageStandIns;
/** What the page tells the server, in order. */
let told: string[];

beforeEach(async () => {
	told = [];
	const jira = new DemoJira();
	const { board } = await jira.board("1");
	const list: BoardList = { kind: "list", boards: [...(await jira.boards())], first: "1" };
	const read = { at: Date.now() as EpochMs, trouble: null, partial: false, hides: { card: [], ticket: [] } };
	const now: BoardNow = { kind: "board", board, ...read };
	const serveForms = await demoForms(() => told.push("form seen"));
	const nothing = async () => ({ kind: "done" }) as const;
	const server: StandIn = {
		serve: (host) => {
			const admit = { admit: () => constant(allow({})) };
			serveForms(host);
			host.serve(
				Boards,
				() => ({
					setup: constant({ kind: "ready", way: "demo", site: "" } as const),
					list: constant(list),
					again: async () => null,
				}),
				admit,
			);
			host.serve(
				OneBoard,
				() => ({
					now: constant(now),
					again: async () => true,
					seen: async ({ what }) => {
						told.push(`${what} seen`);
						return null;
					},
					...{ move: nothing, edit: nothing, comment: nothing, people: async () => [] },
					create: async () => ({ kind: "refused", trouble: { why: "refused", detail: "" } }) as const,
				}),
				admit,
			);
		},
	};
	const as = { person: ids.person("anna"), name: "Anna", owner: true };
	page = await pageStandIns({ as, serve: [server] }, context);
});

afterEach(() => page.close(context));

const found = <T extends Element>(selector: string) =>
	waitFor(() => {
		const element = document.querySelector<T>(selector);
		assert(element !== null, selector);
		return element;
	});

describe("what a person opened", () => {
	it("is told once for each tab, and not for what the page reads again after a refused new ticket", async () => {
		page.render(
			<>
				<Tab name="one" />
				<Tab name="two" />
			</>,
		);
		await waitFor(() => assert.deepEqual(told, ["board seen", "board seen"]));
		await page.user.click(await found('[data-tab="two"] [data-jb-new-ticket]'));
		await page.user.type(await found("[data-jb-new-summary]"), "Gulls on the ramp");
		await page.user.click(await found("[data-jb-new-submit]:enabled"));
		await found("[data-jb-new-error]");
		await page.user.click(await found("[data-jb-new-close]"));
		await waitFor(() => assert(document.querySelector("[data-jb-new-dialog]") === null));
		assert.deepEqual(told.slice(2), ["form seen"]);
		await page.user.click(await found('[data-tab="two"] [data-jb-new-ticket]'));
		await waitFor(() => assert.deepEqual(told.slice(2), ["form seen", "form seen"]));
	});
});
