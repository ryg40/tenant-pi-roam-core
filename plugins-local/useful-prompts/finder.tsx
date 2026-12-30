// The search and its list, in the block of the rail and on the page. The keys work in the search field: they mark a row,
// copy it and show its text. The focus stays in the field, so that no key after a copy goes anywhere else. With the plugin
// `tenant.hc-chat`, a second button puts the text into the message box of a chat.

import { Button, IconButton, Input } from "@earendil-works/elanor-react";
import {
	ErrorLine,
	ExpandLessIcon,
	ExpandMoreIcon,
	ForumIcon,
	slotOf,
	useComponent,
	useHost,
	useKeyMatch,
	useMessages,
	useNarrowViewport,
	usePageSlot,
} from "@earendil-works/pi-roam/v1/web";
import { type KeyboardEvent, useEffect, useMemo, useRef, useState } from "react";
import { type BoxOfChat, type PutSaid, ToBox } from "./chat-contract.ts";
import { ClearSearch, CopyRow, NextRow, PreviousRow, ShowRow } from "./commands.ts";
import styles from "./finder.module.css";
import { GROUPS, Group, Query, Shown } from "./hold.ts";
import { type Entry, type Library, searchedOf, shortName, worksAlone } from "./library.ts";
import { loadLibrary } from "./load.ts";
import { messages } from "./messages.ts";
import { NeedsLine } from "./needs-line.tsx";
import { searchOf } from "./search.ts";
import { TextShown } from "./text-shown.tsx";
import { useCopy } from "./use-copy.ts";

/** What the switch calls each group. */
const GROUP_WORDS = { all: "all", prompt: "prompts", concept: "concepts" } as const;

/** The entries as far as the page has them. */
type Loaded = Library | "loading" | "failed";

type FinderProps = { readonly focusAt: number; readonly place: "page" | "rail" };

/**
 * The search. `focusAt`: it takes the focus each time that this number is a new one, but 0. `place`: only the page has room
 * for the line about the source, and for the words of the button to the chat.
 */
export function Finder(props: FinderProps) {
	const Box = useComponent(ToBox);
	return Box === undefined ? <Search {...props} /> : <Box>{(box) => <Search {...props} box={box} />}</Box>;
}

function Search({ focusAt, place, box }: FinderProps & { readonly box?: BoxOfChat | undefined }) {
	const { t } = useMessages(messages);
	const [library, setLibrary] = useState<Loaded>("loading");
	const [attempt, setAttempt] = useState(0);
	// biome-ignore lint/correctness/useExhaustiveDependencies: a new attempt reads again.
	useEffect(() => {
		const reading = new AbortController();
		setLibrary("loading");
		loadLibrary(reading.signal).then(setLibrary, () => {
			if (!reading.signal.aborted) setLibrary("failed");
		});
		return () => reading.abort();
	}, [attempt]);
	const search = useMemo(
		() => (typeof library === "string" ? undefined : searchOf(library.entries, searchedOf)),
		[library],
	);
	const [query, setQuery] = usePageSlot(Query);
	const [group, setGroup] = usePageSlot(Group);
	const [shown, setShown] = usePageSlot(Shown);
	const found = useMemo(
		() => (search?.(query) ?? []).filter(({ kind }) => group === "all" || kind === group),
		[search, query, group],
	);
	const [mark, setMark] = useState(0);
	const marked = found[Math.min(mark, found.length - 1)];
	const shownSlot = slotOf(useHost(), Shown);
	const [copied, copy, endRefusal] = useCopy(
		(name, text) => setShown({ name, of: shown?.name === name ? shown.of : "text", text }),
		shownSlot.read,
	);
	/** What came of the last text for the chat; `undefined` in it: the chat did not answer yet. */
	const [put, setPut] = useState<{ readonly name: string; readonly said: PutSaid | undefined }>();
	const field = useRef<HTMLInputElement>(null);
	const list = useRef<HTMLUListElement>(null);
	useEffect(() => {
		if (focusAt > 0) field.current?.focus();
	}, [focusAt]);
	/** Ends the line about the last text, once the chat answered. */
	const endPut = () => setPut((now) => (now?.said === undefined ? now : undefined));
	const markAt = (at: number) => {
		setMark(at);
		// The line tells of the past, and holds the place where the marked row is announced.
		endPut();
		list.current?.children[at]?.scrollIntoView({ block: "nearest" });
	};
	const change = (text: string) => {
		setQuery(text);
		// Else its text would take the focus when its row comes back into the list.
		endRefusal();
		markAt(0);
	};
	const toggle = ({ name, text }: Entry) => setShown(shown?.name === name ? null : { name, of: "text", text });
	/** The text as the person sees it: with their change while it shows. */
	const textOf = ({ name, text }: Entry) => (shown?.name === name ? shown.text : text);
	const copyEntry = (entry: Entry) => {
		endPut();
		copy(entry.name, textOf(entry));
	};
	/** One at a time: each answer shows in its row. */
	const isPutting = put !== undefined && put.said === undefined;
	const putEntry = (entry: Entry, to: BoxOfChat) => {
		const { name } = entry;
		setPut({ name, said: undefined });
		to.put(textOf(entry), (said) => setPut({ name, said }));
	};
	const isNext = useKeyMatch(NextRow);
	const isPrevious = useKeyMatch(PreviousRow);
	const isCopy = useKeyMatch(CopyRow);
	const isShow = useKeyMatch(ShowRow);
	const isClear = useKeyMatch(ClearSearch);
	const onKey = (event: KeyboardEvent) => {
		const { nativeEvent: key } = event;
		if (key.isComposing) return;
		const at = Math.min(mark, found.length - 1);
		if (isNext(key)) markAt(Math.min(at + 1, found.length - 1));
		else if (isPrevious(key)) markAt(Math.max(at - 1, 0));
		else if (isCopy(key)) {
			if (marked !== undefined && !key.repeat) copyEntry(marked);
		} else if (isShow(key)) {
			if (marked !== undefined && !key.repeat) toggle(marked);
		} else if (isClear(key) && (query !== "" || key.repeat)) {
			if (query !== "") change("");
			// Base UI also listens on the document: it must not close the drawer around the search, also while the key is held.
			event.stopPropagation();
			// So the page's keys, on the window, do not hear of it either. A change of the focus ends a two-step key that waits
			// for its second press: without this, the next letter could be that press.
			window.dispatchEvent(new window.FocusEvent("focusout"));
		} else return;
		event.preventDefault();
	};
	const titleOf = (name: string) => found.find((entry) => entry.name === name)?.title ?? name;
	const saidOf = ({ said }: { readonly said: PutSaid | undefined }) => said?.words ?? t("asking");
	const said = put
		? saidOf(put)
		: copied?.kind === "done"
			? t("copiedName", titleOf(copied.name))
			: marked && query !== ""
				? t("marked", { name: marked.title, at: found.indexOf(marked) + 1, of: found.length })
				: "";
	/** The forms of `tenant.torch-light` are for the page: the block in the rail has the look of the rail. */
	const form = place === "page" ? "" : undefined;
	return (
		<div className={styles.finder} data-place={place} data-prompts-finder="" data-tenant-parts={form}>
			<div className={styles.tools} data-tenant-tools={form}>
				<Input
					aria-label={t("search")}
					autoComplete="off"
					data-prompts-search=""
					onKeyDown={onKey}
					onValueChange={change}
					placeholder={t("search")}
					ref={field}
					value={query}
				/>
				<fieldset aria-label={t("groups")} className={styles.groups} data-tenant-tabs={form}>
					{GROUPS.map((one) => (
						<button
							aria-pressed={one === group}
							data-prompts-group={one}
							key={one}
							onClick={() => {
								setGroup(one);
								endRefusal();
								endPut();
								setMark(0);
							}}
							type="button"
						>
							{t(GROUP_WORDS[one])}
						</button>
					))}
				</fieldset>
			</div>
			<output className={styles.unseen}>{said}</output>
			<div className={styles.found} data-tenant-card={form}>
				{library === "loading" ? (
					<p className={styles.line} data-tenant-empty={form}>
						{t("loading")}
					</p>
				) : null}
				{library === "failed" ? (
					<div className={styles.line}>
						<ErrorLine text={t("failed")} />
						<Button density="compact" hierarchy="secondary" onClick={() => setAttempt((now) => now + 1)}>
							{t("again")}
						</Button>
					</div>
				) : null}
				{typeof library !== "string" && found.length === 0 ? (
					<p className={styles.line} data-tenant-empty={form}>
						{t("nothing")}
					</p>
				) : null}
				{typeof library === "string" ? null : (
					<ul className={styles.rows} data-prompts-list="" data-tenant-list={form} ref={list}>
						{found.map((entry) => (
							<li
								className={styles.entry}
								data-marked={entry === marked ? "" : undefined}
								data-prompts-row={entry.name}
								key={entry.name}
							>
								<div className={styles.row}>
									<button
										aria-expanded={shown?.name === entry.name}
										className={styles.what}
										data-tenant-title={form}
										onClick={() => toggle(entry)}
										title={`${entry.title}: ${entry.description}`}
										type="button"
									>
										<span className={styles.name}>
											<span>{shortName(entry.title)}</span>
											{shown?.name === entry.name ? <ExpandLessIcon /> : <ExpandMoreIcon />}
										</span>
										<span className={styles.description}>
											{entry.kind === "concept" ? (
												<small className={styles.kind}>{t("concept")}</small>
											) : null}
											{entry.description}
										</span>
										{worksAlone(entry) ? null : <NeedsLine of={entry} />}
									</button>
									<Button
										aria-label={t("copyName", entry.title)}
										className={styles.copy}
										data-prompts-copy={entry.name}
										density="compact"
										hierarchy="secondary"
										onClick={() => copyEntry(entry)}
									>
										{copied?.kind === "done" && copied.name === entry.name ? t("copied") : t("copy")}
									</Button>
									{box === undefined ? null : (
										<PutButton box={box} entry={entry} isPutting={isPutting} onPut={putEntry} place={place} />
									)}
								</div>
								{put?.name === entry.name ? (
									<p className={styles.said} data-prompts-said={put.said?.isIn}>
										{saidOf(put)}
									</p>
								) : null}
								{shown?.name === entry.name ? (
									<TextShown
										entry={entry}
										refused={copied?.kind === "refused" && copied.name === entry.name ? copied : undefined}
										onChange={setShown}
										onCopy={(text) => copy(entry.name, text)}
										source={library.source}
										shown={shown}
									/>
								) : null}
							</li>
						))}
					</ul>
				)}
			</div>
			{typeof library === "string" || place === "rail" ? null : <SourceLine source={library.source} />}
		</div>
	);
}

/** The button to the chat: with its words where there is room, else its icon. Both have the name of the chat. */
function PutButton({
	entry,
	box,
	place,
	isPutting,
	onPut,
}: {
	readonly entry: Entry;
	readonly box: BoxOfChat;
	readonly place: FinderProps["place"];
	/** Whether the chat did not answer yet to the last text: no button takes a press until then. */
	readonly isPutting: boolean;
	readonly onPut: (entry: Entry, box: BoxOfChat) => void;
}) {
	const { t } = useMessages(messages);
	const narrow = useNarrowViewport();
	const button = {
		"aria-label": t("putName", { name: entry.title, chat: box.chat }),
		className: styles.put,
		"data-prompts-put": entry.name,
		density: "compact",
		disabled: isPutting,
		// The focus stays here meanwhile.
		focusableWhenDisabled: true,
		hierarchy: "secondary",
		onClick: () => onPut(entry, box),
		title: t("putIn", box.chat),
	} as const;
	return place === "rail" || narrow ? (
		<IconButton {...button}>
			<ForumIcon />
		</IconButton>
	) : (
		<Button {...button}>{t("put")}</Button>
	);
}

/** Where the texts come from. */
function SourceLine({ source }: { readonly source: Library["source"] }) {
	const { t } = useMessages(messages);
	const { repository, folder, commit } = source;
	return (
		<p className={styles.source} data-prompts-source="">
			{t("from")}{" "}
			<a href={`${repository}/tree/${commit}/${folder}`} rel="noopener" target="_blank">
				{`${repository.replace("https://github.com/", "")}/${folder}`}
			</a>
			{` (${t("licence", source)})`}
		</p>
	);
}
