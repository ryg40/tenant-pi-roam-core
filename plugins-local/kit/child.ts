// Runs a small program of this plugin in a Node process of its own, with a time limit and a limit on its output. The
// code of tenant-pi runs only there: each run reads its files as they are now, a slow pattern can't stop the server,
// and a key that the code reads never enters the server's memory.

import { spawn } from "node:child_process";

/** Why a source gave no answer, in words for an owner and an agent. They hold no path, no key and no foreign text. */
export class SourceFailure extends Error {
	constructor(why: string) {
		super(why);
		this.name = "SourceFailure";
	}
}

/** A program: its text (an ES module with the functions of `PRELUDE`), what it reads, and the variables it gets. */
export type Program = {
	readonly script: string;
	readonly input: object;
	readonly env?: readonly string[];
	readonly timeoutMs?: number;
};

/** What each program starts with: `input` as it was given, and `answer`, which ends the program. */
const PRELUDE = `
import { pathToFileURL } from "node:url";
let text = "";
for await (const chunk of process.stdin) text += chunk;
const input = JSON.parse(text);
const load = (path) => import(pathToFileURL(path).href);
const answer = (value) => process.stdout.write("\\n" + JSON.stringify(value), () => process.exit(0));
`;

/** The time of a program. */
const TIMEOUT_MS = 10_000;

/** The most that a program may print. */
const OUTPUT_MAX = 2_000_000;

/** How long the output is read after the program ended: a child that it left behind can hold it open for good. */
const DRAIN_MS = 1_000;

/** The variables that each program gets, with the family of the Pi for a `pi-roam`; the others can hold secrets. */
const ENV = ["PATH", "HOME", "LANG", "TMPDIR", "PI_ROAM_FAMILY"];

/** The most programs at a time; more of them wait. */
const RUNNING_MAX = 4;

/** Runs programs, at most `RUNNING_MAX` at a time; what must not wait for another source has an instance of its own. */
export class Programs {
	#running = 0;
	readonly #waiting: (() => void)[] = [];

	/** What `program` answered; a `SourceFailure` when it failed, ran past its time or printed too much. */
	async run(program: Program): Promise<unknown> {
		if (this.#running >= RUNNING_MAX) await new Promise<void>((resolve) => this.#waiting.push(resolve));
		else this.#running += 1;
		try {
			return await runOne(program);
		} finally {
			const next = this.#waiting.shift();
			if (next === undefined) this.#running -= 1;
			else next();
		}
	}
}

function runOne({ script, input, env = [], timeoutMs = TIMEOUT_MS }: Program): Promise<unknown> {
	return new Promise((resolve, reject) => {
		const names = [...ENV, ...env].filter((name) => process.env[name] !== undefined);
		const child = spawn(process.execPath, ["--input-type=module", "-e", PRELUDE + script], {
			stdio: ["pipe", "pipe", "ignore"],
			// A group of its own, so what the code of tenant-pi starts ends with it.
			detached: true,
			env: Object.fromEntries(names.map((name) => [name, process.env[name]])),
		});
		let failure: string | undefined;
		let drain: NodeJS.Timeout | undefined;
		const stop = (why: string) => {
			failure ??= why;
			if (child.pid === undefined) return;
			try {
				process.kill(-child.pid, "SIGKILL");
			} catch {
				// It ended already.
			}
		};
		const timer = setTimeout(() => stop(`no answer in ${timeoutMs / 1000} seconds`), timeoutMs);
		const chunks: Buffer[] = [];
		let size = 0;
		child.stdout.on("data", (chunk: Buffer) => {
			size += chunk.length;
			if (size > OUTPUT_MAX) stop("the answer is too large");
			else chunks.push(chunk);
		});
		// A program that ends before it read its input: how it ended says why.
		child.stdin.on("error", () => {});
		child.stdin.end(JSON.stringify(input));
		child.on("error", () => stop("Node can't start"));
		child.on("exit", () => {
			drain = setTimeout(() => child.stdout.destroy(), DRAIN_MS);
		});
		child.on("close", (code) => {
			clearTimeout(timer);
			clearTimeout(drain);
			if (failure === undefined && code !== 0) failure = "the file is missing or broken";
			if (failure !== undefined) return reject(new SourceFailure(failure));
			try {
				// The last line: the code of tenant-pi may print too.
				resolve(JSON.parse(Buffer.concat(chunks).toString("utf8").split("\n").at(-1) ?? ""));
			} catch {
				reject(new SourceFailure("the answer has a wrong form"));
			}
		});
	});
}
