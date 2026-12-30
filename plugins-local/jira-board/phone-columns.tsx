// Phone layout helpers (below 700 px): viewport query, column strip with drag targets, and filter bottom drawer.

import { Button, Drawer, Search } from "@earendil-works/elanor-react";
import { CheckIcon, CloseSmallIcon, useMessages, useSheet } from "@earendil-works/pi-roam/v1/web";
import { useEffect, useRef, useSyncExternalStore } from "react";
import styles from "./board.module.css";
import type { ColumnGroup } from "./board-logic.ts";
import { epicHueOf } from "./epic-hue.ts";
import {
	type BoardFilter,
	type EpicOption,
	hasActiveFilter,
	NO_EPIC_KEY,
	type PersonOption,
	UNASSIGNED_ID,
} from "./filter.ts";
import look from "./look.module.css";
import { hueStyle, PersonMark, TypeMarked } from "./marks.tsx";
import { messages } from "./messages.ts";
import type { TicketType } from "./own.ts";
import toolbarStyles from "./toolbar.module.css";

const PHONE_QUERY = "(max-width: 699px)";
let phoneMedia: MediaQueryList | undefined;

function getPhoneMedia(): MediaQueryList {
	phoneMedia ??= window.matchMedia(PHONE_QUERY);
	return phoneMedia;
}

function isPhoneNow(): boolean {
	return getPhoneMedia().matches;
}

function subscribePhone(listener: () => void): () => void {
	const media = getPhoneMedia();
	media.addEventListener("change", listener);
	return () => media.removeEventListener("change", listener);
}

/** Whether the viewport is below 700 px, matching the CSS phone breakpoint. */
export function usePhoneViewport(): boolean {
	return useSyncExternalStore(subscribePhone, isPhoneNow, () => false);
}

/** Props of the phone column strip. */
export type PhoneColumnStripProps = {
	readonly allGroups: readonly ColumnGroup[];
	readonly filteredGroups: readonly ColumnGroup[];
	readonly filtered: boolean;
	readonly activeColumnId: string;
	readonly dragging: boolean;
	readonly blockedIds: ReadonlySet<string> | null;
	readonly onSelectColumn: (columnId: string) => void;
};

/** Horizontally scrolling strip of columns (name, count, load line) acting as tabs and drag targets on phone. */
export function PhoneColumnStrip({
	allGroups,
	filteredGroups,
	filtered,
	activeColumnId,
	dragging,
	blockedIds,
	onSelectColumn,
}: PhoneColumnStripProps) {
	const { t } = useMessages(messages);
	const stripRef = useRef<HTMLDivElement | null>(null);

	useEffect(() => {
		const strip = stripRef.current;
		if (strip === null) return;
		const tab = strip.querySelector<HTMLElement>(`[data-jb-strip-col="${CSS.escape(activeColumnId)}"]`);
		tab?.scrollIntoView({ behavior: "auto", inline: "nearest", block: "nearest" });
	}, [activeColumnId]);

	return (
		<nav
			aria-label={t("phoneColumnsLabel")}
			className={styles.phoneStrip}
			data-dragging={dragging ? "true" : undefined}
			data-jb-phone-strip=""
			ref={stripRef}
		>
			{allGroups.map((allGroup, index) => {
				const { column } = allGroup;
				const shown = filteredGroups[index] ?? allGroup;
				const totalCount = allGroup.tickets.length;
				const shownCount = shown.tickets.length;
				const isActive = column.id === activeColumnId;
				const blocked = dragging && blockedIds !== null && !blockedIds.has(column.id);
				const over = column.max !== null && totalCount > column.max;
				const full = column.max !== null && totalCount === column.max;
				const under = column.min !== null && totalCount < column.min;
				const loadTone = over
					? "over"
					: full
						? "full"
						: under
							? "under"
							: column.stage === "done"
								? "done"
								: "normal";
				const loadPercent =
					column.max !== null && column.max > 0 ? Math.min(100, (totalCount / column.max) * 100) : 0;
				const countText = filtered
					? `${shownCount}/${totalCount}`
					: column.max === null
						? `${totalCount}`
						: `${totalCount}/${column.max}`;

				return (
					<button
						aria-current={isActive ? "true" : undefined}
						className={styles.stripTab}
						data-active={isActive ? "true" : undefined}
						data-drop-state={blocked ? "blocked" : "open"}
						data-jb-strip-col={column.id}
						key={column.id}
						onClick={() => onSelectColumn(column.id)}
						type="button"
					>
						<span className={styles.stripRow}>
							<span className={styles.stripName}>{column.name}</span>
							<span className={over ? styles.stripCountOver : styles.stripCount}>{countText}</span>
						</span>
						<span
							aria-hidden="true"
							className={styles.stripLoadTrack}
							data-has-limit={column.max !== null ? "true" : undefined}
						>
							<span
								className={styles.stripLoadFill}
								data-load={loadTone}
								style={{ inlineSize: `${loadPercent}%` }}
							/>
						</span>
					</button>
				);
			})}
		</nav>
	);
}

/** Props of the compact phone filter bar and bottom drawer. */
export type PhoneFilterBarProps = {
	readonly filter: BoardFilter;
	readonly shownCount: number;
	readonly totalCount: number;
	readonly people: readonly PersonOption[];
	readonly epics: readonly EpicOption[];
	readonly types: readonly TicketType[];
	readonly onQueryChange: (query: string) => void;
	readonly onTogglePerson: (id: string) => void;
	readonly onToggleEpic: (key: string) => void;
	readonly onToggleType: (id: string) => void;
	readonly onClear: () => void;
};

/** Compact phone row holding one Filters button with active count badge, opening a bottom sheet. */
export function PhoneFilterBar({
	filter,
	shownCount,
	totalCount,
	people,
	epics,
	types,
	onQueryChange,
	onTogglePerson,
	onToggleEpic,
	onToggleType,
	onClear,
}: PhoneFilterBarProps) {
	const { t } = useMessages(messages);
	const sheet = useSheet();
	const isFiltered = hasActiveFilter(filter);
	const activeCount =
		(filter.query.trim() !== "" ? 1 : 0) + filter.people.length + filter.epics.length + filter.types.length;
	const isOpen = sheet.isOpen("filters");

	return (
		<div className={toolbarStyles.phoneBar} data-jb-phone-toolbar="">
			<Button
				className={toolbarStyles.phoneFilterBtn}
				data-active={activeCount > 0 ? "true" : undefined}
				data-jb-phone-filter-btn=""
				hierarchy="secondary"
				onClick={() => sheet.open("filters")}
			>
				{activeCount > 0 ? t("phoneFiltersCount", activeCount) : t("phoneFilters")}
			</Button>

			{isFiltered ? (
				<div className={toolbarStyles.phoneStatus}>
					<span className={toolbarStyles.count} data-jb-filter-count="">
						{t("filteredCount", shownCount, totalCount)}
					</span>
					<Button className={toolbarStyles.phoneClearBtn} data-jb-clear="" hierarchy="tertiary" onClick={onClear}>
						{t("clearFilters")}
					</Button>
				</div>
			) : null}

			<Drawer.Root
				onOpenChange={(open) => {
					if (!open) sheet.close();
				}}
				open={isOpen}
			>
				<Drawer.VirtualKeyboardProvider>
					<Drawer.Portal>
						<Drawer.Backdrop />
						<Drawer.Viewport className={toolbarStyles.drawerViewport}>
							<Drawer.Popup
								className={`${look.above} ${toolbarStyles.drawerPopup}`}
								data-jb-phone-filter-sheet=""
							>
								<span aria-hidden="true" className={toolbarStyles.drawerHandle} />
								<div className={toolbarStyles.drawerHead}>
									<Drawer.Title className={toolbarStyles.drawerTitle}>{t("phoneFilters")}</Drawer.Title>
									<span className={toolbarStyles.count}>{t("filteredCount", shownCount, totalCount)}</span>
								</div>

								<div className={toolbarStyles.drawerBody}>
									<div className={toolbarStyles.drawerSection}>
										<Search
											aria-label={t("searchLabel")}
											className={toolbarStyles.drawerSearchInput}
											data-jb-search=""
											endAdornment={
												filter.query === "" ? undefined : (
													<button
														aria-label={t("searchClear")}
														className={toolbarStyles.drawerSearchClear}
														onClick={() => onQueryChange("")}
														type="button"
													>
														<CloseSmallIcon />
													</button>
												)
											}
											onChange={(event) => onQueryChange(event.currentTarget.value)}
											placeholder={t("searchPlaceholder")}
											rootClassName={toolbarStyles.drawerSearchRoot}
											type="text"
											value={filter.query}
										/>
									</div>

									{people.length === 0 ? null : (
										<fieldset className={toolbarStyles.drawerSection}>
											<legend className={toolbarStyles.drawerSectionLabel}>{t("peopleFilter")}</legend>
											<div className={toolbarStyles.drawerList}>
												{people.map((option) => {
													const active = filter.people.includes(option.id);
													const label = option.person === null ? t("nobody") : option.person.name;
													return (
														<button
															aria-pressed={active}
															className={toolbarStyles.drawerRow}
															data-active={active ? "true" : undefined}
															data-jb-face={option.id === UNASSIGNED_ID ? "nobody" : option.id}
															key={option.id === UNASSIGNED_ID ? "__nobody__" : option.id}
															onClick={() => onTogglePerson(option.id)}
															type="button"
														>
															<span aria-hidden="true" className={toolbarStyles.checkSlot}>
																{active ? <CheckIcon /> : null}
															</span>
															<PersonMark label={label} person={option.person} size="small" />
															<span className={toolbarStyles.rowName}>{label}</span>
														</button>
													);
												})}
											</div>
										</fieldset>
									)}

									{epics.length === 0 ? null : (
										<fieldset className={toolbarStyles.drawerSection}>
											<legend className={toolbarStyles.drawerSectionLabel}>{t("epicsFilter")}</legend>
											<div className={toolbarStyles.drawerList}>
												{epics.map((option) => {
													const active = filter.epics.includes(option.key);
													const epic = option.epic;
													const label = epic === null ? t("noEpic") : epic.name;
													return (
														<button
															aria-pressed={active}
															className={toolbarStyles.drawerRow}
															data-active={active ? "true" : undefined}
															data-jb-epic-option={option.key === NO_EPIC_KEY ? "none" : option.key}
															key={option.key === NO_EPIC_KEY ? "__none__" : option.key}
															onClick={() => onToggleEpic(option.key)}
															type="button"
														>
															<span aria-hidden="true" className={toolbarStyles.checkSlot}>
																{active ? <CheckIcon /> : null}
															</span>
															<span
																aria-hidden="true"
																className={toolbarStyles.epicSwatch}
																style={hueStyle(epicHueOf(epic ?? undefined))}
															/>
															<span className={toolbarStyles.rowName}>{label}</span>
															<span className={toolbarStyles.epicCount}>
																{epic === null ? option.count : t("epicProgress", epic.done, epic.all)}
															</span>
														</button>
													);
												})}
											</div>
										</fieldset>
									)}

									{types.length === 0 ? null : (
										<fieldset className={toolbarStyles.drawerSection}>
											<legend className={toolbarStyles.drawerSectionLabel}>{t("typesFilter")}</legend>
											<div className={toolbarStyles.drawerList}>
												{types.map((type) => {
													const active = filter.types.includes(type.id);
													return (
														<button
															aria-pressed={active}
															className={toolbarStyles.drawerRow}
															data-active={active ? "true" : undefined}
															data-jb-type-option={type.id}
															key={type.id}
															onClick={() => onToggleType(type.id)}
															type="button"
														>
															<span aria-hidden="true" className={toolbarStyles.checkSlot}>
																{active ? <CheckIcon /> : null}
															</span>
															<TypeMarked type={type} />
															<span className={toolbarStyles.rowName}>{type.name}</span>
														</button>
													);
												})}
											</div>
										</fieldset>
									)}
								</div>

								<div className={toolbarStyles.drawerFoot}>
									<Button
										className={toolbarStyles.drawerAction}
										disabled={!isFiltered}
										hierarchy="tertiary"
										onClick={onClear}
									>
										{t("clearFilters")}
									</Button>
									<Button
										className={toolbarStyles.drawerAction}
										hierarchy="primary"
										onClick={() => sheet.close()}
									>
										{t("phoneDone")}
									</Button>
								</div>
							</Drawer.Popup>
						</Drawer.Viewport>
					</Drawer.Portal>
				</Drawer.VirtualKeyboardProvider>
			</Drawer.Root>
		</div>
	);
}
