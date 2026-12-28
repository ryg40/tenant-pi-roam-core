// The records of the measuring: no text gets into one, and an old one goes.

import assert from "node:assert/strict";
import { mkdtemp, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { it } from "node:test";
import { checkValue } from "@earendil-works/pi-roam/v1";
import { KEEP_DAYS, keepRecord, speedFolder } from "../speed-file.ts";
import { SpeedRecord, STEPS } from "../speed-record.ts";

const RECORD: SpeedRecord = {
	action: 1,
	by: "key",
	known: "new",
	where: "here",
	end: "ready",
	steps: STEPS.map((_, at) => at * 10),
	server: { core: 1, viewer: 2, observer: 3, output: 4 },
	bytes: 5_000,
	cols: 120,
	rows: 40,
	width: 1_440,
	height: 900,
	scale: 2,
	drawn: 1,
	longFrames: 0,
	longMs: 0,
	keys: 0,
	keyMedian: null,
	keyP95: null,
};

/** Each value in `value` that is no object and no list, with the way to it. */
function leaves(value: unknown, at: readonly (string | number)[] = []): { at: readonly (string | number)[] }[] {
	if (typeof value !== "object" || value === null) return [{ at }];
	return Object.entries(value).flatMap(([key, one]) => leaves(one, [...at, key]));
}

it("a made-up text at any place of a record is refused, and so is a field more", () => {
	assert.equal(checkValue(SpeedRecord, RECORD), undefined);
	const secret = "swordfish /home/ada t7";
	for (const { at } of leaves(RECORD)) {
		const copy = structuredClone(RECORD) as Record<string, unknown>;
		const parent = at.slice(0, -1).reduce<Record<string, unknown>>((one, key) => one[key] as never, copy);
		parent[at.at(-1)!] = secret;
		assert.notEqual(checkValue(SpeedRecord, copy), undefined, `text at ${at.join(".")}`);
	}
	assert.notEqual(checkValue(SpeedRecord, { ...RECORD, title: secret }), undefined);
	assert.notEqual(checkValue(SpeedRecord, { ...RECORD, server: { ...RECORD.server, title: secret } }), undefined);
});

it("the first record of a day deletes the files whose time is over, and no other file", async () => {
	const dataDir = await mkdtemp(join(tmpdir(), "hc-speed-"));
	try {
		const now = new Date("2026-03-20T12:00:00Z");
		await keepRecord(dataDir, RECORD, new Date(now.getTime() - (KEEP_DAYS + 1) * 86_400_000));
		await keepRecord(dataDir, RECORD, new Date(now.getTime() - KEEP_DAYS * 86_400_000));
		await writeFile(join(speedFolder(dataDir), "note.txt"), "");
		await keepRecord(dataDir, RECORD, now);
		await keepRecord(dataDir, RECORD, now);
		assert.deepEqual((await readdir(speedFolder(dataDir))).sort(), [
			"2026-03-06.jsonl",
			"2026-03-20.jsonl",
			"note.txt",
		]);
		const lines = (await readFile(join(speedFolder(dataDir), "2026-03-20.jsonl"), "utf8")).trim().split("\n");
		assert.equal(lines.length, 2);
	} finally {
		await rm(dataDir, { recursive: true, force: true });
	}
});
