// Stands in for servr's `lib/client/configuratr.ts`: the same calls and shapes, answered by the plugin over its
// signed-in owner-only connection instead of servr's HTTP routes or `effect` schemas.

import type { Explanation } from "../../own.ts";
import type { RequestOptions } from "./client-http.ts";
import type { ControlSpec, HarnessFacts, InventoryData, Source } from "./types.ts";

function sourceOf(options?: RequestOptions): Source {
	if (options?.source === undefined) throw new Error("configuratr: missing mount source");
	return options.source;
}

export type ConfiguratrControl = ControlSpec;
export type ConfiguratrHarness = HarnessFacts;
export type ConfiguratrInventory = InventoryData;
export type ConfiguratrExplanation = Explanation;
export type ConfiguratrSettingsFile = InventoryData["settings"][number];
export type ConfiguratrSkill = InventoryData["skills"][number];
export type ConfiguratrHerdrEntry = NonNullable<InventoryData["modelsFile"]["current"]>[number];
export type ConfiguratrKnownList = NonNullable<InventoryData["known"]>[number];
export type DiffLine = readonly [string, string];
export type ChangeBody = { file: string; key: string; entry?: string; value: unknown };
export type SkillChange = { skill: string; harness: string; on: boolean };

export type Pending =
	| { action: "save"; body: ChangeBody & { version: string } }
	| { action: "skills/save"; body: { changes: SkillChange[]; version: string } };

export type ReviewView = {
	path: string;
	lines: readonly DiffLine[];
	note: string;
	pending: Pending | null;
	refused?: boolean;
};

export type SaveKind = "saved" | "partial" | "unchanged";

export const NOTES = {
	same: "This value is already in the file. Nothing to save.",
	save: "Save writes a backup copy beside the file, then the new file.",
	noBox: "No box differs from the page. Nothing to review.",
	skills: "Nothing changed yet. The Pi settings file gets a backup copy before a change.",
} as const;

export const getConfiguratrInventory = (options?: RequestOptions) => sourceOf(options).inventory(options?.afterSave);
// The plugin puts the lists into each inventory, so no read of their own is left here.
export const getConfiguratrKnown = async () => ({ ok: false }) as const;
export const getConfiguratrExplanation = (id: string, options?: RequestOptions) => sourceOf(options).explanation(id);

export async function reviewChange(body: ChangeBody, options?: RequestOptions): Promise<ReviewView> {
	const preview = await sourceOf(options).previewChange(body);
	if (!preview.ok) return { path: "", lines: [], note: preview.error.message, pending: null, refused: true };
	const { path, changed, diff, version } = preview.value;
	if (!changed || version === undefined) return { path, lines: [], note: NOTES.same, pending: null };
	return { path, lines: diff, note: NOTES.save, pending: { action: "save", body: { ...body, version } } };
}

export async function reviewSkills(
	changes: SkillChange[],
	version: string,
	options?: RequestOptions,
): Promise<ReviewView> {
	if (changes.length === 0) return { path: "", lines: [], note: NOTES.noBox, pending: null };
	const body = { changes, version };
	const preview = await sourceOf(options).previewSkills(body);
	if (!preview.ok) return { path: "", lines: [], note: preview.error.message, pending: null, refused: true };
	const { path, changed, diff, version: ticketId } = preview.value;
	if (!changed || ticketId === undefined) return { path, lines: [], note: NOTES.same, pending: null };
	return {
		path,
		lines: diff,
		note: NOTES.skills,
		pending: { action: "skills/save", body: { changes, version: ticketId } },
	};
}

function skillsNote(
	saved: {
		readonly backup?: string | null;
		readonly error?: string | null;
		readonly notDone?: readonly string[];
		readonly failed?: readonly string[];
	},
	kind: SaveKind,
): string {
	const parts = [kind === "saved" ? "Saved." : kind === "partial" ? "Skill change incomplete." : "Nothing changed."];
	if (saved.error) parts.push(`Stopped: ${saved.error}`);
	if (saved.backup) parts.push(`Backup copy of the Pi settings: ${saved.backup}.`);
	if (saved.notDone?.length) parts.push(`Not done: ${saved.notDone.join("; ")}.`);
	if (saved.failed?.length) parts.push(`Not in the asked state now: ${saved.failed.join("; ")}.`);
	if (kind === "saved") parts.push("A new session of the harness gets the change.");
	return parts.join(" ");
}

export async function confirmSave(
	pending: Pending,
	options?: RequestOptions,
): Promise<{ ok: true; kind: SaveKind; view: ReviewView } | { ok: false; note: string; outcomeUnknown?: true }> {
	const saved = await sourceOf(options).save(pending.action, pending.body);
	if (!saved.ok) {
		const { kind, status, message } = saved.error;
		if (kind === "network" || kind === "decode" || (status !== undefined && status >= 500 && status < 600)) {
			return { ok: false, outcomeUnknown: true, note: "Save result unknown: Reload to read the file." };
		}
		return { ok: false, note: message };
	}
	const value = saved.value;
	const skill = pending.action === "skills/save";
	const partial = skill && (value.error != null || Boolean(value.notDone?.length) || Boolean(value.failed?.length));
	const kind: SaveKind = partial ? "partial" : value.changed ? "saved" : "unchanged";
	const note = skill
		? skillsNote(value, kind)
		: kind === "saved"
			? `Saved.${value.backup ? ` Backup copy: ${value.backup}.` : ""} A new session of the harness gets the change.`
			: "Nothing changed.";
	return { ok: true, kind, view: { path: value.path, lines: value.diff, note, pending: null } };
}
