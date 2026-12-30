// The presses on the settings, one after the other. Each one names the revision that the page showed, so that it never
// goes over a change of somebody else.

import type { Context, MessagesOf, Translator } from "@earendil-works/pi-roam/v1";
import { useMessages } from "@earendil-works/pi-roam/v1/web";
import { useRef, useState } from "react";
import { settingsMessages } from "./messages-settings.ts";
import type { Saved } from "./own.ts";
import type { Ended, Write } from "./use-write.ts";

/** The words of the settings. */
export type SettingsT = Translator<"tenant.jira-board", MessagesOf<typeof settingsMessages>>;

/** A press that is not saved: the name of its project or field, and why. */
type NotSaved = { readonly what: string; readonly why: string };

/** What became of the presses. */
export type SaveState = {
	readonly last: "none" | "saving" | "saved";
	/** They stay until the person presses again: one that waited, or another open project, does not cover them. */
	readonly failed: readonly NotSaved[];
};

/** A press on the project `id`, which the page showed with the revision `shown`. `what` names it for the person. */
export type Press = {
	readonly write: Write;
	readonly what: string;
	readonly id: string;
	readonly shown: number;
};

/** Saves the change of a press; whether it is saved. */
export type Save = (press: Press, call: (revision: number, ctx: Context) => Promise<Saved>) => Promise<boolean>;

/** The presses on the projects of one Jira and on their fields. */
export function useSaves(): { readonly state: SaveState; readonly save: Save } {
	const { t } = useMessages(settingsMessages);
	const [state, setState] = useState<SaveState>({ last: "none", failed: [] });
	const queue = useRef<Promise<unknown>>(Promise.resolve());
	/**
	 * The revisions that a save of this page raised by one, as `<project> <revision>`: a second press can come before the
	 * page shows the first. Only these steps are skipped, never one that somebody else made.
	 */
	const own = useRef(new Set<string>());
	const save: Save = ({ write, what, id, shown }, call) => {
		setState(({ last }) => ({ last, failed: [] }));
		const turn = queue.current.then(async () => {
			setState(({ failed }) => ({ last: "saving", failed }));
			let revision = shown;
			while (own.current.has(`${id} ${revision}`)) revision++;
			const why = whyNotSaved(await write.send((ctx) => call(revision, ctx)), t);
			if (why === undefined) own.current.add(`${id} ${revision}`);
			setState(({ failed }) =>
				why === undefined ? { last: "saved", failed } : { last: "none", failed: [...failed, { what, why }] },
			);
			return why === undefined;
		});
		queue.current = turn;
		return turn;
	};
	return { state, save };
}

/** Why a change is not saved, in words; `undefined`: it is. */
export function whyNotSaved(ended: Ended<Saved>, t: SettingsT): string | undefined {
	switch (ended.kind) {
		case "failed":
			return ended.error;
		case "offline":
			return t("settingsNotSent");
		case "lost":
			return t("settingsNotKnown");
		case "done":
			return ended.value === "saved" ? undefined : t("settingsChangedMeanwhile");
	}
}
