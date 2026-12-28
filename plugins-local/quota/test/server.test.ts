// The rows on the server, read from a made-up home: owners only, no secret of a file, and an unreadable file as an error
// of its own account.

import assert from "node:assert/strict";
import { afterEach, beforeEach, describe, it } from "node:test";
import { BACKGROUND_CONTEXT as context, isChordError, type PiRoamPrincipal } from "@earendil-works/pi-roam/v1";
import { ids, owner, person } from "@earendil-works/pi-roam/v1/testing";
import { SECRETS, SHARED, startQuota } from "./scratch-home.ts";

let quota: Awaited<ReturnType<typeof startQuota>>;

beforeEach(async () => {
	quota = await startQuota();
});

afterEach(() => quota.close());

describe("who may read the rows", () => {
	it("is an owner, and not another person or a session's agent", async () => {
		assert.ok((await quota.read(await owner(quota.host, context))).rows.length > 0);
		const others: PiRoamPrincipal[] = [
			await person(quota.host, { name: "Leo" }, context),
			{ kind: "worker", session: ids.session("s1") },
		];
		for (const principal of others)
			await assert.rejects(quota.read(principal), (error) => isChordError(error) && error.code === "forbidden");
	});
});

describe("what the page gets", () => {
	it("holds no secret field of a file", async () => {
		const got = await quota.read(await owner(quota.host, context));
		assert.deepEqual(
			got.rows.map(({ label }) => label),
			["Codex1", "Google", "OpenRouter"],
		);
		assert.equal(got.worst, "normal");
		assert.equal(got.alarm, null);
		const text = JSON.stringify(got);
		for (const [name, value] of Object.entries(SECRETS)) assert.ok(!text.includes(value), name);
	});

	it("shows an unreadable file as an error of its account, beside the others", async () => {
		await quota.put(`${SHARED}/openrouter-usage.json`, '{"at": ');
		const { rows } = await quota.read(await owner(quota.host, context));
		assert.deepEqual(
			rows.map(({ label, state }) => [label, state]),
			[
				["Codex1", "ok"],
				["Google", "ok"],
				["OpenRouter", "error"],
			],
		);
	});
});
