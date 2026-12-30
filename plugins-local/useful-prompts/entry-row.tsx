// One row of the list: the box that selects it, what it is, my stars, its buttons, and its text when it is open.

import { Button } from "@earendil-works/elanor-react";
import { ExpandLessIcon, ExpandMoreIcon, useMessages } from "@earendil-works/pi-roam/v1/web";
import type { BoxOfChat, PutSaid } from "./chat-contract.ts";
import styles from "./finder.module.css";
import { type Entry, type Library, shortName, worksAlone } from "./library.ts";
import { messages } from "./messages.ts";
import { NeedsLine } from "./needs-line.tsx";
import type { Stars } from "./own.ts";
import { PutButton } from "./put-button.tsx";
import { RefusedText } from "./refused-text.tsx";
import { RowStars } from "./stars.tsx";
import { TextShown } from "./text-shown.tsx";
import type { Copied } from "./use-copy.ts";
import { storedOf, type Version } from "./version.ts";

/** What a person can do in a row. */
export type RowActs = {
	readonly toggle: (entry: Entry) => void;
	readonly select: (name: string) => void;
	readonly copy: (entry: Entry) => void;
	readonly copyText: (entry: Entry, text: string) => void;
	readonly put: (entry: Entry, box: BoxOfChat) => void;
	readonly change: (name: string, version: Version) => void;
	/** `undefined` while nobody knows the stars. */
	readonly star: ((entry: Entry, pressed: Stars) => void) | undefined;
};

/** The row. `group`: the word for its weight, or for its topic where the heading has the weight. */
export function EntryRow({
	entry,
	source,
	place,
	group,
	isMarked,
	at,
	stars,
	isOpen,
	version,
	copied,
	put,
	isPutting,
	box,
	acts,
}: {
	readonly entry: Entry;
	readonly source: Library["source"];
	readonly place: "page" | "rail";
	readonly group: string;
	readonly isMarked: boolean;
	/** Its place among the selected ones, from 1; `undefined`: not selected. */
	readonly at: number | undefined;
	readonly stars: Stars | undefined;
	/** Whether its text shows. */
	readonly isOpen: boolean;
	readonly version: Version;
	/** The last copy, when it was of this entry. */
	readonly copied: Copied | undefined;
	/** The last text for the chat, when it was of this entry; `undefined` in it: the chat did not answer yet. */
	readonly put: { readonly said: PutSaid | undefined } | undefined;
	readonly isPutting: boolean;
	readonly box: BoxOfChat | undefined;
	readonly acts: RowActs;
}) {
	const { t } = useMessages(messages);
	const { name, title, description } = entry;
	const selectName = t("selectName", { name: title, at });
	/** What "Copy" gives in place of the text of the list: an open row shows it. */
	const instead = version[version.of] !== undefined ? "changed" : version.of === "original" ? "original" : undefined;
	const stored = storedOf(entry, version);
	return (
		<li
			className={styles.entry}
			data-marked={isMarked ? "" : undefined}
			data-prompts-row={name}
			data-selected={at === undefined ? undefined : ""}
		>
			<div className={styles.row}>
				<button
					aria-label={selectName}
					aria-pressed={at !== undefined}
					className={styles.box}
					data-prompts-select={name}
					onClick={() => acts.select(name)}
					title={selectName}
					type="button"
				>
					<span>{at}</span>
				</button>
				<button
					aria-expanded={isOpen}
					className={styles.what}
					data-tenant-title={place === "page" ? "" : undefined}
					onClick={() => acts.toggle(entry)}
					title={`${title}: ${description}`}
					type="button"
				>
					<span className={styles.name}>
						<span>{shortName(title)}</span>
						{isOpen ? <ExpandLessIcon /> : <ExpandMoreIcon />}
					</span>
					<span className={styles.description}>
						<small className={styles.group} data-prompts-group-word="">
							{group}
						</small>
						{isOpen || instead === undefined ? null : (
							<small className={styles.kind} data-prompts-instead={instead}>
								{t(instead)}
							</small>
						)}
						{entry.kind === "concept" ? <small className={styles.kind}>{t("concept")}</small> : null}
						{description}
					</span>
					{worksAlone(stored) ? null : <NeedsLine of={stored} />}
				</button>
				<RowStars entry={entry} onPress={acts.star} stars={stars} />
				<Button
					aria-label={t("copyName", title)}
					className={styles.copy}
					data-prompts-copy={name}
					density="compact"
					hierarchy="secondary"
					onClick={() => acts.copy(entry)}
				>
					{copied?.kind === "done" ? t("copied") : t("copy")}
				</Button>
				{box === undefined ? null : (
					<PutButton
						chat={box.chat}
						isPutting={isPutting}
						marker={name}
						name={t("putName", { name: title, chat: box.chat })}
						onPut={() => acts.put(entry, box)}
						place={place}
					/>
				)}
			</div>
			{put === undefined ? null : (
				<p className={styles.said} data-prompts-said={put.said?.isIn}>
					{put.said?.words ?? t("asking")}
				</p>
			)}
			{copied?.kind === "refused" ? (
				<div className={styles.shown}>
					<RefusedText refusal={copied} />
				</div>
			) : null}
			{isOpen ? (
				<TextShown
					entry={entry}
					onChange={(next) => acts.change(name, next)}
					onCopy={(text) => acts.copyText(entry, text)}
					source={source}
					version={version}
				/>
			) : null}
		</li>
	);
}
