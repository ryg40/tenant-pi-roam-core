// The search and its list, in the block of the rail and on the page. The keys work in the search field: they mark a row,
// copy it, select it and show its text. The focus stays in the field, so that no key after a copy goes anywhere else. With
// the plugin `tenant.hc-chat`, a second button puts the text into the message box of a chat.

import { Button, Input } from "@earendil-works/elanor-react";
import {
	ErrorLine,
	useComponent,
	useKeyMatch,
	useMessages,
	useNarrowViewport,
	usePageSlot,
	usePopup,
} from "@earendil-works/pi-roam/v1/web";
import { type KeyboardEvent, useEffect, useMemo, useRef, useState } from "react";
import { Builder } from "./builder.tsx";
import { type BoxOfChat, type PutSaid, ToBox } from "./chat-contract.ts";
import { ClearSearch, CopyRow, NextRow, PreviousRow, SelectRow, ShowRow } from "./commands.ts";
import { EntryRow, type RowActs } from "./entry-row.tsx";
import { filtered, NO_FILTER, toggled } from "./filter.ts";
import { FilterButton } from "./filter-button.tsx";
import styles from "./finder.module.css";
import { Filters, GROUPS, Group, Opened, Query, Request, Selected, ShownBy, useMyStars, Versions } from "./hold.ts";
import { type Entry, type Library, type PromptSet, searchedOf } from "./library.ts";
import { loadLibrary } from "./load.ts";
import { messages } from "./messages.ts";
import { type EntryGroup, type GroupOf, groupsOf, SHOW_BY } from "./order.ts";
import type { Stars } from "./own.ts";
import { searchOf } from "./search.ts";
import { AllSets, FoundSets } from "./sets-part.tsx";
import { type StarsAsked, StarsPopover } from "./stars.tsx";
import { builtOf, goesWellWith } from "./together.ts";
import { TogetherBar } from "./together-bar.tsx";
import { isEntry, type TextOf, useCopy } from "./use-copy.ts";
import { AS_STORED, storedOf, textOf, type Version } from "./version.ts";

/** What the switch calls each group. */
const GROUP_WORDS = { all: "all", prompt: "prompts", concept: "concepts" } as const;

/** How many sets show for the words of a search. */
const SETS_FOUND = 3;

/** The stars while nobody knows them. */
const NO_STARS: ReadonlyMap<string, Stars> = new Map();

/** The entries as far as the page has them. */
type Loaded = Library | "loading" | "failed";

type FinderProps = { readonly focusAt: number; readonly place: "page" | "rail" };

/**
 * The search. `focusAt`: it takes the focus each time that this number is a new one, but 0. `place`: only the page has room
 * for the lines below the headings, for the line about the source, and for the words of the button to the chat.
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
	const known = useMemo(() => (typeof library === "string" ? undefined : knownOf(library)), [library]);
	const [query, setQuery] = usePageSlot(Query);
	const [group, setGroup] = usePageSlot(Group);
	const [showBy, setShowBy] = usePageSlot(ShownBy);
	const [filter, setFilter] = usePageSlot(Filters);
	const [selected, setSelected] = usePageSlot(Selected);
	const [opened, setOpened] = usePageSlot(Opened);
	const [versions, setVersions] = usePageSlot(Versions);
	const [typed] = usePageSlot(Request);
	/** The rail has no Prompt Builder: its bar is about the texts alone. */
	const request = place === "page" ? typed : "";
	const stars = useMyStars();
	const rated = stars.kind === "ready" ? stars.rated : undefined;
	const hasWords = query.trim() !== "";
	/** What the search and the switch leave. */
	const matching = useMemo(
		() => (known?.search(query) ?? []).filter(({ kind }) => group === "all" || kind === group),
		[known, query, group],
	);
	const groups = useMemo((): readonly EntryGroup[] => {
		const passed = filtered(matching, filter, rated);
		// With words the best match comes first.
		return hasWords ? [{ of: { kind: "all" }, entries: passed }] : groupsOf(passed, showBy, rated ?? NO_STARS);
	}, [matching, filter, rated, hasWords, showBy]);
	/** The rows, from the first one to the last one. */
	const found = useMemo(() => groups.flatMap(({ entries }) => entries), [groups]);
	/** The name of the marked row. When it is not in the list, the first one is marked. */
	const [mark, setMark] = useState<string>();
	const at = Math.max(
		found.findIndex(({ name }) => name === mark),
		0,
	);
	const marked = found[at];
	const chosen = useMemo(() => selected.flatMap((name) => known?.byName.get(name) ?? []), [selected, known]);
	/** The one text of the request and the selected entries: what shows, and what each button gives. */
	const built = useMemo(
		() =>
			builtOf(
				request,
				chosen.map((entry) => ({ title: entry.title, text: textOf(entry, versions[entry.name] ?? AS_STORED) })),
			),
		[request, chosen, versions],
	);
	/** Whether the page still shows what an answer is about: of the selected ones, only this selection and request. */
	const isShown = ({ of }: { readonly of: TextOf }) =>
		of.kind === "entry" || (of.names === selected && of.request === request);
	const [lastCopy, copy, endRefusal] = useCopy();
	const copied = lastCopy !== undefined && isShown(lastCopy) ? lastCopy : undefined;
	/** What came of the last text for the chat; `undefined` in it: the chat did not answer yet. */
	const [lastPut, setLastPut] = useState<{ readonly of: TextOf; readonly said: PutSaid | undefined }>();
	const put = lastPut !== undefined && isShown(lastPut) ? lastPut : undefined;
	// biome-ignore lint/correctness/useExhaustiveDependencies: a refused text is the one from before each of these changes.
	useEffect(endRefusal, [opened, versions, selected, request]);
	const isNarrow = useNarrowViewport();
	const popup = usePopup();
	const [asked, setAsked] = useState<StarsAsked>();
	const [isSaving, setIsSaving] = useState(false);
	const field = useRef<HTMLInputElement>(null);
	const list = useRef<HTMLUListElement>(null);
	useEffect(() => {
		if (focusAt > 0) field.current?.focus();
	}, [focusAt]);
	const inRow = (name: string, what = "") =>
		list.current?.querySelector<HTMLElement>(`[data-prompts-row="${name}"] ${what}`) ?? null;
	/** Ends the line about the last text, once the chat answered. */
	const endPut = () => setLastPut((now) => (now?.said === undefined ? now : undefined));
	/** Ends what the lines say about the past; a refusal would take the focus when its row comes back into the list. */
	const endLines = () => {
		endRefusal();
		endPut();
	};
	const markRow = (entry: Entry | undefined) => {
		setMark(entry?.name);
		// The line tells of the past, and holds the place where the marked row is announced.
		endPut();
		if (entry !== undefined) inRow(entry.name)?.scrollIntoView({ block: "nearest" });
	};
	/** For a button that goes with its press. On a phone the search would open the keyboard over the list. */
	const focusSearch = () => {
		if (!isNarrow) field.current?.focus();
	};
	const change = (text: string) => {
		setQuery(text);
		endLines();
		setMark(undefined);
		list.current?.scrollTo({ top: 0 });
	};
	/** For another list below the same words. */
	const startOver = () => {
		endLines();
		setMark(undefined);
	};
	const clearFilters = () => {
		setFilter(NO_FILTER);
		startOver();
		focusSearch();
	};
	const toggle = ({ name }: Entry) => setOpened(opened === name ? null : name);
	const versionOf = (name: string): Version => versions[name] ?? AS_STORED;
	const mine = (entry: Entry) => textOf(entry, versionOf(entry.name));
	const select = (names: readonly string[]) => {
		setSelected(names);
		endPut();
	};
	const together: TextOf = { kind: "together", names: selected, request };
	const copyText = (of: TextOf, text: string) => {
		endPut();
		copy(of, text);
	};
	const copyEntry = (entry: Entry) => copyText({ kind: "entry", name: entry.name }, mine(entry));
	/** One at a time: each answer shows at its button. */
	const isPutting = lastPut !== undefined && lastPut.said === undefined;
	const putText = (of: TextOf, text: string, to: BoxOfChat) => {
		setLastPut({ of, said: undefined });
		to.put(text, (said) => setLastPut({ of, said }));
	};
	const acts: RowActs = {
		toggle,
		select: (name) => select(toggled(selected, name)),
		copy: copyEntry,
		copyText: ({ name }, text) => copyText({ kind: "entry", name }, text),
		put: (entry, to) => putText({ kind: "entry", name: entry.name }, mine(entry), to),
		change: (name, version) => setVersions({ ...versions, [name]: version }),
		star:
			stars.kind === "ready" && !isSaving
				? (entry, pressed) => {
						setAsked((before) => ({ entry, pressed, opening: (before?.opening ?? 0) + 1 }));
						popup.onOpenChange(true);
					}
				: undefined,
	};
	const isNext = useKeyMatch(NextRow);
	const isPrevious = useKeyMatch(PreviousRow);
	const isCopy = useKeyMatch(CopyRow);
	const isShow = useKeyMatch(ShowRow);
	const isSelect = useKeyMatch(SelectRow);
	const isClear = useKeyMatch(ClearSearch);
	const onKey = (event: KeyboardEvent) => {
		const { nativeEvent: key } = event;
		if (key.isComposing) return;
		if (isNext(key)) markRow(found[Math.min(at + 1, found.length - 1)]);
		else if (isPrevious(key)) markRow(found[Math.max(at - 1, 0)]);
		else if (isCopy(key)) {
			if (marked !== undefined && !key.repeat) copyEntry(marked);
		} else if (isShow(key)) {
			if (marked !== undefined && !key.repeat) toggle(marked);
		} else if (isSelect(key)) {
			if (marked !== undefined && !key.repeat) acts.select(marked.name);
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
	/** A key that is held is one press: its repeats press no button. A held Tab still goes on, and a text field repeats. */
	const onHeldKey = (event: KeyboardEvent) => {
		if (event.repeat && event.key === "Enter" && event.target instanceof HTMLButtonElement) event.preventDefault();
	};
	const titleOf = (name: string) => known?.byName.get(name)?.title ?? name;
	const said = saidOf();
	/** What a screen reader says: of the last act, else of the marked row. */
	function saidOf(): string {
		if (put !== undefined) return put.said?.words ?? t("asking");
		if (copied?.kind === "done")
			return copied.of.kind === "entry"
				? t("copiedName", titleOf(copied.of.name))
				: t(place === "page" ? "copiedBuilt" : "copiedTogether");
		if (marked === undefined || !hasWords) return "";
		return t("marked", { name: marked.title, at: at + 1, of: found.length });
	}
	/** The forms of `tenant.torch-light` are for the page: the block in the rail has the look of the rail. */
	const form = place === "page" ? "" : undefined;
	/** What the Prompt Builder and the bar of the rail both have. */
	const ofSelected = {
		box,
		copied: copied?.of.kind === "together" ? copied : undefined,
		put: put?.of.kind === "together" ? put : undefined,
		isPutting,
		offered:
			typeof library === "string"
				? []
				: goesWellWith(
						selected,
						chosen.map((entry) => storedOf(entry, versionOf(entry.name))),
						library,
					),
		onCopy: () => copyText(together, built),
		onPut: (to: BoxOfChat) => putText(together, built, to),
	};
	const setsShown = { titleOf, onPick: ({ names }: PromptSet) => select(names) };
	const setsFound = hasWords ? (known?.searchSets(query).slice(0, SETS_FOUND) ?? []) : [];
	return (
		// biome-ignore lint/a11y/noStaticElementInteractions: one place for all the buttons in it.
		<div
			className={styles.finder}
			data-place={place}
			data-prompts-finder=""
			data-tenant-parts={form}
			onKeyDown={onHeldKey}
		>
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
								startOver();
							}}
							type="button"
						>
							{t(GROUP_WORDS[one])}
						</button>
					))}
				</fieldset>
				<div className={styles.sorting}>
					<label className={styles.showBy}>
						<span>{t("showByLabel")}</span>
						<select
							data-prompts-show-by=""
							onChange={({ target }) => {
								const by = SHOW_BY.find((one) => one === target.value);
								if (by === undefined) return;
								setShowBy(by);
								startOver();
							}}
							value={showBy}
						>
							{SHOW_BY.map((by) => (
								<option key={by} value={by}>
									{t("showBy", by)}
								</option>
							))}
						</select>
					</label>
					<FilterButton
						filter={filter}
						onChange={(next) => {
							setFilter(next);
							startOver();
						}}
					/>
				</div>
			</div>
			<output className={styles.unseen}>{said}</output>
			{stars.kind === "failed" ? <ErrorLine text={t("starsFailed")} /> : null}
			{known === undefined ? null : (
				<AllSets
					{...setsShown}
					isHidden={hasWords}
					isOpenAtFirst={place === "page" && !isNarrow}
					sets={known.sets}
				/>
			)}
			{setsFound.length === 0 ? null : <FoundSets {...setsShown} sets={setsFound} />}
			{found.length === matching.length ? null : (
				<p className={styles.hidden} data-prompts-hidden="">
					{t("shownOf", { shown: found.length, all: matching.length })}
					<Button aria-label={t("clearFiltersName")} density="compact" hierarchy="tertiary" onClick={clearFilters}>
						{t("clearFilters")}
					</Button>
				</p>
			)}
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
						{t(matching.length === 0 ? "nothing" : "nothingLeft")}
					</p>
				) : null}
				{typeof library === "string" ? null : (
					<ul className={styles.rows} data-prompts-list="" data-tenant-list={form} ref={list}>
						{/* One list, with the headings among the rows: a row that goes to another group keeps its focus and its text. */}
						{groups.flatMap(({ of, entries }) => [
							<GroupHeading key={`heading ${keyOf(of)}`} of={of} place={place} />,
							...entries.map((entry) => {
								const index = selected.indexOf(entry.name);
								return (
									<EntryRow
										acts={acts}
										at={index < 0 ? undefined : index + 1}
										box={box}
										copied={isEntry(copied?.of, entry.name) ? copied : undefined}
										entry={entry}
										group={
											showBy === "weight" && !hasWords ? t("topic", entry.topic) : t("weight", entry.weight)
										}
										isMarked={entry === marked}
										isOpen={entry.name === opened}
										isPutting={isPutting}
										key={entry.name}
										place={place}
										put={isEntry(put?.of, entry.name) ? put : undefined}
										source={library.source}
										stars={rated?.get(entry.name)}
										version={versionOf(entry.name)}
									/>
								);
							}),
						])}
					</ul>
				)}
			</div>
			{typeof library === "string" || (place === "rail" && chosen.length === 0) ? null : place === "page" ? (
				<Builder
					{...ofSelected}
					built={built}
					chosen={chosen}
					isFoldedAtFirst={isNarrow}
					onSelect={select}
					selected={selected}
					titleOf={titleOf}
				/>
			) : (
				<TogetherBar
					{...ofSelected}
					count={chosen.length}
					onAdd={(name) => select([...selected, name])}
					onClear={() => {
						select([]);
						focusSearch();
					}}
				/>
			)}
			{stars.kind === "ready" && asked !== undefined ? (
				<StarsPopover
					anchor={() => inRow(asked.entry.name, "[data-prompts-stars]")}
					asked={asked}
					// The row can be gone from the list. On a phone the search would open the keyboard.
					focusAfter={() =>
						inRow(asked.entry.name, '[data-prompts-star][tabindex="0"]') ??
						(isNarrow ? null : field.current) ??
						false
					}
					hasStars={stars.rated.has(asked.entry.name)}
					held={stars.held}
					isSaving={isSaving}
					onSaving={setIsSaving}
					popup={popup}
				/>
			) : null}
			{typeof library === "string" || place === "rail" ? null : <SourceLine source={library.source} />}
		</div>
	);
}

/** The library with what the page looks up in it. */
function knownOf(library: Library) {
	const { entries, sets } = library;
	const byName = new Map(entries.map((entry) => [entry.name, entry]));
	const readSet = ({ title, when, names }: PromptSet) => ({
		name: title,
		also: "",
		description: when,
		text: names.map((name) => byName.get(name)?.title ?? "").join(" "),
	});
	return { sets, byName, search: searchOf(entries, searchedOf), searchSets: searchOf(sets, readSet) };
}

/** The heading of a group, a line of the list; nothing for the group of all. */
function GroupHeading({ of, place }: { readonly of: GroupOf; readonly place: FinderProps["place"] }) {
	const { t } = useMessages(messages);
	const words = wordsOf();
	if (words === undefined) return null;
	return (
		<li className={styles.heading} data-prompts-heading={keyOf(of)}>
			<h2>{words.title}</h2>
			{words.line === undefined || place === "rail" ? null : <p>{words.line}</p>}
		</li>
	);

	function wordsOf(): { readonly title: string; readonly line?: string } | undefined {
		switch (of.kind) {
			case "topic":
				return { title: t("topic", of.topic), line: t("topicLine", of.topic) };
			case "weight":
				return { title: t("weight", of.weight), line: t("weightLine", of.weight) };
			case "stars":
				return of.stars === "unrated"
					? { title: t("unrated") }
					: { title: t("starsHeading", of.stars), line: t("starsWord", of.stars) };
			case "all":
				return undefined;
			default: {
				const _exhaustive: never = of;
				return _exhaustive;
			}
		}
	}
}

/** The name of a group in the list. */
function keyOf(of: GroupOf): string {
	switch (of.kind) {
		case "topic":
			return of.topic;
		case "weight":
			return of.weight;
		case "stars":
			return `stars-${of.stars}`;
		case "all":
			return "all";
		default: {
			const _exhaustive: never = of;
			return _exhaustive;
		}
	}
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
