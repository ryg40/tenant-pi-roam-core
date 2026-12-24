// What a person types in the editor of a to-do stays when another page takes its row away.
import assert from "node:assert/strict";
import { afterEach, describe, it } from "node:test";
import { allow, constant, BACKGROUND_CONTEXT as context, ordered } from "@earendil-works/pi-roam/v1";
import { ids } from "@earendil-works/pi-roam/v1/testing";
import {
	type PageStandIns,
	pageStandIns,
	type StandIn,
	standInRows,
	standInValue,
} from "@earendil-works/pi-roam/v1/testing/page";
import { waitFor } from "@testing-library/dom";
import { ListView } from "../list-view.tsx";
import { Todo, type TodoId, Todos, type Words } from "../own.ts";
import { WithTodos } from "../with-todos.tsx";

let page: PageStandIns;
afterEach(() => page.close(context));

const MILK: Todo = { id: "a" as TodoId, project: "shop", text: "Milk", due: "", done: false, doneOn: "" };
const BREAD: Todo = { ...MILK, id: "b" as TodoId, text: "Bread" };

/** A page with the two to-dos: `rows` changes them as another page does, and `added` has what this one adds. */
async function shop() {
	const rows = standInRows("todos", ordered(Todo, { key: ["id"], order: ["id"] }), [MILK, BREAD]);
	const dues = standInValue<string[]>([]);
	const added: Words[] = [];
	const todos: StandIn = {
		serve: (host) =>
			host.serve(
				Todos,
				(_params, _principal, _admitted, self) => ({
					todos: rows.list(self, "todos").value,
					dues: dues.watch(self),
					add: async ({ words }) => {
						added.push(words);
						return null;
					},
					tick: async () => null,
					edit: async () => null,
					remove: async () => null,
					take: async () => 0,
					projectOf: async ({ folder }) => folder,
				}),
				{ admit: () => constant(allow({})) },
			),
	};
	page = await pageStandIns(
		{ as: { person: ids.person("anna"), name: "Anna", owner: true }, serve: [rows, todos] },
		context,
	);
	page.render(<WithTodos>{(held) => <ListView held={held} project="shop" />}</WithTodos>);
	return { rows, added };
}

const field = () => page.screen.findByRole<HTMLInputElement>("textbox", { name: "The to-do" });

/** Opens the editor of "Milk" and types more words. */
async function typeMore() {
	const [first] = await page.screen.findAllByRole("button", { name: "Edit" });
	assert.ok(first);
	await page.user.click(first);
	await page.user.type(await field(), " for the cake");
}

describe("text typed for a to-do", () => {
	it("stays when another page deletes the to-do, and is what goes in again", async () => {
		const { rows, added } = await shop();
		await typeMore();
		rows.set([BREAD]);
		const again = await page.screen.findByRole("button", { name: "Add it again" });
		assert.equal((await field()).value, "Milk for the cake");
		await page.user.click(again);
		await waitFor(() => assert.deepEqual(added, [{ text: "Milk for the cake", due: "" }]));
		assert.deepEqual(page.errors, []);
	});

	it("stays when another page ticks the to-do", async () => {
		const { rows } = await shop();
		await typeMore();
		rows.set([{ ...MILK, done: true, doneOn: "2026-12-22" }, BREAD]);
		await page.screen.findByRole("button", { name: "Done (1)" });
		assert.equal((await field()).value, "Milk for the cake");
		assert.deepEqual(page.errors, []);
	});
});
