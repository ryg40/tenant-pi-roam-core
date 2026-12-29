// Answers what servr's Configuratr page asks, from what the Pi's page holds and with the calls of the plugin.
// Never exposes the file HMAC version tokens to the generated UI (only the single-use review ticket UUID reaches it).

import { isChordError } from "@earendil-works/pi-roam/v1";
import { HARNESS_NAMES, HOOK_HARNESSES, SERVICE_NAMES } from "./harnesses.ts";
import { failureText } from "./messages.ts";
import type {
	Accounts,
	Change,
	Copy,
	Explanation,
	Failure,
	KnownList,
	Modules,
	RefreshResult,
	Saved,
	SavedFile,
	SettingValue,
	Setup,
} from "./own.ts";
import type {
	Answer,
	BackReview,
	BackSaveResult,
	ExtraData,
	InventoryData,
	PreviewResult,
	SaveResult,
	Source,
} from "./servr-ui/configuratr-ui.d.ts";

/** One reading state of `AgentSetup.read`, `AgentSetup.accounts`, or `KitModules.read`. */
export type ReadOf<T> =
	| { readonly kind: "reading" }
	| { readonly kind: "failed"; readonly failure: Failure }
	| {
			readonly kind: "read";
			readonly value: T;
			readonly failure: Failure | null;
	  };

/** What the Pi's page calls on the plugin's `AgentSetup` and `KitModules` holds. */
export type Calls = {
	readonly refresh: () => Promise<Called<RefreshResult>>;
	readonly refreshModules: () => Promise<void>;
	readonly explanation: (id: string) => Promise<Called<Explanation | null>>;
	readonly review: (change: Change) => Promise<
		Called<{
			readonly ticket: string;
			readonly path: string;
			readonly changed: boolean;
			readonly lines: readonly { readonly sign: "-" | "+"; readonly text: string }[];
			readonly rest: boolean;
		}>
	>;
	readonly copies: (file: SavedFile) => Promise<Called<readonly Copy[]>>;
	readonly save: (ticket: string) => Promise<SaveCallResult>;
};

type Called<Value> =
	| { readonly kind: "done"; readonly value: Value }
	| { readonly kind: "failed"; readonly error: string };

export type SaveCallResult =
	| { readonly kind: "done"; readonly value: Saved }
	| { readonly kind: "failed"; readonly refused: boolean; readonly error: string };

/** Whether a Chord error from `AgentSetup.save` is a definite pre-write refusal rather than an unknown outcome. */
export function isDefiniteSaveRefusal(error: unknown): boolean {
	return (
		isChordError(error) &&
		error.code === "invalid" &&
		/^configuratr: (refused|hidden|no-review|busy)\b/.test(error.message)
	);
}

/** Converts a timestamp to servr's UTC display text. */
function stampOf(ms: number): string {
	return `${new Date(ms).toISOString().replace("T", " ").slice(0, 19)} UTC`;
}

function parseSettings(settings: Setup["settings"]): InventoryData["settings"] {
	return settings.map(({ keys, ...file }) => ({
		...file,
		keys: keys.map(({ key, valueJson, explain }) => ({ key, value: JSON.parse(valueJson) as unknown, explain })),
	}));
}

/** Builds servr's `ConfiguratrInventory` from the plugin's `Setup` and `KitModules` states. */
export function inventoryOf(
	setup: Setup,
	setupAt: number,
	modules: ReadOf<Modules>,
	modulesAt: number | null,
	known: readonly KnownList[],
	parsedSettings: InventoryData["settings"] = parseSettings(setup.settings),
): InventoryData {
	const harnessLabels = Object.fromEntries(setup.harnesses.map(({ id }) => [id, HARNESS_NAMES[id]]));
	const groups = modules.kind === "read" ? modules.value.groups : [];
	const lastModulesAt = modulesAt ?? setupAt;
	const inventoryError =
		modules.kind === "failed"
			? failureText(modules.failure)
			: modules.kind === "read"
				? modules.failure !== null
					? `Refresh failed; showing the last modules (${stampOf(lastModulesAt)}): ${failureText(modules.failure)}`
					: modules.value.error
				: null;
	const catalog = modules.kind === "read" ? modules.value.catalog : setup.catalog;
	const time = stampOf(setupAt);
	return {
		edit: true,
		host: setup.host,
		time,
		note: setup.note,
		catalog,
		inventoryError,
		harnessLabels,
		harnesses: setup.harnesses,
		groups,
		settings: parsedSettings,
		skills: setup.skills,
		models: setup.models,
		modelsFile: setup.modelsFile,
		explanations: setup.explanations,
		choices: setup.choices,
		known,
		// Never expose the server's HMAC token: a non-secret sentinel enables servr's checkboxes when editable.
		...(setup.skillsEditable ? { skillsVersion: "server-managed" } : {}),
		skillsOff: setup.skillsOff,
	};
}

/** Builds the plugin extras (`Hooks`, `Accounts`, `Last saves`) displayed after servr's `Modules`. */
export function extraOf(
	setup: Setup,
	accounts: ReadOf<readonly Accounts[]>,
	modules: ReadOf<Modules>,
	copiesGen = 0,
): ExtraData {
	const files: ExtraData["files"] = [
		...setup.settings.map((file) => ({
			file: file.harness,
			label: file.label,
			path: file.path,
			state: file.state,
		})),
		{
			file: "herdr",
			label: "Herdr models",
			path: setup.modelsFile.path,
			state: setup.modelsFile.state,
		},
	];
	return {
		hookHarnesses: HOOK_HARNESSES,
		hooks: setup.hooks,
		accounts:
			accounts.kind === "read"
				? accounts.value.map((group) => ({
						service: group.service,
						accounts: group.accounts,
						failure: group.failure === null ? null : failureText(group.failure),
					}))
				: [],
		serviceNames: SERVICE_NAMES,
		unread: setup.unread,
		files,
		modulesReading: modules.kind === "reading",
		accountsReading: accounts.kind === "reading",
		copiesGen,
	};
}

function settingValueOf(value: unknown): { readonly ok: true; readonly value: SettingValue } | { readonly ok: false } {
	if (value === null || value === undefined) return { ok: true, value: null };
	if (typeof value === "string" || typeof value === "boolean" || typeof value === "number") return { ok: true, value };
	if (Array.isArray(value) && value.every((item) => typeof item === "string")) return { ok: true, value };
	return { ok: false };
}

function roleValueOf(value: unknown): { model: string; thinking: string | null } | null {
	if (value === null || typeof value !== "object") return null;
	const raw = value as { model?: unknown; thinking?: unknown };
	if (typeof raw.model !== "string") return null;
	return { model: raw.model, thinking: typeof raw.thinking === "string" ? raw.thinking : null };
}

function slotValueOf(
	value: unknown,
	harnesses: readonly string[],
): { harness: Setup["harnesses"][number]["id"]; model: string; thinking: string | null } | null {
	if (value === null || typeof value !== "object") return null;
	const raw = value as { harness?: unknown; model?: unknown; thinking?: unknown };
	const harness = harnesses.find((name) => name === raw.harness);
	if (harness === undefined || typeof raw.model !== "string") return null;
	return {
		harness: harness as Setup["harnesses"][number]["id"],
		model: raw.model,
		thinking: typeof raw.thinking === "string" ? raw.thinking : null,
	};
}

/** The source answering servr's compiled Configuratr page over the plugin's live holds. */
export class Desk implements Source {
	readonly #calls: () => Calls;
	readonly #waiting = new Set<{ readonly at: number; readonly done: () => void }>();
	// Bounded per-mount cache of backup listings (at most 4 writable files); cleared on state change/reload/unmount.
	readonly #copiesCache = new Map<SavedFile, readonly Copy[]>();
	#postSave: RefreshResult | null = null;
	#copiesGen = 0;
	#disposed = false;
	#setup: Setup;
	#parsedSettings: InventoryData["settings"];
	#setupAt: number;
	#setupFailure: Failure | null = null;
	#accounts: ReadOf<readonly Accounts[]>;
	#modules: ReadOf<Modules>;
	#modulesAt: number | null;
	#known: readonly KnownList[];

	constructor(
		calls: () => Calls,
		setup: Setup,
		setupAt: number,
		accounts: ReadOf<readonly Accounts[]>,
		modules: ReadOf<Modules>,
		modulesAt: number | null,
		known: readonly KnownList[],
	) {
		this.#calls = calls;
		this.#setup = setup;
		this.#parsedSettings = parseSettings(setup.settings);
		this.#setupAt = setupAt;
		this.#accounts = accounts;
		this.#modules = modules;
		this.#modulesAt = modulesAt;
		this.#known = known;
	}

	/** Receives the latest `setup`, `accounts`, `modules` and `known` snapshots from React; returns the updated payloads. */
	show(
		setup: Setup,
		setupAt: number,
		setupFailure: Failure | null,
		accounts: ReadOf<readonly Accounts[]>,
		modules: ReadOf<Modules>,
		modulesAt: number | null,
		known: readonly KnownList[],
	): { readonly inventory: InventoryData; readonly extra: ExtraData; readonly goodRead: boolean } {
		const goodRead = setupAt !== this.#setupAt;
		if (setup !== this.#setup) this.#parsedSettings = parseSettings(setup.settings);
		if (goodRead) {
			this.#copiesCache.clear();
			this.#copiesGen += 1;
		}
		const fell = setupAt < this.#setupAt;
		this.#setup = setup;
		this.#setupAt = setupAt;
		this.#setupFailure = setupFailure;
		this.#accounts = accounts;
		this.#modules = modules;
		this.#modulesAt = modulesAt;
		this.#known = known;
		if (fell) this.#postSave = null;
		if (goodRead) {
			for (const waiter of [...this.#waiting]) {
				if (fell || this.#setupAt >= waiter.at) waiter.done();
			}
		}
		return {
			inventory: this.#inventory(),
			extra: extraOf(this.#setup, this.#accounts, this.#modules, this.#copiesGen),
			goodRead,
		};
	}

	/** Releases pending waits when the connection drops or the page locks so a restarted server never hangs them. */
	disconnected(): void {
		this.#postSave = null;
		for (const waiter of [...this.#waiting]) waiter.done();
		this.#waiting.clear();
	}

	/** Releases caches and resolves any waiters when the view unmounts. */
	dispose(): void {
		this.#disposed = true;
		this.#copiesCache.clear();
		for (const waiter of [...this.#waiting]) waiter.done();
		this.#waiting.clear();
	}

	extras(): ExtraData {
		return extraOf(this.#setup, this.#accounts, this.#modules, this.#copiesGen);
	}

	async inventory(afterSave = false): Promise<Answer<InventoryData>> {
		const postSave = this.#postSave;
		this.#postSave = null;
		// Only the automatic follow-up read right after a save may reuse the post-save read; manual Reload always reads.
		if (afterSave && postSave !== null) {
			if (postSave.failure !== null) {
				return { ok: false, error: { kind: "status", message: failureText(postSave.failure) } };
			}
			if (postSave.readAt !== null) await this.#waitForReadAt(postSave.readAt);
			return this.#currentInventory();
		}
		this.#copiesCache.clear();
		this.#copiesGen += 1;
		// Start refreshing modules and model lists in the background without blocking the settings reload.
		void this.#calls().refreshModules();
		const called = await this.#calls().refresh();
		if (called.kind === "failed") return { ok: false, error: { kind: "network", message: called.error } };
		if (called.value.failure !== null) {
			return { ok: false, error: { kind: "status", message: failureText(called.value.failure) } };
		}
		if (called.value.readAt !== null) await this.#waitForReadAt(called.value.readAt);
		return this.#currentInventory();
	}

	async explanation(id: string): Promise<Answer<Explanation>> {
		const called = await this.#calls().explanation(id);
		if (called.kind === "failed") return { ok: false, error: { kind: "network", message: called.error } };
		if (called.value === null) return { ok: false, error: { kind: "status", status: 404, message: "Not found." } };
		return { ok: true, value: called.value };
	}

	async previewChange(body: {
		readonly file: string;
		readonly key: string;
		readonly entry?: string;
		readonly value: unknown;
	}): Promise<Answer<PreviewResult>> {
		const change = this.#changeOf(body);
		if (change === null) return { ok: false, error: { kind: "status", status: 400, message: "Invalid change." } };
		return this.#review(change);
	}

	async previewSkills(body: {
		readonly changes: readonly { readonly skill: string; readonly harness: string; readonly on: boolean }[];
		readonly version: string;
	}): Promise<Answer<PreviewResult>> {
		if (body.changes.length !== 1) {
			return {
				ok: false,
				error: { kind: "status", status: 400, message: "Only one skill change can be reviewed at a time." },
			};
		}
		const [item] = body.changes;
		const harness = this.#harnessOf(item?.harness);
		if (item === undefined || harness === undefined) {
			return { ok: false, error: { kind: "status", status: 400, message: "Unknown harness." } };
		}
		return this.#review({ kind: "skill", path: item.skill, harness, on: item.on });
	}

	async save(_action: "save" | "skills/save", body: { readonly version: string }): Promise<Answer<SaveResult>> {
		const called = await this.#calls().save(body.version);
		this.#copiesCache.clear();
		this.#copiesGen += 1;
		if (called.kind === "failed") {
			this.#postSave = null;
			return {
				ok: false,
				error: called.refused
					? { kind: "status", status: 409, message: called.error }
					: { kind: "network", message: called.error },
			};
		}
		const { path, changed, diff, backup, error, notDone, failed, read } = called.value;
		this.#postSave = read;
		return {
			ok: true,
			value: {
				path,
				changed,
				diff: diff.map((line) => [line.sign, line.text] as const),
				backup,
				error,
				notDone,
				failed,
			},
		};
	}

	async copies(file: SavedFile): Promise<Answer<readonly Copy[]>> {
		const cached = this.#copiesCache.get(file);
		if (cached !== undefined) return { ok: true, value: cached };
		const gen = this.#copiesGen;
		const called = await this.#calls().copies(file);
		if (called.kind === "failed") return { ok: false, error: { kind: "network", message: called.error } };
		if (!this.#disposed && gen === this.#copiesGen) this.#copiesCache.set(file, called.value);
		return { ok: true, value: called.value };
	}

	async reviewBack(file: SavedFile, copy: string): Promise<Answer<BackReview>> {
		const called = await this.#calls().review({ kind: "back", file, copy });
		if (called.kind === "failed") return { ok: false, error: { kind: "status", status: 409, message: called.error } };
		const { ticket, path, changed, lines, rest } = called.value;
		return { ok: true, value: { id: ticket, path, changed, lines, rest } };
	}

	async saveBack(id: string): Promise<BackSaveResult> {
		const called = await this.#calls().save(id);
		this.#copiesCache.clear();
		this.#copiesGen += 1;
		if (called.kind === "failed") {
			this.#postSave = null;
			return {
				ok: false,
				unknown: !called.refused,
				message: called.refused ? called.error : "Save result unknown: Reload to read the file.",
			};
		}
		const { backup, error, notDone, failed, changed, read } = called.value;
		const problem = error ?? (failed.length > 0 ? failed.join("; ") : notDone.length > 0 ? notDone.join("; ") : null);
		this.#postSave = problem === null ? read : null;
		return { ok: true, backup, problem, changed };
	}

	#currentInventory(): Answer<InventoryData> {
		if (this.#setupFailure !== null) {
			return { ok: false, error: { kind: "status", message: failureText(this.#setupFailure) } };
		}
		return {
			ok: true,
			value: this.#inventory(),
		};
	}

	#inventory(): InventoryData {
		return inventoryOf(this.#setup, this.#setupAt, this.#modules, this.#modulesAt, this.#known, this.#parsedSettings);
	}

	async #review(change: Change): Promise<Answer<PreviewResult>> {
		const called = await this.#calls().review(change);
		if (called.kind === "failed") return { ok: false, error: { kind: "status", status: 409, message: called.error } };
		const { ticket, path, changed, lines } = called.value;
		const version = changed ? ticket : undefined;
		return {
			ok: true,
			value: {
				path,
				changed,
				diff: lines.map((line) => [line.sign, line.text] as const),
				...(version === undefined ? {} : { version }),
			},
		};
	}

	#changeOf(body: {
		readonly file: string;
		readonly key: string;
		readonly entry?: string;
		readonly value: unknown;
	}): Change | null {
		if (body.file === "herdr") {
			const entry = body.entry ?? "";
			if (entry.startsWith("slot.")) {
				const slot = entry.slice("slot.".length);
				const harnessIds = this.#setup.harnesses.map(({ id }) => id);
				const value = body.value === null ? null : slotValueOf(body.value, harnessIds);
				if (body.value !== null && value === null) return null;
				return { kind: "slot", slot, value };
			}
			const dot = entry.lastIndexOf(".");
			if (dot < 0) return null;
			const role = entry.slice(0, dot);
			const harness = this.#harnessOf(entry.slice(dot + 1));
			if (harness === undefined) return null;
			const value = body.value === null ? null : roleValueOf(body.value);
			if (body.value !== null && value === null) return null;
			return { kind: "role", role, harness, value };
		}
		const harness = this.#harnessOf(body.file);
		if (harness === undefined) return null;
		const parsed = settingValueOf(body.value);
		if (!parsed.ok) return null;
		return {
			kind: "setting",
			harness,
			key: body.key,
			entry: body.entry ?? null,
			value: parsed.value,
		};
	}

	#harnessOf(name: string | undefined): Setup["harnesses"][number]["id"] | undefined {
		if (name === undefined) return undefined;
		return this.#setup.harnesses.find(({ id }) => id === name)?.id;
	}

	/**
	 * Waits for React's `useLayoutEffect` (`show()`) to commit `at`. Because Chord settles `refresh`/`save` after its
	 * state commits reach the page, `show()` either already ran or fires on the next commit; `dispose()` resolves on unmount.
	 */
	#waitForReadAt(at: number): Promise<void> {
		if (this.#disposed || this.#setupAt >= at) return Promise.resolve();
		return new Promise((resolve) => {
			const done = () => {
				this.#waiting.delete(waiter);
				resolve();
			};
			const waiter = { at, done };
			this.#waiting.add(waiter);
		});
	}
}
