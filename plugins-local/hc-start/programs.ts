// The programs that a machine can start, and the models and levels that each takes, as Herdr offers them for a new
// chat.

import type { ProgramSetting } from "./config.ts";
import { type Call, runOn } from "./core.ts";
import { TAKES } from "./harnesses.ts";
import { checkArgv, foundBy } from "./launch.ts";
import type { Program, Programs, StartOrder } from "./own.ts";

/** The options of a program: the one for the level, its levels, and its models without a configuration. */
export type Takes = {
	readonly resumeOption: string;
	/** The first message as a single argument after --. */
	readonly prompt: (message: string) => string;
	readonly levelOption: string;
	readonly levels: readonly string[];
	/** `launcher`: the path of the program on this machine; `undefined` on another one. */
	readonly models: (launcher: string | undefined) => Promise<readonly string[]>;
	/** The options that each start on this machine gets; they name files below `dataDir`, which another one does not have. */
	readonly always?: (dataDir: string) => Promise<readonly string[]>;
	/** The program that comes with this install, for a machine whose shell does not find `command`. */
	readonly brought?: { readonly command: string; readonly path: () => string | undefined };
};

/** The path of each offered program that only this install has. It is not in `Program`, which goes to the page. */
const BROUGHT = new WeakMap<Program, string>();

/** How long the check may take: it loads the owner's shell profile. */
const CHECK_SECONDS = 30;

/** The programs of `settings` that `machine` has. */
export async function installedOn(
	call: Call,
	machine: string | null,
	settings: readonly ProgramSetting[],
): Promise<Programs> {
	const known = settings.filter(({ options }) => options === undefined || TAKES.has(options));
	const left = settings.filter((setting) => !known.includes(setting)).map(({ name }) => name);
	const commands = [...new Set(known.map(({ run }) => run[0]!))];
	if (commands.length === 0) return { kind: "read", programs: [], left };
	const { code, stdout, stderr } = await runOn(call, machine, checkArgv(commands, machine), CHECK_SECONDS);
	const found = foundBy(stdout);
	if (found === undefined) return { kind: "failed", detail: stderr.trim().split("\n").at(-1) || `exit code ${code}` };
	const programs = known.map(async (setting) => {
		const path = found.get(setting.run[0]!);
		if (path !== undefined) return await programOf(setting, machine === null ? path : undefined);
		const brought = setting.options === undefined ? undefined : TAKES.get(setting.options)?.brought;
		const own = machine === null && brought?.command === setting.run[0] ? brought.path() : undefined;
		if (own === undefined) return undefined;
		const program = await programOf(setting, own);
		BROUGHT.set(program, own);
		return program;
	});
	return { kind: "read", programs: (await Promise.all(programs)).filter((program) => program !== undefined), left };
}

/**
 * `run` of `setting` for `order`, with the options for its model and level and those that each start gets; `undefined`
 * when `program` does not offer one of them.
 */
export async function runOf(
	setting: ProgramSetting,
	program: Program,
	{ machine, model, level, thread }: StartOrder,
	dataDir: string,
): Promise<readonly string[] | undefined> {
	if (model !== null && !program.models.includes(model)) return undefined;
	if (level !== null && !program.levels.includes(level)) return undefined;
	const takes = setting.options === undefined ? undefined : TAKES.get(setting.options);
	if (thread !== undefined && !program.thread) return undefined;
	// After a `--`, Pi would take an option for a part of the first message.
	const always = machine === null && !setting.run.includes("--") ? ((await takes?.always?.(dataDir)) ?? []) : [];
	const [command, ...rest] = setting.run;
	return [
		BROUGHT.get(program) ?? command!,
		...rest,
		...always,
		...(model === null ? [] : ["--model", model]),
		...(level === null || takes === undefined ? [] : [takes.levelOption, level]),
		...(thread?.session && takes ? [takes.resumeOption, thread.session] : []),
		...(thread && takes ? ["--", takes.prompt(thread.message)] : []),
	];
}

/** `launcher`: the path of the program on this machine; `undefined` on another one. */
async function programOf(setting: ProgramSetting, launcher: string | undefined): Promise<Program> {
	const { id, name, options } = setting;
	const takes = options === undefined ? undefined : TAKES.get(options);
	if (takes === undefined) return { id, name, models: [], levels: [] };
	const { levels, models } = takes;
	return {
		id,
		name,
		thread: !setting.run.includes("--"),
		models: [...(setting.models ?? (await models(launcher)))],
		levels: [...levels],
	};
}
