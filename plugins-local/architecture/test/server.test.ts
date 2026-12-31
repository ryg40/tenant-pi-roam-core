// The server: a person who is no owner gets nothing, and a page hears of a change that another program made.

import assert from "node:assert/strict";
import { afterEach, beforeEach, describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import {
	type Ctx,
	BACKGROUND_CONTEXT as context,
	isChordError,
	type PiRoamPrincipal,
	until,
} from "@earendil-works/pi-roam/v1";
import { ids, owner, person, testPlugin, within } from "@earendil-works/pi-roam/v1/testing";
import { Architecture } from "../contract.ts";
import { addRecord } from "../core/edit.ts";
import { shapeOf } from "../core/read.ts";
import { openDatabase } from "../database.ts";
import { Desk } from "../own.ts";

const ROOT = fileURLToPath(new URL("../", import.meta.url));

let host: Awaited<ReturnType<typeof testPlugin>>;

beforeEach(async () => {
	host = await testPlugin(ROOT, { kind: "server" }, context);
});

afterEach(() => host?.close(context));

const as = <T>(principal: PiRoamPrincipal, body: (ctx: Ctx<PiRoamPrincipal>) => Promise<T>) =>
	host.host.root(body, context, { principal });

describe("the tables", () => {
	it("are for owners only: nobody else reads or changes them", async () => {
		const others: PiRoamPrincipal[] = [
			await person(host, { name: "Leo" }, context),
			{ kind: "worker", session: ids.session("s1") },
		];
		const forbidden = (error: unknown) => isChordError(error) && error.code === "forbidden";
		for (const principal of others) {
			await assert.rejects(
				as(principal, async (ctx) => await (await ctx.get(Architecture, {})).records({ after: 0 }, ctx)),
				forbidden,
			);
			await assert.rejects(
				as(principal, async (ctx) =>
					(await ctx.get(Desk, {})).change({ database: "", order: { kind: "add-table", name: "Mine" } }, ctx),
				),
				forbidden,
			);
		}
	});

	it("show a change of another program to a page that is open", async () => {
		const me = await owner(host, context);
		await as(me, async (ctx) => {
			const [tables, desk] = [await ctx.get(Architecture, {}), await ctx.get(Desk, {})];
			const start = await until(tables.mark, ({ kind }) => kind === "open", within("the open file", ctx));
			assert.ok(start.kind === "open");
			const other = openDatabase(desk.path.value);
			const [table] = shapeOf(other).tables;
			const id = addRecord(other, { who: "script", at: new Date() }, table!.id, {
				[table!.primary]: "From outside",
			});
			other.close();
			await until(tables.mark, (now) => now.kind === "open" && now.change > start.change, within("the change", ctx));
			const { records } = await tables.changed({ since: start.change, after: 0 }, ctx);
			assert.deepEqual(
				records.map((record) => [record.id, record.values[table!.primary]]),
				[[id, "From outside"]],
			);
		});
	});
});
