// servr's Configuratr as this plugin uses it: its Python modules, run by `bridge.ts`, give every value and make every
// change. This file finds them, veils what they say and checks its form.

import { randomBytes } from "node:crypto";
import { access, realpath } from "node:fs/promises";
import { homedir } from "node:os";
import { delimiter, dirname, join } from "node:path";
import type { EpochMs } from "@earendil-works/pi-roam/v1";
import { BRIDGE } from "./bridge.ts";
import { eachHarness, HARNESSES, HAS_OFF_RECORD, isLeftOut, PLUGIN_KEYS } from "./harnesses.ts";
import type {
	Change,
	Control,
	Copy,
	Extension,
	Harness,
	Hook,
	Modules,
	Review,
	Roles,
	Saved,
	SavedFile,
	Setting,
	SettingsFile,
	Setup,
	Skill,
	Unread,
} from "./own.ts";
import { run, SetupFailure } from "./run.ts";
import { hasHidden, veiledAll } from "./veil.ts";

/** The time of a read of files, of a run of the kit's inventory (servr gives it 60 s) and of a save. */
const TIME = { read: 40_000, inventory: 80_000, save: 60_000 } as const;

type Op =
	| "read"
	| "modules"
	| "preview"
	| "save"
	| "skills-preview"
	| "skills-save"
	| "saves"
	| "back-preview"
	| "back-save";

/** The key of servr's version tokens, for this server's life. */
const VERSION_KEY = randomBytes(32).toString("hex");

/** The setup of the agents without the accounts, which servr doesn't have. `folder`: the configured one. */
export async function readSetup(folder: string | undefined): Promise<Omit<Setup, "accounts">> {
	return setupOf(record((await ask(folder, "read")).answer));
}

/** The modules of the kit with their states now. */
export async function readModules(folder: string | undefined): Promise<Modules> {
	const { groups, error } = record((await ask(folder, "modules")).answer);
	return {
		groups: list(groups, (group) => ({
			title: text(group.title),
			modules: list(group.items, (item) => ({
				name: text(item.name),
				title: text(item.title),
				state: text(item.state),
				installed: textOrNull(item.installed),
				pinned: textOrNull(item.pinned),
			})),
		})),
		error: textOrNull(error),
	};
}

/** servr's words for a change, and what saves exactly that change while its files stay as they are. */
export type Reviewed = Omit<Review, "ticket"> & { readonly op: Op; readonly body: object };

/** What `change` would write now. `setting`: the row of a setting's change, as it was read. */
export async function review(
	folder: string | undefined,
	change: Change,
	setting: Setting | undefined,
): Promise<Reviewed> {
	const [preview, save] = opsOf(change);
	const body = bodyOf(change, setting);
	const { answer: said, version } = await ask(folder, preview, body);
	const answer = record(said);
	const lines = linesOf(answer.diff);
	// The value that is there now, from the bytes that a save would replace: its owner can't see what would go.
	// Of a copy also the value that would come.
	if (
		change.kind !== "skill" &&
		lines.some(({ sign, text }) => (sign === "-" || change.kind === "back") && hasHidden(text))
	)
		throw new SetupFailure("hidden");
	return {
		op: save,
		// The token of the bytes that servr saw: a save with it is refused when they changed.
		body: { ...body, version: text(version) },
		path: text(answer.path),
		changed: answer.changed === true,
		lines,
		rest: answer.rest === true,
	};
}

/** servr's copies of `file` from before its last saves, the newest first. */
export async function readCopies(folder: string | undefined, file: SavedFile): Promise<Copy[]> {
	const { answer } = await ask(folder, "saves", { file, harnesses: HARNESSES });
	return list(record(answer).saves, ({ copy, time, readable, changed }) => {
		const at = Date.parse(text(time));
		if (Number.isNaN(at)) throw new SetupFailure("unreadable");
		return {
			copy: text(copy),
			at: at as EpochMs,
			readable: readable === true,
			changed: changed === null ? null : texts(changed),
		};
	});
}

/** What reviews `change` and what saves it. */
function opsOf({ kind }: Change): readonly [Op, Op] {
	switch (kind) {
		case "skill":
			return ["skills-preview", "skills-save"];
		case "back":
			return ["back-preview", "back-save"];
		default:
			return ["preview", "save"];
	}
}

/** Makes a reviewed change. */
export async function save(folder: string | undefined, { op, body }: Reviewed): Promise<Saved> {
	let answer: Json;
	try {
		answer = record((await ask(folder, op, body)).answer);
	} catch (error) {
		// Only servr's refusal says that nothing was written.
		if (error instanceof SetupFailure && ["timeout", "failed", "too-large", "unreadable"].includes(error.failure.why))
			throw new SetupFailure("unknown-end");
		throw error;
	}
	const failed = Array.isArray(answer.failed) ? answer.failed.map(text) : [];
	return {
		path: text(answer.path),
		backup: textOrNull(answer.backup),
		problem: textOrNull(answer.error) ?? (failed.length === 0 ? null : failed.join("; ")),
	};
}

/** The body of servr's request for `change` (`configuratr_write.py` `check_request`, `configuratr_skills.py`). */
function bodyOf(change: Change, setting: Setting | undefined): object {
	switch (change.kind) {
		case "skill":
			return { changes: [{ skill: change.path, harness: change.harness, on: change.on }] };
		case "setting":
			return {
				file: change.harness,
				key: change.key,
				...(change.entry === null ? {} : { entry: change.entry }),
				value: typedValue(change.value, setting?.control),
			};
		case "role":
			return { file: "herdr", key: "roles", entry: `${change.role}.${change.harness}`, value: change.value };
		case "slot":
			return { file: "herdr", key: "roles", entry: `slot.${change.slot}`, value: change.value };
		case "back":
			return { file: change.file, copy: change.copy, harnesses: HARNESSES };
	}
}

/** The value of a setting in the type that its file has; servr refuses what doesn't fit. */
function typedValue(value: string | null, control: Control | undefined): unknown {
	if (value === null) return null;
	switch (control?.kind) {
		case "int":
			return /^\d{1,15}$/.test(value) ? Number(value) : value;
		case "list":
			return value
				.split("\n")
				.map((line) => line.trim())
				.filter((line) => line !== "");
		case "choice":
			return isBoolean(control) ? value === "true" : value;
		default:
			return value;
	}
}

/** The answer of servr to `op`, veiled, and beside it the version token of a review, which no page gets. */
async function ask(
	folder: string | undefined,
	op: Op,
	body?: object,
): Promise<{ readonly answer: unknown; readonly version: unknown }> {
	const input = JSON.stringify({ server: await serverFolder(folder), key: VERSION_KEY, op, body });
	const timeoutMs = op === "modules" ? TIME.inventory : op.endsWith("save") ? TIME.save : TIME.read;
	const stdout = await run("python3", ["-I", "-B", "-c", BRIDGE], { timeoutMs, input });
	let said: Json;
	try {
		said = record(JSON.parse(stdout));
	} catch {
		throw new SetupFailure("unreadable");
	}
	if (said.kind === "refused") throw new SetupFailure("refused", text(said.message));
	return { answer: veiledAll(said.answer), version: said.version };
}

/** How far the program `servr` lies below the folder with servr's modules at most. */
const DEPTH = 6;

/** The folder of servr's modules: in the configured one, or beside the program `servr`. */
async function serverFolder(folder: string | undefined): Promise<string> {
	if (folder !== undefined) {
		if (await hasModules(folder)) return join(folder, "server");
		throw new SetupFailure("no-servr", folder);
	}
	for (const place of [...(process.env.PATH ?? "").split(delimiter), join(homedir(), ".local/bin")]) {
		let at = place === "" ? undefined : await realpath(join(place, "servr")).catch(() => undefined);
		for (let up = 0; at !== undefined && up < DEPTH; up += 1) {
			at = dirname(at);
			if (await hasModules(at)) return join(at, "server");
		}
	}
	throw new SetupFailure("no-servr");
}

function hasModules(folder: string): Promise<boolean> {
	return access(join(folder, "server", "configuratr_write.py")).then(
		() => true,
		() => false,
	);
}

// What servr's modules say is checked here, field by field: they are another program with versions of its own.

type Json = { readonly [member: string]: unknown };

function setupOf(answer: Json): Omit<Setup, "accounts"> {
	const files = list(answer.settings, (file) => file)
		.filter(({ harness }) => !isLeftOut(harness))
		.map((file) => ({ harness: harnessOf(file.harness), file }));
	const hooks = record(answer.hooks);
	const unread: Unread[] = [
		...files
			.filter(({ file }) => file.state === "not valid")
			.map(({ harness, file }) => ({ harness, part: "settings" as const, path: text(file.path) })),
		...list(hooks.broken, ({ harness, path }) => ({
			harness: harnessOf(harness),
			part: "hooks" as const,
			path: text(path),
		})),
	];
	const piUnread = unread.some(({ harness, part }) => harness === "pi" && part === "settings");
	return {
		note: textOrNull(answer.note) ?? "",
		skills: list(answer.skills, (skill) => skillOf(skill, piUnread)),
		skillsOff: HAS_OFF_RECORD ? textOrNull(answer.skillsOff) : null,
		extensions: files.flatMap(({ harness, file }) => extensionsOf(harness, file)),
		files: files.map(({ harness, file }) => fileOf(harness, file)),
		levels: texts(record(answer.choices).levels),
		roles: rolesOf(answer),
		hooks: list(hooks.rows, hookOf),
		unread,
	};
}

/** A skill of the kit. `piUnread`: servr then gives marks for Pi that it made from empty settings. */
function skillOf(skill: Json, piUnread: boolean): Skill {
	const [links, locks, hints] = [record(skill.links), record(skill.locks), record(skill.hints)];
	const cell = (harness: Harness) => ({
		on: harness === "pi" && piUnread ? null : links[harness] === true,
		lock: textOrNull(locks[harness]),
		hint: textOrNull(hints[harness]),
	});
	return {
		path: text(skill.path),
		name: text(skill.name),
		description: text(skill.description),
		cells: eachHarness(cell),
	};
}

/** The keys that name code which a harness loads: servr shows them and never changes them. */
const EXTENSION_KEYS: ReadonlySet<string> = new Set(["packages", "extensions", ...PLUGIN_KEYS]);

function extensionsOf(harness: Harness, file: Json): Extension[] {
	return list(file.keys, ({ key, value }) => ({ key, value })).flatMap(({ key, value }): Extension[] => {
		if (typeof key === "string" && PLUGIN_KEYS.has(key))
			return Object.entries(record(value)).map(([name, on]) => ({ harness, name, on: on === true, parts: null }));
		switch (key) {
			case "extensions":
				// Pi's list: `!` and `-` before a path leave it out.
				return texts(value).map((path) => ({ harness, name: path, on: !/^[!-]/.test(path), parts: null }));
			case "packages":
				return Array.isArray(value) ? value.map((entry) => packageOf(harness, entry)) : [];
			default:
				return [];
		}
	});
}

/**
 * A package of Pi: a source, or a source with a list that limits its extensions. Only an empty list surely loads none:
 * one that only leaves files out (`!`, `-`) starts from all the others (`applyPatterns` of Pi's package manager).
 */
function packageOf(harness: Harness, entry: unknown): Extension {
	if (typeof entry === "string") return { harness, name: entry, on: true, parts: null };
	const { source, extensions } = record(entry);
	if (!Array.isArray(extensions)) return { harness, name: text(source), on: true, parts: null };
	const parts = texts(extensions);
	return { harness, name: text(source), on: extensions.length > 0, parts };
}

function fileOf(harness: Harness, file: Json): SettingsFile {
	const values = new Map(list(file.keys, ({ key, value }) => [text(key), value] as const));
	const { state } = file;
	if (state !== "ok" && state !== "missing" && state !== "not valid") throw new SetupFailure("unreadable");
	return {
		harness,
		path: text(file.path),
		state,
		// Without the file no value is known, and "not set" would be one.
		settings:
			state === "not valid"
				? []
				: list(file.controls, (control) => settingOf(control, values.get(text(control.key)))).filter(
						({ key }) => !EXTENSION_KEYS.has(key),
					),
	};
}

function settingOf(row: Json, value: unknown): Setting {
	const lines = value === undefined ? null : valueLines(value);
	const control = controlOf(row);
	// A value with something taken out can't be written back; `levels` writes one entry and leaves the others.
	const hidden = control.kind !== "levels" && control.kind !== "read-only" && lines?.some(hasHidden) === true;
	const mixed = control.kind === "list" && Array.isArray(value) && value.some((item) => typeof item !== "string");
	return { key: text(row.key), lines, control: hidden ? { kind: "hidden" } : mixed ? { kind: "read-only" } : control };
}

/** The values of a switch: servr's kind `bool` is a choice of these. */
const BOOLEANS = ["true", "false"];

function isBoolean({ choices }: { readonly choices: readonly string[] }): boolean {
	return choices.length === BOOLEANS.length && choices.every((choice, at) => choice === BOOLEANS[at]);
}

function controlOf({ kind, choices, low, high }: Json): Control {
	switch (kind) {
		case "bool":
			return { kind: "choice", choices: BOOLEANS };
		case "choice":
			return { kind, choices: texts(choices) };
		case "int":
			if (typeof low !== "number" || typeof high !== "number") throw new SetupFailure("unreadable");
			return { kind, low, high };
		case "text":
		case "list":
		case "levels":
			return { kind };
		default:
			return { kind: "read-only" };
	}
}

/** A value as lines: an item or a member on each. */
function valueLines(value: unknown): string[] {
	const line = (item: unknown) => (typeof item === "string" ? item : JSON.stringify(item));
	if (Array.isArray(value)) return value.map(line);
	if (typeof value === "object" && value !== null)
		return Object.entries(value).map(([name, item]) => `${name}: ${line(item)}`);
	return [line(value)];
}

/** What servr calls a row of the start values in its table of models. */
const DEFAULT_ROW = "Harness default";

function rolesOf(answer: Json): Roles {
	const file = record(answer.modelsFile);
	const { state } = file;
	if (state !== "ok" && state !== "missing" && state !== "not valid") throw new SetupFailure("unreadable");
	const choices = record(answer.choices);
	const labels = record(answer.harnessLabels);
	const entries = list(file.current, (row) => ({
		entry: text(row.entry),
		harness: textOrNull(row.harness),
		...named(row),
	}));
	const at = (entry: string) => entry.lastIndexOf(".");
	return {
		path: text(file.path),
		state,
		roles: texts(choices.herdrRoles),
		slots: texts(choices.herdrSlots),
		cells: entries
			.filter(({ entry }) => !entry.startsWith("slot."))
			.map(({ entry, model, thinking }) => ({
				role: entry.slice(0, at(entry)),
				harness: entry.slice(at(entry) + 1),
				model,
				thinking,
			}))
			.filter(({ harness }) => !isLeftOut(harness)),
		filled: entries
			.filter(({ entry }) => entry.startsWith("slot."))
			.map(({ entry, ...row }) => ({ slot: entry.slice("slot.".length), ...row })),
		defaults: list(answer.models, (row) => ({ source: row.source, label: row.harness, ...named(row) }))
			.filter(({ source }) => source === DEFAULT_ROW)
			.map(({ label, model, thinking }) => ({
				harness: Object.keys(labels).find((name) => labels[name] === label),
				model,
				thinking,
			}))
			.filter(({ harness }) => !isLeftOut(harness))
			.map((row) => ({ ...row, harness: harnessOf(row.harness) })),
	};
}

function named({ model, thinking }: Json) {
	return { model: textOrNull(model), thinking: textOrNull(thinking) };
}

function hookOf(hook: Json): Hook {
	return {
		harness: harnessOf(hook.harness),
		group: text(hook.group),
		event: text(hook.event),
		matcher: textOrNull(hook.matcher),
		program: textOrNull(hook.program),
		on: hook.on === true,
	};
}

function linesOf(diff: unknown): Review["lines"] {
	if (!Array.isArray(diff)) throw new SetupFailure("unreadable");
	return diff.map((line: unknown) => {
		const [sign, words] = texts(line);
		if ((sign !== "-" && sign !== "+") || words === undefined) throw new SetupFailure("unreadable");
		return { sign, text: words };
	});
}

function harnessOf(value: unknown): Harness {
	const harness = HARNESSES.find((name) => name === value);
	if (harness === undefined) throw new SetupFailure("unreadable");
	return harness;
}

/** An object, or none for what servr leaves out. */
function record(value: unknown): Json {
	if (value === undefined || value === null) return {};
	if (typeof value !== "object" || Array.isArray(value)) throw new SetupFailure("unreadable");
	return value as Json;
}

function list<T>(value: unknown, of: (item: Json) => T): T[] {
	if (!Array.isArray(value)) throw new SetupFailure("unreadable");
	return value.map((item: unknown) => of(record(item)));
}

/** The texts of a list; what is no text is left out. */
function texts(value: unknown): string[] {
	return Array.isArray(value) ? value.filter((item: unknown) => typeof item === "string") : [];
}

function text(value: unknown): string {
	if (typeof value !== "string") throw new SetupFailure("unreadable");
	return value.toWellFormed();
}

function textOrNull(value: unknown): string | null {
	return typeof value === "string" ? value.toWellFormed() : null;
}
