// Where the records of the measuring stay: one file for each day in the data folder of this Pi, one line for each switch
// to a terminal, with the state of the machine beside it. Nothing sends them anywhere. A new record deletes the files that
// are older than `KEEP_DAYS`, so there is no timer.

import { appendFile, mkdir, readdir, unlink } from "node:fs/promises";
import { availableParallelism, freemem, loadavg } from "node:os";
import { join } from "node:path";
import type { SpeedRecord } from "./speed-record.ts";

/** How many days a record stays. */
export const KEEP_DAYS = 14;

const DAY_MS = 86_400_000;

/** The folder of the records. */
export function speedFolder(dataDir: string): string {
	return join(dataDir, "tenant.hc-terminal", "speed");
}

/** Adds `record` to the file of today, and deletes the files whose time is over. */
export async function keepRecord(dataDir: string, record: SpeedRecord, now = new Date()): Promise<void> {
	const folder = speedFolder(dataDir);
	await mkdir(folder, { recursive: true, mode: 0o700 });
	const machine = {
		at: now.toISOString(),
		load: Math.round(loadavg()[0]! * 10) / 10,
		cores: availableParallelism(),
		freeMb: Math.round(freemem() / 1_048_576),
	};
	const file = `${now.toISOString().slice(0, 10)}.jsonl`;
	const isNew = !(await readdir(folder)).includes(file);
	await appendFile(join(folder, file), `${JSON.stringify({ ...machine, ...record })}\n`, { mode: 0o600 });
	if (!isNew) return;
	const oldest = new Date(now.getTime() - KEEP_DAYS * DAY_MS).toISOString().slice(0, 10);
	for (const name of await readdir(folder))
		if (/^\d{4}-\d\d-\d\d\.jsonl$/.test(name) && name.slice(0, 10) < oldest) await unlink(join(folder, name));
}
