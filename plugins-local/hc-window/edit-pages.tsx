// "Edit Pages" of the right rail: the pages in four parts (Roam, Servr, Other and Inactive), each row with a handle to
// move it and a button that takes it out of the menu or puts it back. Nothing counts before "Save". And the buttons at the
// bottom of the rail.

import { Button } from "@earendil-works/elanor-react";
import { KeyboardIcon, type RegisteredApp, useMessages, useMessageText } from "@earendil-works/pi-roam/v1/web";
import {
	Fragment,
	type KeyboardEvent,
	memo,
	type PointerEvent,
	useEffect,
	useLayoutEffect,
	useRef,
	useState,
} from "react";
import styles from "./edit-pages.module.css";
import { useOnline } from "./hold.ts";
import type { Hotkeys } from "./hotkeys-draft.ts";
import { messages } from "./messages.ts";
import { type PagesEditing, type PagesIn, useSavedPages } from "./page-draft.ts";
import { defaultSection, LIST_NAMES, type ListName, PAGE_SECTIONS } from "./page-lists.ts";
import rail from "./right-rail.module.css";
import { followRowDrag } from "./row-drag.ts";
import { ThemePicker } from "./theme-picker.tsx";

/** The message keys for the four page lists (the three visible sections and Inactive). */
export const LIST_TITLE = {
	roam: "roamPages",
	servr: "servrPages",
	other: "otherPages",
	inactive: "inactivePages",
} as const satisfies { readonly [list in ListName]: string };

/** Where a row would land: before the row `before`; `null`: at the end of the list. */
type Landing = { readonly id: string; readonly to: ListName; readonly before: string | null };

/** Active drag: `id` is dragged; `target` is where it lands, or `undefined` when dropping changes nothing. */
type DragState = {
	readonly id: string;
	readonly target: { readonly to: ListName; readonly before: string | null } | undefined;
};

/** The list in place of the menu, while the person edits. */
export function PagesEdit({ editing }: { readonly editing: PagesEditing }) {
	const { t } = useMessages(messages);
	const text = useMessageText();
	const { pages, put, isSaving } = editing;
	const root = useRef<HTMLElement>(null);
	const [drag, setDrag] = useState<DragState>();
	const [said, setSaid] = useState("");
	/** Ends the drag that goes on now. */
	const stopDrag = useRef<() => void>(undefined);
	const draggingId = useRef<string>(undefined);
	useEffect(() => () => stopDrag.current?.(), []);
	useEffect(() => {
		const activeId = draggingId.current;
		if (activeId === undefined) return;
		const stillThere = !isSaving && LIST_NAMES.some((list) => pages[list].some((one) => one.id === activeId));
		if (stillThere) return;
		stopDrag.current?.();
		stopDrag.current = undefined;
		draggingId.current = undefined;
		setDrag(undefined);
	}, [isSaving, pages]);
	/** The part that gets the focus after the next render, because the one that had it moves or goes. */
	const focusNext = useRef<{ readonly selector: string; readonly preventScroll: boolean }>(undefined);
	useLayoutEffect(() => {
		const next = focusNext.current;
		if (next === undefined) return;
		focusNext.current = undefined;
		root.current?.querySelector<HTMLElement>(next.selector)?.focus({ preventScroll: next.preventScroll });
	});

	const move = ({ id, to, before }: Landing) => {
		if (!canMove(pages, id, to, before)) return;
		put(id, to, before);
		const others = pages[to].filter((page) => page.id !== id);
		const at = before === null ? others.length : others.findIndex((page) => page.id === before);
		const page = LIST_NAMES.flatMap((list) => pages[list]).find((one) => one.id === id);
		if (page !== undefined)
			setSaid(
				t("pageMoved", {
					page: text(page.title),
					list: t(LIST_TITLE[to]),
					place: at + 1,
					count: others.length + 1,
				}),
			);
	};
	const drop = (next: Landing) => {
		if (!canMove(pages, next.id, next.to, next.before)) return;
		// Moving a row across sections mounts a new node (and reordering can blur it), so keep handle focus.
		const active = document.activeElement;
		if (active instanceof HTMLElement && active.dataset.hcPageHandle === next.id && root.current?.contains(active)) {
			focusNext.current = { selector: `[data-hc-page-handle="${next.id}"]`, preventScroll: true };
		}
		move(next);
	};
	const change = (id: string, from: ListName) => {
		const rows = pages[from];
		const at = rows.findIndex((page) => page.id === id);
		// The next row comes to the place of this one, so that a second press takes that one out.
		const next = rows[at + 1] ?? rows[at - 1];
		focusNext.current = {
			selector: next === undefined ? "h2" : `[data-hc-page-put="${next.id}"]`,
			preventScroll: true,
		};
		move({ id, to: from === "inactive" ? defaultSection(id) : "inactive", before: null });
	};
	const step = (event: KeyboardEvent, id: string, list: ListName) => {
		const { key, altKey, ctrlKey, metaKey, shiftKey } = event;
		if ((key !== "ArrowUp" && key !== "ArrowDown") || altKey || ctrlKey || metaKey || shiftKey) return;
		event.preventDefault();
		const rows = pages[list];
		const at = rows.findIndex((page) => page.id === id);
		if (at < 0) return;
		const up = key === "ArrowUp";
		let next: Landing | undefined;
		if (up && at > 0) next = { id, to: list, before: rows[at - 1]!.id };
		else if (!up && at < rows.length - 1) next = { id, to: list, before: rows[at + 2]?.id ?? null };
		else if (list !== "inactive") {
			const section = PAGE_SECTIONS.indexOf(list);
			const target = PAGE_SECTIONS[up ? section - 1 : section + 1];
			if (target !== undefined) next = { id, to: target, before: up ? null : (pages[target][0]?.id ?? null) };
		}
		if (next === undefined) return;
		focusNext.current = { selector: `[data-hc-page-handle="${id}"]`, preventScroll: false };
		move(next);
	};
	// A page can come or go during a drag.
	const latest = useRef({ pages, drop });
	useLayoutEffect(() => {
		latest.current = { pages, drop };
	});
	const onDrag = (event: PointerEvent, id: string) => {
		if (event.button !== 0 || !(event.target instanceof Element)) return;
		if (event.target.closest("[data-hc-page-put]") !== null) return;
		// A finger on the rest of the row scrolls the list.
		if (event.pointerType === "touch" && event.target.closest("[data-hc-page-handle]") === null) return;
		const edit = root.current!;
		let last: DragState | undefined;
		stopDrag.current?.();
		draggingId.current = id;
		stopDrag.current = followRowDrag(
			event,
			edit.parentElement!,
			(y) => {
				const next = dragStateAt(edit, latest.current.pages, id, y);
				last = next;
				setDrag((prev) =>
					prev?.id === next.id &&
					prev.target?.to === next.target?.to &&
					prev.target?.before === next.target?.before
						? prev
						: next,
				);
			},
			(dropped) => {
				stopDrag.current = undefined;
				draggingId.current = undefined;
				setDrag(undefined);
				if (dropped && last?.target !== undefined)
					latest.current.drop({ id: last.id, to: last.target.to, before: last.target.before });
			},
		);
	};

	const landing =
		drag?.target !== undefined && canMove(pages, drag.id, drag.target.to, drag.target.before)
			? drag.target
			: undefined;
	const part = (list: ListName, none: string) => (
		<div className={rail.card} data-hc-pages-part={list}>
			<h3 className={styles.part} id={`hc-pages-${list}`}>
				{t(LIST_TITLE[list])}
			</h3>
			<ul
				aria-labelledby={`hc-pages-${list}`}
				className={styles.rows}
				data-end={landing?.to === list && landing.before === null ? "" : undefined}
			>
				{pages[list].map((page) => (
					<EditRow
						isDragged={drag?.id === page.id}
						isLanding={landing?.to === list && landing.before === page.id}
						key={page.id}
						list={list}
						onChange={change}
						onDrag={onDrag}
						onStep={step}
						page={page}
					/>
				))}
				{pages[list].length === 0 ? <li className={styles.none}>{none}</li> : null}
			</ul>
		</div>
	);
	return (
		<section className={styles.edit} data-hc-pages-edit="" inert={isSaving} ref={root}>
			<h2 className={styles.heading} tabIndex={-1}>
				{t("pages")}
			</h2>
			{part("roam", t("noSectionPages"))}
			{part("servr", t("noSectionPages"))}
			{part("other", t("noSectionPages"))}
			{part("inactive", t("noInactivePages"))}
			<p aria-live="polite" className={styles.unseen}>
				{said}
			</p>
		</section>
	);
}

function EditRow({
	page: { id, title, icon: Icon },
	list,
	isDragged,
	isLanding,
	onChange,
	onDrag,
	onStep,
}: {
	readonly page: RegisteredApp;
	readonly list: ListName;
	readonly isDragged: boolean;
	/** The dragged row would land before this one. */
	readonly isLanding: boolean;
	readonly onChange: (id: string, from: ListName) => void;
	readonly onDrag: (event: PointerEvent, id: string) => void;
	readonly onStep: (event: KeyboardEvent, id: string, list: ListName) => void;
}) {
	const { t } = useMessages(messages);
	const name = useMessageText()(title);
	const isInactive = list === "inactive";
	const label = t(isInactive ? "activate" : "deactivate", name);
	return (
		<li
			className={styles.row}
			data-dragged={isDragged ? "" : undefined}
			data-hc-page-row={id}
			data-landing={isLanding ? "" : undefined}
			onPointerDown={(event) => onDrag(event, id)}
		>
			<button
				aria-label={t("movePage", name)}
				className={styles.handle}
				// The drawer of a phone must not take the drag for a swipe that closes it.
				data-base-ui-swipe-ignore=""
				data-hc-page-handle={id}
				onKeyDown={(event) => onStep(event, id, list)}
				title={t("movePageWhat")}
				type="button"
			>
				<svg aria-hidden="true" viewBox="0 0 8 14">
					<path d="M1 1h2v2H1zM5 1h2v2H5zM1 6h2v2H1zM5 6h2v2H5zM1 11h2v2H1zM5 11h2v2H5z" />
				</svg>
			</button>
			<span aria-hidden="true" className={styles.icon}>
				<Icon />
			</span>
			<span className={styles.name} title={name}>
				{name}
			</span>
			<button
				aria-label={label}
				className={styles.put}
				data-hc-page-put={id}
				onClick={() => onChange(id, list)}
				title={label}
				type="button"
			>
				<svg aria-hidden="true" viewBox="0 0 14 14">
					<path d={isInactive ? "M2 6h4V2h2v4h4v2H8v4H6V8H2z" : "M2 6h10v2H2z"} />
				</svg>
			</button>
		</li>
	);
}

/** Whether putting `id` into `to` before `before` leaves the visible rows unchanged. */
function isSamePlace(pages: PagesIn, id: string, to: ListName, before: string | null): boolean {
	const at = pages[to].findIndex((one) => one.id === id);
	return at >= 0 && before === (pages[to][at + 1]?.id ?? null);
}

/** Whether putting `id` into `to` before `before` moves a visible page to a valid visible place. */
function canMove(pages: PagesIn, id: string, to: ListName, before: string | null): boolean {
	if (before === id || isSamePlace(pages, id, to, before)) return false;
	if (!LIST_NAMES.some((list) => pages[list].some((one) => one.id === id))) return false;
	return before === null || pages[to].some((page) => page.id === before);
}

/** Where the row `id` lands at the height `y`: each part begins at its heading; `target` is `undefined` for a no-op slot. */
function dragStateAt(edit: Element, pages: PagesIn, id: string, y: number): DragState {
	let to: ListName = LIST_NAMES[0];
	for (const list of LIST_NAMES.slice(1)) {
		const part = edit.querySelector(`[data-hc-pages-part=${list}]`);
		if (part !== null && y >= part.getBoundingClientRect().top) to = list;
	}
	const rows = edit.querySelectorAll<HTMLElement>(`[data-hc-pages-part=${to}] [data-hc-page-row]`);
	const before =
		[...rows].find((row) => {
			const { top, height } = row.getBoundingClientRect();
			return row.dataset.hcPageRow !== id && y < top + height / 2;
		})?.dataset.hcPageRow ?? null;
	return { id, target: canMove(pages, id, to, before) ? { to, before } : undefined };
}

/** An Enter that is still held does not press the button that comes in the place of the last one. */
const noRepeat = (event: KeyboardEvent) => {
	if (event.key === "Enter" && event.repeat) event.preventDefault();
};

/** The buttons of an edit: they take the place of those that started it. */
function EditButtons({
	of,
	saveText,
	editing: { save, discard, canSave, isSaving },
	onPress,
}: {
	readonly of: "pages" | "hotkeys";
	readonly saveText: string;
	readonly editing: Pick<PagesEditing, "save" | "discard" | "canSave" | "isSaving">;
	readonly onPress: () => void;
}) {
	const { t } = useMessages(messages);
	return (
		<>
			<Button
				{...{ [`data-hc-${of}-save`]: "" }}
				density="compact"
				disabled={!canSave}
				hierarchy="primary"
				onClick={() => {
					onPress();
					void save();
				}}
				onKeyDown={noRepeat}
				pending={isSaving}
			>
				{saveText}
			</Button>
			<Button
				{...{ [`data-hc-${of}-discard`]: "" }}
				density="compact"
				disabled={isSaving}
				hierarchy="tertiary"
				onClick={() => {
					onPress();
					discard();
				}}
				onKeyDown={noRepeat}
			>
				{t("discardPages")}
			</Button>
		</>
	);
}

/**
 * The buttons at the bottom of the rail, which stay in view: the Theme, "Hotkeys" and "Edit Pages", or those of what
 * shows in place of the pages.
 */
export const RailBar = memo(function RailBar({
	editing,
	hotkeys,
}: {
	readonly editing: PagesEditing;
	readonly hotkeys: Hotkeys;
}) {
	const { t } = useMessages(messages);
	const online = useOnline();
	const { draft, start, isFixed } = editing;
	const bar = useRef<HTMLElement>(null);
	/** The person pressed a button that goes: the focus goes to this part, which comes in its place. */
	const next = useRef<string>(undefined);
	const mode = draft !== null ? "pages" : hotkeys.mode;
	// biome-ignore lint/correctness/useExhaustiveDependencies: the parts change with the mode.
	useLayoutEffect(() => {
		const selector = next.current;
		next.current = undefined;
		// The person can have gone on to a terminal while the save ran.
		if (selector === undefined || document.activeElement !== document.body) return;
		const part = bar.current?.parentElement?.querySelector<HTMLElement>(selector);
		part?.focus({ preventScroll: true });
		if (selector === PAGES_HEADING || selector === HOTKEYS_HEADING) part?.scrollIntoView({ block: "start" });
	}, [mode]);
	const afterEdit = () => {
		next.current = LAST_BUTTON;
	};
	const isPages = mode === "pages" || mode === "closed";
	const isEditing = mode === "pages" || mode === "edit";
	const note =
		isPages && isFixed
			? t("pagesFixed")
			: isEditing && !online
				? t("pagesOffline")
				: (draft?.failure ?? hotkeys.failure);
	return (
		<footer className={styles.bar} data-hc-rail-bar="" ref={bar}>
			<output className={styles.note} data-hc-pages-said="">
				{note}
			</output>
			{mode === "pages" ? (
				<EditButtons editing={editing} key="pages" of="pages" onPress={afterEdit} saveText={t("savePages")} />
			) : mode === "edit" ? (
				<EditButtons editing={hotkeys} key="edit" of="hotkeys" onPress={afterEdit} saveText={t("saveHotkeys")} />
			) : mode === "view" ? (
				<Fragment key="view">
					<Button
						className={styles.first}
						data-hc-hotkeys-close=""
						density="compact"
						hierarchy="tertiary"
						onClick={() => {
							next.current = "[data-hc-hotkeys-open]";
							hotkeys.close();
						}}
						onKeyDown={noRepeat}
					>
						{t("toPages")}
					</Button>
					<Button
						data-hc-hotkeys-edit=""
						density="compact"
						disabled={hotkeys.entries === undefined}
						hierarchy="tertiary"
						onClick={() => {
							// Not at the start of the list: the person can have scrolled to a key.
							next.current = "[data-hc-hotkeys=edit] h2";
							hotkeys.edit();
						}}
						onKeyDown={noRepeat}
					>
						{t("editHotkeys")}
					</Button>
				</Fragment>
			) : (
				<Fragment key="closed">
					<ThemePicker />
					<Button
						aria-label={t("hotkeys")}
						data-hc-hotkeys-open=""
						density="compact"
						hierarchy="tertiary"
						onClick={() => {
							next.current = HOTKEYS_HEADING;
							hotkeys.open();
						}}
						onKeyDown={noRepeat}
						title={t("hotkeys")}
					>
						<KeyboardIcon aria-hidden="true" className={styles.hotkeysIcon} />
						<span className={styles.hotkeysName}>{t("hotkeys")}</span>
					</Button>
					{isFixed ? null : (
						<Button
							data-hc-pages-start=""
							density="compact"
							disabled={start === undefined}
							hierarchy="tertiary"
							onClick={() => {
								next.current = PAGES_HEADING;
								start?.();
							}}
							onKeyDown={noRepeat}
						>
							{t("editPages")}
						</Button>
					)}
				</Fragment>
			)}
		</footer>
	);
});

const PAGES_HEADING = "[data-hc-pages-edit] h2";
const HOTKEYS_HEADING = "[data-hc-hotkeys] h2";
/** After an edit, the button that started it, and the one before it when the pages are fixed meanwhile. */
const LAST_BUTTON = "[data-hc-rail-bar] > button:last-of-type";

/** What the person must know of the menu: why it is empty, or not in the saved order. */
export function PagesNote({ enabled = true, isEmpty }: { readonly enabled?: boolean; readonly isEmpty: boolean }) {
	const { t } = useMessages(messages);
	const hold = useSavedPages(enabled);
	if (hold.kind === "loading") return null;
	const fault = hold.kind === "ready" ? hold.held.data.saved.fault : undefined;
	const notes = [
		fault === undefined ? t("pagesUnknown") : fault === null ? undefined : t("pagesFault", fault),
		isEmpty ? t("noActivePages") : undefined,
	].filter((note) => note !== undefined);
	return notes.length === 0 ? null : (
		<p className={styles.note} data-hc-pages-note="">
			{notes.join(" ")}
		</p>
	);
}
