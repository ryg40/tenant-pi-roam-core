// The hotkeys in the right rail, in place of the pages: each command with a key by plugin, the window first, with the keys
// that count on this device. In the edit a press on a key takes it away, "+" takes a new one from the keyboard, and
// "Reset" gives the command its defaults again. Nothing counts before "Save Changes".

import { type KeySteps, type PluginName, parseKey } from "@earendil-works/pi-roam/v1";
import type { StoredChange } from "@earendil-works/pi-roam/v1/commands";
import { AddIcon, CloseSmallIcon, useMessages, useMessageText, useRegistry } from "@earendil-works/pi-roam/v1/web";
import { EMPTY_RECORDING, type Recording, recordPress, sameJson } from "@earendil-works/pi-roam/v1/web/commands";
import {
	appleDevice,
	type Bindings,
	type BoundKey,
	bindingsOf,
	Commands,
	KeyRules,
	keyLabel,
	stepIndexKey,
	usePluginInfo,
} from "@earendil-works/pi-roam/v1/web/kit";
import { type KeyboardEvent, useMemo, useState } from "react";
import edit from "./edit-pages.module.css";
import styles from "./hotkeys.module.css";
import { type Hotkeys, type StoredArgs, withKey, withoutKey } from "./hotkeys-draft.ts";
import { messages } from "./messages.ts";
import { hcWindowPlugin } from "./plugin.ts";
import rail from "./right-rail.module.css";

/** The keys of a command that hand it the same value, such as the number of a tab. */
type Line = { readonly args: StoredArgs; readonly keys: readonly BoundKey[] };

type Row = {
	readonly command: string;
	readonly title: string;
	readonly entry: StoredChange | undefined;
	/** Its keys without those of the person. */
	readonly defaults: readonly BoundKey[];
	readonly lines: readonly Line[];
};

const NO_KEYS: readonly BoundKey[] = [];
const NO_RULES = new Map();

/** The rows of each plugin, and the keys that count with the edit; `undefined` until all is known, so that no row moves. */
function useHotkeyRows(entries: Hotkeys["entries"]) {
	const text = useMessageText();
	const commands = useRegistry(Commands);
	const rules = useRegistry(KeyRules);
	const known = useMemo(() => {
		if (commands === undefined || entries === undefined) return undefined;
		const apple = appleDevice();
		const { admin, pi } = rules ?? { admin: NO_RULES, pi: NO_RULES };
		const bindings = bindingsOf(commands, { admin, pi, person: new Map(Object.entries(entries)) }, apple);
		const defaults = bindingsOf(commands, { admin, pi, person: NO_RULES }, apple);
		const byPlugin = new Map<PluginName, Row[]>();
		for (const [command, { value }] of commands) {
			const keys = bindings.byCommand.get(command) ?? NO_KEYS;
			const before = defaults.byCommand.get(command) ?? NO_KEYS;
			const entry = entries[command];
			if (keys.length === 0 && entry === undefined) continue;
			const row = { command, title: text(value.title), entry, defaults: before, lines: linesOf(before, keys) };
			// A command has the name of its plugin before the last dot.
			const name = command.slice(0, command.lastIndexOf(".")) as PluginName;
			byPlugin.set(name, [...(byPlugin.get(name) ?? []), row]);
		}
		return { bindings, byPlugin };
	}, [commands, rules, entries, text]);
	const names = useMemo(() => [...(known?.byPlugin.keys() ?? [])], [known]);
	const plugins = usePluginInfo(names);
	return useMemo(() => {
		if (known === undefined || plugins === undefined) return undefined;
		const groups = [...known.byPlugin].map(([name, rows]) => ({
			name,
			title: plugins.get(name)?.title ?? name,
			rows,
		}));
		const isOther = ({ name }: { readonly name: string }) => Number(name !== hcWindowPlugin.name);
		groups.sort((a, b) => isOther(a) - isOther(b) || a.title.localeCompare(b.title));
		return { bindings: known.bindings, groups };
	}, [known, plugins]);
}

/** A line for each value, also for one whose keys are all taken away: it can get a new one. */
function linesOf(defaults: readonly BoundKey[], keys: readonly BoundKey[]): readonly Line[] {
	const values: StoredArgs[] = [];
	for (const { args } of [...defaults, ...keys] as readonly { readonly args: StoredArgs }[])
		if (!values.some((value) => sameJson(value, args))) values.push(args);
	if (values.length === 0) values.push(undefined);
	return values.map((args) => ({ args, keys: keys.filter((key) => sameJson(key.args as StoredArgs, args)) }));
}

/** The other commands that a press of `key` can mean: on the same key, or on one of two steps that begins with it. */
function alsoOn({ steps: [first, second], command }: BoundKey, { byFirstStep, apple }: Bindings): readonly string[] {
	const others = (byFirstStep.get(stepIndexKey(first, apple)) ?? []).flatMap(({ bound }) => {
		const other = bound.steps[1];
		const meets = !second || !other || stepIndexKey(second, apple) === stepIndexKey(other, apple);
		return bound.command !== command && meets ? [bound.command] : [];
	});
	return [...new Set(others)];
}

/** The hotkeys in place of the pages. */
export function HotkeysList({ hotkeys }: { readonly hotkeys: Hotkeys }) {
	const { t } = useMessages(messages);
	const text = useMessageText();
	const commands = useRegistry(Commands);
	const shown = useHotkeyRows(hotkeys.entries);
	const titleOf = (command: string) => text(commands!.get(command)!.value.title);
	return (
		<section className={edit.edit} data-hc-hotkeys={hotkeys.mode} inert={hotkeys.isSaving}>
			<h2 className={edit.heading} tabIndex={-1}>
				{t("hotkeys")}
			</h2>
			{shown?.groups.map(({ name, title, rows }) => (
				<div className={rail.card} key={name}>
					<h3 className={edit.part} id={`hc-hotkeys-${name}`}>
						{title}
					</h3>
					<ul aria-labelledby={`hc-hotkeys-${name}`} className={edit.rows}>
						{rows.map((row) => (
							<li className={styles.row} data-hc-hotkey={row.command} key={row.command}>
								<span className={styles.title}>
									{row.title}
									{row.entry === undefined || hotkeys.mode === "edit" ? null : (
										<span className={styles.changed}> {t("hotkeyChanged")}</span>
									)}
								</span>
								{row.entry === undefined || hotkeys.mode === "view" ? null : (
									<button
										aria-label={t("hotkeyResetOf", row.title)}
										className={styles.reset}
										data-hc-hotkey-reset=""
										onClick={(event) => {
											focusAdd(event.currentTarget.closest("li"));
											hotkeys.put(row.command, null);
										}}
										type="button"
									>
										{t("hotkeyReset")}
									</button>
								)}
								{row.lines.map((line) => (
									<KeysLine
										also={(key) => alsoOn(key, shown.bindings).map(titleOf)}
										apple={shown.bindings.apple}
										isEditing={hotkeys.mode === "edit"}
										key={String(JSON.stringify(line.args))}
										line={line}
										onPut={(entry) => hotkeys.put(row.command, entry)}
										row={row}
									/>
								))}
							</li>
						))}
					</ul>
				</div>
			))}
		</section>
	);
}

/** Gives the focus to "+", because the button that has it goes. */
const focusAdd = (within: Element | null) =>
	within?.querySelector<HTMLElement>("[data-hc-hotkey-add]")?.focus({ preventScroll: true });

function KeysLine({
	row: { title, entry, defaults },
	line: { args, keys },
	apple,
	isEditing,
	also,
	onPut,
}: {
	readonly row: Row;
	readonly line: Line;
	readonly apple: boolean;
	readonly isEditing: boolean;
	/** The titles of the other commands on a key. */
	readonly also: (key: BoundKey) => readonly string[];
	readonly onPut: (entry: StoredChange | null) => void;
}) {
	const { t } = useMessages(messages);
	const [recording, setRecording] = useState<Recording>();
	const recorded = parseKey(recording?.text ?? "");
	const take = () => {
		if (recorded.kind === "key") onPut(withKey(entry, recorded.text, args, defaults));
		setRecording(undefined);
	};
	const onKey = (event: KeyboardEvent) => {
		if (recording === undefined) return;
		// The press is for this field alone: no command, no terminal and no rail gets it. Tab moves the focus.
		event.stopPropagation();
		if (event.key !== "Tab") event.preventDefault();
		// 229: a press of an input method, also where `isComposing` is false.
		if (event.repeat || event.keyCode === 229) return;
		const step = recordPress(recording, event.nativeEvent, apple, event.timeStamp);
		if (step.kind === "recorded") setRecording(step.recording);
		else if (step.kind === "commit") take();
		else if (step.kind === "cancel") setRecording(undefined);
	};
	const value = typeof args === "object" ? JSON.stringify(args) : args?.toString();
	const label = value === undefined ? title : `${title} ${value}`;
	const caps = (steps: KeySteps, own?: "") =>
		steps.map((step, at) => (
			// biome-ignore lint/suspicious/noArrayIndexKey: the steps of one key never change their order.
			<kbd className={styles.cap} data-own={own} key={at}>
				{keyLabel([step], apple)}
			</kbd>
		));
	return (
		<div className={styles.keys}>
			{value === undefined ? null : <span className={styles.value}>{value}</span>}
			{keys.length === 0 ? <span className={styles.value}>{t("hotkeyNone")}</span> : null}
			{keys.map((key) => {
				const drawn = caps(key.steps, key.layer === "person" ? "" : undefined);
				return isEditing ? (
					<button
						aria-label={t("hotkeyRemove", { key: keyLabel(key.steps, apple), command: label })}
						className={styles.key}
						data-hc-hotkey-remove={key.text}
						key={key.text}
						onClick={(event) => {
							focusAdd(event.currentTarget.parentElement);
							onPut(withoutKey(entry, key));
						}}
						type="button"
					>
						{drawn}
						<CloseSmallIcon aria-hidden="true" />
					</button>
				) : (
					<span className={styles.key} key={key.text}>
						{drawn}
					</span>
				);
			})}
			{isEditing ? (
				<button
					aria-label={recording ? undefined : t("hotkeyAdd", label)}
					className={styles.add}
					data-hc-hotkey-add=""
					data-recording={recording ? "" : undefined}
					key="add"
					onBlur={recording && take}
					onClick={(event) => {
						// Safari gives a button no focus by a press.
						event.currentTarget.focus();
						if (recording === undefined) setRecording(EMPTY_RECORDING);
					}}
					onKeyDown={onKey}
					type="button"
				>
					{recorded.kind === "key" ? caps(recorded.steps, "") : null}
					{recording ? t("hotkeyPress") : <AddIcon aria-hidden="true" />}
				</button>
			) : null}
			{isEditing
				? keys.map((key) => {
						const others = also(key);
						return others.length === 0 ? null : (
							<span className={styles.also} data-hc-hotkey-also="" key={`also ${key.text}`}>
								{t("hotkeyAlso", { key: keyLabel(key.steps, apple), others: others.join(", ") })}
							</span>
						);
					})
				: null}
		</div>
	);
}
