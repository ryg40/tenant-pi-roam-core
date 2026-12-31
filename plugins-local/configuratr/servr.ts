// servr's Configuratr as this plugin uses it: its Python modules, run by `bridge.ts`, give every value and make every
// change. This file finds them, veils what they say and checks its form.

import { randomBytes } from "node:crypto";
import { access } from "node:fs/promises";
import { join } from "node:path";
import type { EpochMs } from "@earendil-works/pi-roam/v1";
import { BRIDGE } from "./bridge.ts";
import { eachHarness, HARNESSES, HAS_OFF_RECORD, isLeftOut } from "./harnesses.ts";
import type {
	Change,
	Choices,
	ControlKind,
	Copy,
	Explanation,
	ExplanationName,
	Harness,
	HarnessFacts,
	HerdrEntry,
	Hook,
	KnownList,
	ModelRow,
	ModelsFile,
	ModuleGroup,
	Modules,
	Review,
	Saved,
	SavedFile,
	SettingControl,
	SettingsFile,
	SettingsKey,
	Setup,
	Skill,
	Unread,
} from "./own.ts";
import { LineProcess, run, SetupFailure } from "./run.ts";
import { servrHere } from "./servr-here.ts";
import { hasHidden, veiledAll } from "./veil.ts";

/** The time of a read of files, of a run of the kit's inventory (servr gives it 60 s) and of a save. */
const TIME = { read: 40_000, inventory: 80_000, save: 60_000 } as const;

/** How long an interactive Python bridge worker stays warm after the last call. */
const WORKER_IDLE_MS = 60_000;

type Op =
	| "read"
	| "modules"
	| "known"
	| "explanation"
	| "preview"
	| "save"
	| "skills-preview"
	| "skills-save"
	| "saves"
	| "back-preview"
	| "back-save";

/**
 * Keeps one warm Python bridge process per server folder for interactive operations (`read`, `explanation`, `preview`,
 * `saves`, `save`) while running the slow kit inventory (`modules`) and the model lists (`known`) one-shot so they never
 * block interactive calls.
 */
export class ServrBridge {
	readonly #key = randomBytes(32).toString("hex");
	#configured: string | undefined;
	#serverPath: string | undefined;
	#worker: LineProcess | undefined;

	/** The setup of the agents without the accounts, which servr doesn't have. `folder`: the configured one. */
	async readSetup(folder: string | undefined): Promise<Setup> {
		return setupOf(record((await this.#ask(folder, "read")).answer));
	}

	/** The modules of the kit with their states now (one-shot so the slow inventory never blocks interactive ops). */
	async readModules(folder: string | undefined): Promise<Modules> {
		const answer = record((await this.#askOneShot(folder, "modules")).answer);
		return {
			catalog: fileStateOf(answer.catalog),
			groups: list(answer.groups, groupOf),
			error: textOrNull(answer.error),
		};
	}

	/** The known values of the model fields (one-shot: they run programs). None from a servr that has no such lists. */
	async readKnown(folder: string | undefined): Promise<KnownList[]> {
		const answer = record((await this.#askOneShot(folder, "known", { harnesses: HARNESSES })).answer);
		// A name that the veil changed is no name any more.
		const names = (value: unknown) => texts(value).filter((name) => !hasHidden(name));
		return list(answer.lists, (entry) => ({
			harness: harnessOf(entry.harness),
			short: names(entry.short),
			herdr: names(entry.herdr),
			groups: list(entry.groups, (group) => ({
				provider: text(group.provider),
				models: names(group.models),
			})).filter(({ provider }) => !hasHidden(provider)),
		}));
	}

	/** One explanation by id, read without running the inventory. `null` when unknown. */
	async readExplanation(folder: string | undefined, id: string): Promise<Explanation | null> {
		const { answer } = await this.#ask(folder, "explanation", { id });
		if (answer === null || answer === undefined) return null;
		const item = record(answer);
		return {
			id: text(item.id),
			name: text(item.name),
			title: text(item.title),
			description: text(item.description),
			when_on: text(item.when_on),
			when_off: text(item.when_off),
			needs: text(item.needs),
			docs: text(item.docs),
			guide: text(item.guide),
		};
	}

	/** What `change` would write now. */
	async review(folder: string | undefined, change: Change): Promise<Reviewed> {
		const [preview, saveOp] = opsOf(change);
		const body = bodyOf(change);
		const { answer: said, version, kit } = await this.#ask(folder, preview, body);
		const answer = record(said);
		const lines = linesOf(answer.diff);
		// The value that is there now, from the bytes that a save would replace: its owner can't see what would go.
		// Of a copy also the value that would come.
		if (
			change.kind !== "skill" &&
			(answer.scrubbed === true ||
				lines.some(({ sign, text: lineText }) => (sign === "-" || change.kind === "back") && hasHidden(lineText)))
		)
			throw new SetupFailure("hidden");
		return {
			op: saveOp,
			// The token of the bytes (and kit folder for a skill) that servr saw: a save with it is refused when they changed.
			body: { ...body, version: text(version), ...(change.kind === "skill" ? { kit: text(kit) } : {}) },
			path: text(answer.path),
			changed: answer.changed === true,
			lines,
			rest: answer.rest === true,
		};
	}

	/** servr's copies of `file` from before its last saves, the newest first. */
	async readCopies(folder: string | undefined, file: SavedFile): Promise<Copy[]> {
		const { answer } = await this.#ask(folder, "saves", { file, harnesses: HARNESSES });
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

	/** Makes a reviewed change. */
	async save(folder: string | undefined, { op, body }: Reviewed): Promise<Omit<Saved, "read">> {
		let answer: Json;
		try {
			answer = record((await this.#ask(folder, op, body)).answer);
		} catch (error) {
			// Only servr's refusal says that nothing was written.
			if (
				error instanceof SetupFailure &&
				["timeout", "failed", "too-large", "unreadable"].includes(error.failure.why)
			)
				throw new SetupFailure("unknown-end");
			throw error;
		}
		return {
			path: text(answer.path),
			changed: answer.changed === true,
			diff: Array.isArray(answer.diff) ? linesOf(answer.diff) : [],
			backup: textOrNull(answer.backup),
			notDone: texts(answer.notDone),
			failed: texts(answer.failed),
			error: textOrNull(answer.error),
		};
	}

	/** Shortens the idle timeout when no page currently holds `SetupReads`. */
	idleSoon(ms: number): void {
		this.#worker?.idleSoon(ms);
	}

	/** Closes any running Python worker immediately. */
	close(): void {
		this.#worker?.close();
		this.#worker = undefined;
		this.#serverPath = undefined;
	}

	async #workerFor(folder: string | undefined): Promise<LineProcess> {
		if (this.#worker !== undefined && this.#configured === folder) return this.#worker;
		const resolved = await serverFolder(folder);
		if (this.#worker !== undefined && this.#serverPath === resolved) {
			this.#configured = folder;
			return this.#worker;
		}
		this.#worker?.close();
		const initLine = JSON.stringify({ server: resolved, key: this.#key });
		const worker = new LineProcess("python3", ["-I", "-B", "-c", BRIDGE], initLine, WORKER_IDLE_MS);
		this.#configured = folder;
		this.#serverPath = resolved;
		this.#worker = worker;
		return worker;
	}

	async #ask(
		folder: string | undefined,
		op: Op,
		body?: object,
	): Promise<{ readonly answer: unknown; readonly version: unknown; readonly kit: unknown }> {
		const worker = await this.#workerFor(folder);
		const timeoutMs = op.endsWith("save") ? TIME.save : TIME.read;
		const stdout = await worker.call(JSON.stringify({ op, body }), timeoutMs);
		return parseBridgeLine(stdout, () => worker.reset());
	}

	async #askOneShot(
		folder: string | undefined,
		op: Op,
		body?: object,
	): Promise<{ readonly answer: unknown; readonly version: unknown; readonly kit: unknown }> {
		const resolved =
			this.#serverPath !== undefined && this.#configured === folder ? this.#serverPath : await serverFolder(folder);
		const initLine = JSON.stringify({ server: resolved, key: this.#key });
		const reqLine = JSON.stringify({ op, body });
		const stdout = await run("python3", ["-I", "-B", "-c", BRIDGE], {
			timeoutMs: TIME.inventory,
			input: `${initLine}\n${reqLine}\n`,
		});
		return parseBridgeLine(stdout);
	}
}

function parseBridgeLine(
	stdout: string,
	onFramingError?: () => void,
): { readonly answer: unknown; readonly version: unknown; readonly kit: unknown } {
	let said: Json;
	try {
		said = record(JSON.parse(stdout));
	} catch {
		onFramingError?.();
		throw new SetupFailure("unreadable");
	}
	if (said.kind === "refused") throw new SetupFailure("refused", text(said.message));
	return { answer: veiledAll(said.answer), version: said.version, kit: said.kit };
}

/** servr's words for a change, and what saves exactly that change while its files stay as they are. */
export type Reviewed = Omit<Review, "ticket"> & { readonly op: Op; readonly body: object };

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

/** The body of servr's request for `change` (`configuratr_write.py` `check_request`, `configuratr_skills.py`). */
function bodyOf(change: Change): object {
	switch (change.kind) {
		case "skill":
			return { changes: [{ skill: change.path, harness: change.harness, on: change.on }] };
		case "setting":
			return {
				file: change.harness,
				key: change.key,
				...(change.entry === null ? {} : { entry: change.entry }),
				value: change.value,
			};
		case "role":
			return {
				file: "herdr",
				key: "roles",
				entry: `${change.role}.${change.harness}`,
				value:
					change.value === null
						? null
						: {
								model: change.value.model,
								...(change.value.thinking === null ? {} : { thinking: change.value.thinking }),
							},
			};
		case "slot":
			return {
				file: "herdr",
				key: "roles",
				entry: `slot.${change.slot}`,
				value:
					change.value === null
						? null
						: {
								harness: change.value.harness,
								model: change.value.model,
								...(change.value.thinking === null ? {} : { thinking: change.value.thinking }),
							},
			};
		case "back":
			return { file: change.file, copy: change.copy, harnesses: HARNESSES };
	}
}

/** The folder of servr's modules: in the configured one, or in the one on this computer. */
async function serverFolder(folder: string | undefined): Promise<string> {
	if (folder !== undefined) {
		if (await hasModules(folder)) return join(folder, "server");
		throw new SetupFailure("no-servr", folder);
	}
	const found = await servrHere(SERVR_MODULE);
	if (found === undefined) throw new SetupFailure("no-servr");
	return join(found, "server");
}

/** Whether there is a servr to ask, or a setting that names one: what is wrong with a setting, the page says. */
export async function hasServr(folder: string | undefined): Promise<boolean> {
	return folder !== undefined || (await servrHere(SERVR_MODULE)) !== undefined;
}

/** The module that makes a folder one of servr for this plugin. */
const SERVR_MODULE = "configuratr_write.py";

function hasModules(folder: string): Promise<boolean> {
	return access(join(folder, "server", SERVR_MODULE)).then(
		() => true,
		() => false,
	);
}

// What servr's modules say is checked here, field by field: they are another program with versions of its own.

type Json = { readonly [member: string]: unknown };

function setupOf(answer: Json): Setup {
	const rawSettings = list(answer.settings, (file) => file).filter(({ harness }) => !isLeftOut(harness));
	const settings = rawSettings.map(settingsFileOf);
	const piUnread = settings.some(({ harness, state }) => harness === "pi" && state === "not valid");
	const hooks = record(answer.hooks);
	const unread: Unread[] = [
		...settings
			.filter((file) => file.state === "not valid")
			.map(({ harness, path }) => ({ harness, part: "settings" as const, path })),
		...list(hooks.broken, ({ harness, path }) => ({
			harness: harnessOf(harness),
			part: "hooks" as const,
			path: text(path),
		})),
	];
	const labels = record(answer.harnessLabels);
	const keptLabels = new Set(
		Object.entries(labels)
			.filter(([id]) => !isLeftOut(id))
			.map(([, label]) => label),
	);
	const harnesses: HarnessFacts[] = list(answer.harnesses, (entry) => entry)
		.filter(({ id }) => !isLeftOut(id))
		.map((entry) => ({
			id: harnessOf(entry.id),
			short: text(entry.short),
			levels: texts(entry.levels),
			lowest: textOrNull(entry.lowest),
		}));
	const choices = choicesOf(answer.choices);
	return {
		host: text(answer.host),
		note: textOrNull(answer.note) ?? "",
		catalog: fileStateOf(answer.catalog),
		harnesses,
		settings,
		skills: list(answer.skills, (item) => skillOf(item, piUnread)),
		skillsEditable: answer.skillsEditable === true,
		skillsOff: HAS_OFF_RECORD ? textOrNull(answer.skillsOff) : null,
		models: list(answer.models, modelRowOf).filter(
			(row) => row.harness === null || !isLeftOutLabel(row.harness, keptLabels, labels),
		),
		modelsFile: modelsFileOf(answer.modelsFile),
		choices,
		explanations: list(answer.explanations, explanationNameOf),
		hooks: list(hooks.rows, hookOf),
		unread,
	};
}

function isLeftOutLabel(label: string, keptLabels: ReadonlySet<unknown>, allLabels: Json): boolean {
	if (keptLabels.has(label)) return false;
	return Object.entries(allLabels).some(([id, value]) => value === label && isLeftOut(id));
}

function groupOf(group: Json): ModuleGroup {
	return {
		id: textOrNull(group.id),
		title: textOrNull(group.title),
		items: list(group.items, (item) => ({
			name: text(item.name),
			title: text(item.title),
			state: text(item.state),
			kind: text(item.kind),
			installed: textOrNull(item.installed),
			pinned: textOrNull(item.pinned),
			explain: text(item.explain),
		})),
	};
}

function settingsFileOf(file: Json): SettingsFile {
	const harness = harnessOf(file.harness);
	const state = fileStateOf(file.state);
	const controls = list(file.controls, controlOf);
	const keys: SettingsKey[] =
		state === "not valid"
			? []
			: list(file.keys, (row) => ({
					key: text(row.key),
					valueJson: JSON.stringify(row.value ?? null),
					explain: text(row.explain),
				}));
	const compactModels = typeof file.compactModels === "number" ? file.compactModels : undefined;
	return {
		harness,
		label: text(file.label),
		path: text(file.path),
		state,
		keys,
		...(compactModels === undefined ? {} : { compactModels }),
		controls,
	};
}

const CONTROL_KINDS: readonly ControlKind[] = ["text", "bool", "int", "choice", "list", "levels", "read-only"];

function controlOf(row: Json): SettingControl {
	const kind = CONTROL_KINDS.find((one) => one === row.kind);
	if (kind === undefined) throw new SetupFailure("unreadable");
	const choices = Array.isArray(row.choices) ? texts(row.choices) : undefined;
	const low = typeof row.low === "number" ? row.low : undefined;
	const high = typeof row.high === "number" ? row.high : undefined;
	return {
		key: text(row.key),
		explain: text(row.explain),
		kind,
		...(choices === undefined ? {} : { choices }),
		...(low === undefined ? {} : { low }),
		...(high === undefined ? {} : { high }),
	};
}

function skillOf(skill: Json, piUnread: boolean): Skill {
	const [links, locks, hints] = [record(skill.links), record(skill.locks), record(skill.hints)];
	return {
		name: text(skill.name),
		description: text(skill.description),
		path: text(skill.path),
		explain: text(skill.explain),
		links: eachHarness((harness) => (harness === "pi" && piUnread ? null : links[harness] === true)),
		locks: eachHarness((harness) => textOrNull(locks[harness])),
		hints: eachHarness((harness) => textOrNull(hints[harness])),
	};
}

function modelRowOf(row: Json): ModelRow {
	return {
		source: text(row.source),
		role: text(row.role),
		harness: textOrNull(row.harness),
		model: textOrNull(row.model),
		thinking: textOrNull(row.thinking),
		explain: text(row.explain),
	};
}

function modelsFileOf(value: unknown): ModelsFile {
	const file = record(value);
	const current: HerdrEntry[] = list(file.current, (row) => ({
		entry: text(row.entry),
		harness: textOrNull(row.harness),
		model: textOrNull(row.model),
		thinking: textOrNull(row.thinking),
	})).filter(({ entry, harness }) => {
		if (entry.startsWith("slot.")) return harness === null || !isLeftOut(harness);
		const dot = entry.lastIndexOf(".");
		return dot < 0 || !isLeftOut(entry.slice(dot + 1));
	});
	return {
		path: text(file.path),
		state: fileStateOf(file.state),
		current,
	};
}

function choicesOf(value: unknown): Choices {
	const choices = record(value);
	const rawHarnesses = texts(choices.herdrHarnesses).filter((name) => !isLeftOut(name));
	return {
		levels: texts(choices.levels),
		herdrRoles: texts(choices.herdrRoles),
		herdrHarnesses: rawHarnesses.map(harnessOf),
		herdrSlots: texts(choices.herdrSlots),
	};
}

function explanationNameOf(item: Json): ExplanationName {
	return { id: text(item.id), name: text(item.name), title: text(item.title) };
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

function fileStateOf(value: unknown): "ok" | "missing" | "not valid" {
	if (value === "ok" || value === "missing" || value === "not valid") return value;
	throw new SetupFailure("unreadable");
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
	if (value === undefined || value === null) return [];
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
