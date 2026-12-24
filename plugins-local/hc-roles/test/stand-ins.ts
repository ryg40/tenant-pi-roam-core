// The stand-ins of the tests: a core of hc with one space and an empty terminal in it, and a `herdr-role-set` that
// writes down each run and starts nothing.

import { appendFile, chmod, mkdir, readFile, writeFile } from "node:fs/promises";
import { createServer, type Server, type Socket } from "node:net";
import { join } from "node:path";

type Json = Record<string, unknown>;

/** The terminals that the stand-in core lists. A test changes them. */
export class StandInCore {
	terminals: Json[] = [
		{
			address: "t1",
			state: "live",
			created_ms: 1,
			cwd: "/srv/one",
			labels: { "herdr.space": "sp1", "herdr.tab": "tb1", where: "one / 1" },
			foreground: { name: "bash", cwd: "/srv/one" },
			status: null,
		},
	];
	readonly #server: Server;
	readonly #sockets = new Set<Socket>();

	constructor() {
		this.#server = createServer((socket) => {
			this.#sockets.add(socket);
			socket.on("close", () => this.#sockets.delete(socket));
			socket.on("error", () => {});
			let unread = "";
			socket.on("data", (bytes) => {
				const lines = (unread + bytes).split("\n");
				unread = lines.pop() ?? "";
				for (const line of lines) {
					const { id, method } = JSON.parse(line) as { id: number; method: string };
					socket.write(`${JSON.stringify({ jsonrpc: "2.0", id, result: this.#resultOf(method) })}\n`);
				}
			});
		});
	}

	/** Listens at `path`. */
	async listen(path: string): Promise<void> {
		const { promise, resolve } = Promise.withResolvers<void>();
		this.#server.listen(path, resolve);
		await promise;
	}

	/** Ends it and its links. */
	async close(): Promise<void> {
		const { promise, resolve } = Promise.withResolvers<void>();
		this.#server.close(() => resolve());
		for (const socket of this.#sockets) socket.destroy();
		await promise;
	}

	#resultOf(method: string): Json {
		if (method === "terminal.list") return { terminals: this.terminals };
		return { version: 1, value: { spaces: [{ id: "sp1", name: "One", folder: "/srv/one", tabs: [] }] } };
	}
}

/**
 * The program: a dry run plans the coordinator in `t1`, a handoff to the one that is there for the level `low`, or a
 * message without one. A start says that it did it after a moment.
 */
const HELPER = `
const { appendFileSync, readFileSync } = require("node:fs");
const args = process.argv.slice(2);
appendFileSync(process.env.STAND_IN_RUNS, JSON.stringify(args) + "\\n");
const say = (line) => console.log(JSON.stringify({ version: 1, ok: true, ...line }));
if (args[0] === "--coordinator-tokens") say({ spaces: { sp1: null } });
else if (args[0] === "--models" || args[0] === "--active") {
	const last = readFileSync(process.env.STAND_IN_RUNS, "utf8").split("\\n").findLast((line) => line.includes("--active"));
	const active = { codex: last === undefined ? "1" : JSON.parse(last)[2] };
	const row = { label: "table/pi/luna", harness: "pi", name: "luna", family: "codex", needs_level: false };
	const rows = [{ ...row, account: active.codex, accounts: ["1", "2"], levels: ["low", "high"], problem: null }];
	say({ providers: {}, table: { version: 1, status: "ok", active, rows } });
}
else {
	const { space, roles } = JSON.parse(args[1]);
	const role = roles.coordinator ? "coordinator" : "worker";
	const { model, thinking } = roles[role];
	const [, harness, name] = model.split("/");
	const handoff = role === "coordinator" && thinking === "low";
	if (args[2] === "--dry-run") say({
		space, preview: "Start: launch 1 empty terminal", handoff, role_models: role === "worker", start_refusal: null,
		launch: handoff || role === "worker" ? [] : [{ terminal: "t1", role, model, thinking }],
		table_roles: { [role]: { label: model, harness, name, account: "2", model: name, thinking } },
	});
	else setTimeout(() => {
		say({ action: "launch", terminal: "t1" });
		say({ done: 1 });
	}, 300);
}
`;

/** Puts the stand-in helper into `folder`, which must be the first of `PATH`; it writes its runs to `runs`. */
export async function installHelper(folder: string, runs: string): Promise<void> {
	await mkdir(folder, { recursive: true });
	await writeFile(join(folder, "herdr-role-set"), `#!${process.execPath}\n${HELPER}`);
	await chmod(join(folder, "herdr-role-set"), 0o755);
	await appendFile(runs, "");
}

/** The changes of an account that the stand-in helper was asked for. */
export async function changesIn(runs: string): Promise<string[][]> {
	return (await runsIn(runs)).filter((args) => args[0] === "--active");
}

/** The real starts that the stand-in helper was asked for. */
export async function startsIn(runs: string): Promise<string[][]> {
	return (await runsIn(runs)).filter((args) => args[0] === "--set" && !args.includes("--dry-run"));
}

async function runsIn(runs: string): Promise<string[][]> {
	const lines = (await readFile(runs, "utf8")).split("\n").filter((line) => line !== "");
	return lines.map((line) => JSON.parse(line) as string[]);
}
