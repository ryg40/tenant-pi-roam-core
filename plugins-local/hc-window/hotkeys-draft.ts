// The hotkeys in the right rail: the person's own keys as Pi Roam keeps them (its preference `pi.commands.keys`), and the
// edit that is not saved yet. As the edit of the pages, it is in a slot of this browser tab. It holds only the commands
// that it changed, so a save leaves the keys of every other command as they are at that moment.

import { parseKey } from "@earendil-works/pi-roam/v1";
import type { StoredChange, StoredChanges, StoredKey } from "@earendil-works/pi-roam/v1/commands";
import { MyPreferences } from "@earendil-works/pi-roam/v1/preferences";
import { plugin, useAction, useHeld, useMessages, usePageSlot } from "@earendil-works/pi-roam/v1/web";
import { changesBetween, sameJson } from "@earendil-works/pi-roam/v1/web/commands";
import type { BoundKey } from "@earendil-works/pi-roam/v1/web/kit";
import { useMemo } from "react";
import { useOnline } from "./hold.ts";
import { messages } from "./messages.ts";
import { hcWindowPlugin } from "./plugin.ts";

/** The keys that an edit gives to the commands that it changed; `null`: the defaults again. */
type Changes = { readonly [command: string]: StoredChange | null };

/** The hotkeys in the rail. `changes`: `null` while nobody edits. `failure`: why the last save did not work. */
type Shown = { readonly changes: Changes | null; readonly failure: string | null };

/** The hotkeys of this tab; `null`: the pages show. */
const HotkeysShown = plugin(hcWindowPlugin.name).pageSlot<Shown | null>("hotkeys", { initial: null });

/** Pi Roam's preference with the person's own keys, and the version of its form that `StoredChanges` is. */
const KEYS = { key: "pi.commands.keys" } as const;
const KEYS_VERSION = 1;
const CURRENT = ["current"] as const;

/** The hotkeys in the rail, and what the person does with them. */
export type Hotkeys = {
	readonly mode: "closed" | "view" | "edit";
	/** The person's own keys with the changes of the edit; `undefined`: not known, so nothing can be edited. */
	readonly entries: StoredChanges | undefined;
	readonly failure: string | null;
	readonly open: () => void;
	readonly close: () => void;
	readonly edit: () => void;
	/** Sets the own keys of a command in the edit; `null`: its defaults. */
	readonly put: (command: string, entry: StoredChange | null) => void;
	readonly save: () => Promise<void>;
	readonly canSave: boolean;
	readonly isSaving: boolean;
	readonly discard: () => void;
};

const VIEW: Shown = { changes: null, failure: null };

/** The hotkeys of this tab. Nothing is read while they do not show. */
export function useHotkeys(): Hotkeys {
	const { t } = useMessages(messages);
	const [shown, setShown] = usePageSlot(HotkeysShown);
	const hold = useHeld(MyPreferences, shown === null ? undefined : KEYS, CURRENT);
	const held = hold.kind === "ready" ? hold.held : undefined;
	const current = held?.data.current;
	const { run, pending } = useAction(held);
	const online = useOnline();
	return useMemo(() => {
		// The server gives only a value that has the form of the version beside it.
		const saved = current?.version === KEYS_VERSION ? (current.value as StoredChanges) : undefined;
		const changes = shown?.changes ?? null;
		const entries = saved && changes ? withChanges(saved, changes) : saved;
		return {
			mode: shown === null ? "closed" : changes === null ? "view" : "edit",
			entries,
			failure: shown?.failure ?? null,
			open: () => setShown(VIEW),
			close: () => setShown(null),
			edit: () => setShown({ changes: {}, failure: null }),
			put: (command, entry) =>
				setShown((now) =>
					now && saved ? { ...now, changes: changesOf(saved, { ...now.changes, [command]: entry }) } : now,
				),
			save: async () => {
				if (held === undefined || saved === undefined || entries === undefined || changes === null) return;
				if (changesBetween(saved, entries).length === 0) return setShown(VIEW);
				const done = await run((ctx) => held.plain.set({ version: KEYS_VERSION, value: entries }, ctx));
				if (done.kind === "failed") {
					const failure = t("pagesFailed", done.error);
					setShown((now) => (now?.changes === changes ? { changes, failure } : now));
				} else if (done.kind === "done") setShown((now) => (now?.changes === changes ? VIEW : now));
			},
			canSave: entries !== undefined && online,
			isSaving: pending,
			discard: () => setShown(VIEW),
		};
	}, [shown, setShown, held, current, run, pending, online, t]);
}

function withChanges(saved: StoredChanges, changes: Changes): StoredChanges {
	return Object.fromEntries(
		Object.entries({ ...saved, ...changes }).flatMap(([command, entry]) =>
			entry === null ? [] : [[command, entry]],
		),
	);
}

/** `changes` without the commands whose keys are again as in `saved`: the edit did not change them. */
function changesOf(saved: StoredChanges, changes: Changes): Changes {
	return Object.fromEntries(
		changesBetween(saved, withChanges(saved, changes)).map(({ command, after }) => [command, after ?? null]),
	);
}

/** `entry` without `key`: one of the person's own goes, and one of the defaults is taken away. */
export function withoutKey(entry: StoredChange | undefined, key: BoundKey): StoredChange | null {
	const { add = [], remove = [] } = entry ?? {};
	return key.layer === "person"
		? entryOf(without(add, key.text), remove)
		: entryOf(add, [...without(remove, key.text), key.text]);
}

/** `entry` with the key `text`, which hands `args` to the command. `defaults`: the keys without those of the person. */
export function withKey(
	entry: StoredChange | undefined,
	text: string,
	args: StoredArgs,
	defaults: readonly BoundKey[],
): StoredChange | null {
	const add = without(entry?.add ?? [], text);
	const remove = without(entry?.remove ?? [], text);
	const same = defaults.find((key) => key.text === text);
	if (same !== undefined && sameJson(same.args as StoredArgs, args)) return entryOf(add, remove);
	return entryOf([...add, args === undefined ? text : { key: text, args }], same ? [...remove, text] : remove);
}

/** What a key hands to its command. */
export type StoredArgs = Exclude<StoredKey, string>["args"];

/** `keys` without the key `text`, also when the person wrote it in another way. */
function without<K extends StoredKey>(keys: readonly K[], text: string): K[] {
	return keys.filter((key) => {
		const parsed = parseKey(typeof key === "string" ? key : key.key);
		return parsed.kind !== "key" || parsed.text !== text;
	});
}

function entryOf(add: StoredKey[], remove: string[]): StoredChange | null {
	if (add.length === 0 && remove.length === 0) return null;
	return { ...(add.length === 0 ? {} : { add }), ...(remove.length === 0 ? {} : { remove }) };
}
