// What `configuratr-ui.js` gives and asks for: servr's Configuratr page as a part of another page. The file is generated
// by `build.mjs`; this one is written by hand beside `src/mount.ts`.

import type {
	Accounts,
	Choices,
	Copy,
	DiffLine,
	Explanation,
	ExplanationName,
	FileState,
	HarnessFacts,
	Hook,
	KnownList,
	ModelRow,
	ModelsFile,
	ModuleGroup,
	SavedFile,
	SettingControl,
	SettingsFile,
	Skill,
	Unread,
} from "../own.ts";

export type { HarnessFacts, SettingControl as ControlSpec };

/** Inventory shape matching servr's `ConfiguratrInventory` (`app/src/lib/client/configuratr.ts`). */
export type InventoryData = {
	readonly edit: boolean;
	readonly host: string;
	readonly time: string;
	readonly note: string;
	readonly catalog: FileState;
	readonly inventoryError: string | null;
	readonly harnessLabels: Readonly<Record<string, string>>;
	readonly harnesses: readonly HarnessFacts[];
	readonly groups: readonly ModuleGroup[];
	readonly settings: readonly (Omit<SettingsFile, "keys" | "controls"> & {
		readonly keys: readonly { readonly key: string; readonly value: unknown; readonly explain: string }[];
		readonly controls?: readonly SettingControl[];
	})[];
	readonly skills: readonly (Omit<Skill, "links" | "locks" | "hints"> & {
		readonly links: Readonly<Record<string, boolean | null>>;
		readonly locks?: Readonly<Record<string, string | null>>;
		readonly hints?: Readonly<Record<string, string | null>>;
	})[];
	readonly models: readonly ModelRow[];
	readonly modelsFile: ModelsFile;
	readonly explanations: readonly ExplanationName[];
	readonly choices?: Choices;
	/** The known values of the model fields, for each harness whose list was read. */
	readonly known?: readonly KnownList[];
	readonly skillsVersion?: string;
	readonly skillsOff?: string | null;
};

/** Plugin extras displayed after servr's Modules section. */
export type ExtraData = {
	readonly hookHarnesses: readonly string[];
	readonly hooks: readonly Hook[];
	readonly accounts: readonly {
		readonly service: Accounts["service"];
		readonly accounts: Accounts["accounts"];
		readonly failure: string | null;
	}[];
	readonly serviceNames: Readonly<Record<string, string>>;
	readonly unread: readonly Unread[];
	readonly files: readonly {
		readonly file: SavedFile;
		readonly label: string;
		readonly path: string;
		readonly state: FileState;
	}[];
	readonly modulesReading: boolean;
	readonly accountsReading: boolean;
	readonly copiesGen?: number;
};

/** An answer, or why there is none. */
export type Answer<Value> =
	| { readonly ok: true; readonly value: Value }
	| {
			readonly ok: false;
			readonly error: {
				readonly kind: "network" | "status" | "decode" | "login";
				readonly status?: number;
				readonly message: string;
				readonly body?: unknown;
			};
	  };

/** Preview response from the server (version is the single-use review ticket UUID, never the file HMAC). */
export type PreviewResult = {
	readonly path: string;
	readonly changed: boolean;
	readonly diff: readonly (readonly [string, string])[];
	readonly version?: string;
};

/** Save response from the server. */
export type SaveResult = {
	readonly path: string;
	readonly changed: boolean;
	readonly diff: readonly (readonly [string, string])[];
	readonly backup?: string | null;
	readonly error?: string | null;
	readonly notDone?: readonly string[];
	readonly failed?: readonly string[];
};

/** Preview of restoring a backup copy. */
export type BackReview = {
	readonly id: string;
	readonly path: string;
	readonly changed: boolean;
	readonly lines: readonly DiffLine[];
	readonly rest: boolean;
};

/** Result of restoring a backup copy. */
export type BackSaveResult =
	| { readonly ok: true; readonly backup: string | null; readonly problem: string | null; readonly changed: boolean }
	| { readonly ok: false; readonly unknown: boolean; readonly message: string };

/** What the mounted Configuratr page asks of the plugin. */
export type Source = {
	/** Reads a fresh inventory from the server (`afterSave`: only the automatic follow-up read may reuse the post-save read). */
	readonly inventory: (afterSave?: boolean) => Promise<Answer<InventoryData>>;
	/** Current plugin extras matching the latest inventory. */
	readonly extras: () => ExtraData;
	/** Fetches one explanation on demand. */
	readonly explanation: (id: string) => Promise<Answer<Explanation>>;
	/** Previews one settings or Herdr role change. */
	readonly previewChange: (body: {
		readonly file: string;
		readonly key: string;
		readonly entry?: string;
		readonly value: unknown;
	}) => Promise<Answer<PreviewResult>>;
	/** Previews one skill change. */
	readonly previewSkills: (body: {
		readonly changes: readonly { readonly skill: string; readonly harness: string; readonly on: boolean }[];
		readonly version: string;
	}) => Promise<Answer<PreviewResult>>;
	/** Saves a previously previewed change (single-use opaque id). */
	readonly save: (action: "save" | "skills/save", body: { readonly version: string }) => Promise<Answer<SaveResult>>;
	/** Lists backup copies of a writable file. */
	readonly copies: (file: SavedFile) => Promise<Answer<readonly Copy[]>>;
	/** Previews restoring one backup copy. */
	readonly reviewBack: (file: SavedFile, copy: string) => Promise<Answer<BackReview>>;
	/** Applies a previously previewed copy restore. */
	readonly saveBack: (id: string) => Promise<BackSaveResult>;
};

/** Draws servr's Configuratr page into `root`, which is empty. `marked`: Pi Roam's host `marked` module. */
export function mountConfiguratr(
	root: ShadowRoot,
	source: Source,
	first: InventoryData,
	extra: ExtraData,
	initialSection: string | null,
	marked?: unknown,
): {
	readonly update: (data: InventoryData, extra: ExtraData, goodRead?: boolean) => void;
	readonly reveal: (id: string) => void;
	readonly unmount: () => void;
};
