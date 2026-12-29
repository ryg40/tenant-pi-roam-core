// The quiet filter and lanes toolbar between the board head and the columns.

import { Button, Chip, IconButton, Search, SegmentedControl } from "@earendil-works/elanor-react";
import {
	CheckIcon,
	CloseSmallIcon,
	ExpandMoreIcon,
	Popover,
	useMessages,
	usePopup,
} from "@earendil-works/pi-roam/v1/web";
import type { RefObject } from "react";
import { epicHueOf } from "./epic-hue.ts";
import {
	type BoardFilter,
	type EpicOption,
	hasActiveFilter,
	type LaneMode,
	NO_EPIC_KEY,
	type PersonOption,
	UNASSIGNED_ID,
} from "./filter.ts";
import { TypeIcon } from "./icons.tsx";
import { hueStyle, PersonMark, TypeMarked } from "./marks.tsx";
import { messages } from "./messages.ts";
import type { TicketType } from "./own.ts";
import styles from "./toolbar.module.css";

/** Props of the filter and lanes toolbar. */
export type ToolbarProps = {
	readonly filter: BoardFilter;
	readonly lanes: LaneMode;
	readonly shownCount: number;
	readonly totalCount: number;
	readonly people: readonly PersonOption[];
	readonly epics: readonly EpicOption[];
	readonly types: readonly TicketType[];
	readonly searchRef: RefObject<HTMLInputElement | null>;
	readonly onQueryChange: (query: string) => void;
	readonly onTogglePerson: (id: string) => void;
	readonly onToggleEpic: (key: string) => void;
	readonly onToggleType: (id: string) => void;
	readonly onClear: () => void;
	readonly onLanesChange: (mode: LaneMode) => void;
};

const MAX_VISIBLE_FACES = 8;

/** One quiet 36 px row with search, overlapping faces, epic/type menus, chips, count, Clear, and lane switch. */
export function Toolbar({
	filter,
	lanes,
	shownCount,
	totalCount,
	people,
	epics,
	types,
	searchRef,
	onQueryChange,
	onTogglePerson,
	onToggleEpic,
	onToggleType,
	onClear,
	onLanesChange,
}: ToolbarProps) {
	const { t } = useMessages(messages);
	const isFiltered = hasActiveFilter(filter);
	const hasPersonFilter = filter.people.length > 0;
	const visiblePeople = people.slice(0, MAX_VISIBLE_FACES);
	const overflowPeople = people.slice(MAX_VISIBLE_FACES);
	const activeOverflowCount = overflowPeople.filter((opt) => filter.people.includes(opt.id)).length;

	const epicMap = new Map(epics.map((option) => [option.key, option]));
	const typeMap = new Map(types.map((type) => [type.id, type]));

	return (
		<search aria-label={t("toolbarLabel")} className={styles.toolbar} data-jb-toolbar="">
			<div className={styles.group}>
				<Search
					aria-label={t("searchLabel")}
					className={styles.searchInput}
					data-jb-search=""
					density="compact"
					endAdornment={
						filter.query === "" ? (
							<kbd className={styles.keyHint}>/</kbd>
						) : (
							<IconButton
								aria-label={t("searchClear")}
								className={styles.searchClear}
								density="compact"
								hierarchy="tertiary"
								onClick={() => {
									onQueryChange("");
									searchRef.current?.focus();
								}}
							>
								<CloseSmallIcon />
							</IconButton>
						)
					}
					onChange={(event) => onQueryChange(event.currentTarget.value)}
					placeholder={t("searchPlaceholder")}
					ref={searchRef}
					rootClassName={styles.searchRoot}
					type="text"
					value={filter.query}
				/>

				{people.length === 0 ? null : (
					<fieldset
						aria-label={t("peopleFilter")}
						className={styles.faces}
						data-filtering={hasPersonFilter ? "true" : undefined}
					>
						{visiblePeople.map((option) => {
							const active = filter.people.includes(option.id);
							const label = option.person === null ? t("nobody") : option.person.name;
							return (
								<button
									aria-label={label}
									aria-pressed={active}
									className={styles.faceButton}
									data-active={active ? "true" : undefined}
									data-jb-face={option.id === UNASSIGNED_ID ? "nobody" : option.id}
									key={option.id === UNASSIGNED_ID ? "__nobody__" : option.id}
									onClick={() => onTogglePerson(option.id)}
									title={label}
									type="button"
								>
									<PersonMark label={label} person={option.person} size="small" />
								</button>
							);
						})}
						{overflowPeople.length === 0 ? null : (
							<MorePeopleMenu
								activeCount={activeOverflowCount}
								onToggle={onTogglePerson}
								options={overflowPeople}
								selected={filter.people}
							/>
						)}
					</fieldset>
				)}

				<span aria-hidden="true" className={styles.divider} />

				{epics.length === 0 ? null : <EpicMenu epics={epics} onToggle={onToggleEpic} selected={filter.epics} />}

				{types.length === 0 ? null : <TypeMenu onToggle={onToggleType} selected={filter.types} types={types} />}

				{filter.epics.length > 0 || filter.types.length > 0 ? (
					<div className={styles.chips}>
						{filter.epics.map((key) => {
							const option = epicMap.get(key);
							const label = key === NO_EPIC_KEY ? t("noEpic") : (option?.epic?.name ?? key);
							return (
								<Chip.Root
									className={styles.chip}
									data-jb-chip={`epic:${key === NO_EPIC_KEY ? "none" : key}`}
									density="compact"
									key={`epic:${key}`}
									render={
										<button
											aria-label={t("removeFilter", label)}
											onClick={() => onToggleEpic(key)}
											type="button"
										/>
									}
									variant="soft"
								>
									<span
										aria-hidden="true"
										className={styles.chipDot}
										style={hueStyle(epicHueOf(option?.epic ?? undefined))}
									/>
									<Chip.Label>{label}</Chip.Label>
									<span aria-hidden="true" className={styles.chipClose}>
										<CloseSmallIcon />
									</span>
								</Chip.Root>
							);
						})}
						{filter.types.map((id) => {
							const type = typeMap.get(id);
							const label = type?.name ?? id;
							return (
								<Chip.Root
									className={styles.chip}
									data-jb-chip={`type:${id}`}
									density="compact"
									key={`type:${id}`}
									render={
										<button
											aria-label={t("removeFilter", label)}
											onClick={() => onToggleType(id)}
											type="button"
										/>
									}
									variant="soft"
								>
									{type === undefined ? null : (
										<span aria-hidden="true" className={styles.chipType}>
											<TypeIcon mark={type.mark} />
										</span>
									)}
									<Chip.Label>{label}</Chip.Label>
									<span aria-hidden="true" className={styles.chipClose}>
										<CloseSmallIcon />
									</span>
								</Chip.Root>
							);
						})}
					</div>
				) : null}

				{isFiltered ? (
					<div className={styles.status}>
						<span className={styles.count} data-jb-filter-count="">
							{t("filteredCount", shownCount, totalCount)}
						</span>
						<Button
							className={styles.clearButton}
							data-jb-clear=""
							density="compact"
							hierarchy="tertiary"
							onClick={onClear}
						>
							{t("clearFilters")}
						</Button>
					</div>
				) : null}
			</div>

			<div className={styles.lanes}>
				<span className={styles.lanesLabel}>{t("lanesLabel")}</span>
				<SegmentedControl.Root<LaneMode>
					aria-label={t("lanesLabel")}
					className={styles.segmented}
					data-jb-lanes=""
					density="compact"
					onValueChange={(next) => {
						const picked = next[0];
						if (picked !== undefined) onLanesChange(picked);
					}}
					value={[lanes]}
				>
					<SegmentedControl.Item className={styles.segItem} data-jb-lane-mode="none" value="none">
						{t("laneNone")}
					</SegmentedControl.Item>
					<SegmentedControl.Item className={styles.segItem} data-jb-lane-mode="epic" value="epic">
						{t("laneEpic")}
					</SegmentedControl.Item>
					<SegmentedControl.Item className={styles.segItem} data-jb-lane-mode="person" value="person">
						{t("lanePerson")}
					</SegmentedControl.Item>
				</SegmentedControl.Root>
			</div>
		</search>
	);
}

function MorePeopleMenu({
	options,
	selected,
	activeCount,
	onToggle,
}: {
	readonly options: readonly PersonOption[];
	readonly selected: readonly string[];
	readonly activeCount: number;
	readonly onToggle: (id: string) => void;
}) {
	const { t } = useMessages(messages);
	const popup = usePopup();

	return (
		<Popover.Root popup={popup}>
			<Popover.Trigger
				render={
					<button
						aria-label={t("morePeopleLabel", options.length)}
						className={styles.moreFaces}
						data-active={activeCount > 0 ? "true" : undefined}
						data-jb-face-more=""
						type="button"
					/>
				}
			>
				{t("morePeople", options.length)}
			</Popover.Trigger>
			<Popover.Portal>
				<Popover.Positioner align="start" side="bottom" sideOffset={6}>
					<Popover.Popup className={styles.popup} data-jb-interactive="">
						<div className={styles.menuList}>
							{options.map((option) => {
								const active = selected.includes(option.id);
								const label = option.person === null ? t("nobody") : option.person.name;
								return (
									<button
										aria-pressed={active}
										className={styles.menuRow}
										data-active={active ? "true" : undefined}
										data-jb-face={option.id === UNASSIGNED_ID ? "nobody" : option.id}
										key={option.id === UNASSIGNED_ID ? "__nobody__" : option.id}
										onClick={() => onToggle(option.id)}
										type="button"
									>
										<span aria-hidden="true" className={styles.checkSlot}>
											{active ? <CheckIcon /> : null}
										</span>
										<PersonMark label={label} person={option.person} size="small" />
										<span className={styles.rowName}>{label}</span>
									</button>
								);
							})}
						</div>
					</Popover.Popup>
				</Popover.Positioner>
			</Popover.Portal>
		</Popover.Root>
	);
}

function EpicMenu({
	epics,
	selected,
	onToggle,
}: {
	readonly epics: readonly EpicOption[];
	readonly selected: readonly string[];
	readonly onToggle: (key: string) => void;
}) {
	const { t } = useMessages(messages);
	const popup = usePopup();

	return (
		<Popover.Root popup={popup}>
			<Popover.Trigger
				render={
					<Button
						className={styles.menuTrigger}
						data-active={selected.length > 0 ? "true" : undefined}
						data-jb-filter="epic"
						density="compact"
						hierarchy="tertiary"
						iconEnd={<ExpandMoreIcon />}
					/>
				}
			>
				{t("epicsFilter")}
			</Popover.Trigger>
			<Popover.Portal>
				<Popover.Positioner align="start" side="bottom" sideOffset={6}>
					<Popover.Popup className={styles.popupWide} data-jb-interactive="">
						<div className={styles.menuList}>
							{epics.map((option) => {
								const active = selected.includes(option.key);
								const epic = option.epic;
								const label = epic === null ? t("noEpic") : epic.name;
								const pct = epic === null || epic.all === 0 ? 0 : Math.min(100, (epic.done / epic.all) * 100);
								return (
									<button
										aria-pressed={active}
										className={styles.menuRow}
										data-active={active ? "true" : undefined}
										data-jb-epic-option={option.key === NO_EPIC_KEY ? "none" : option.key}
										key={option.key === NO_EPIC_KEY ? "__none__" : option.key}
										onClick={() => onToggle(option.key)}
										type="button"
									>
										<span aria-hidden="true" className={styles.checkSlot}>
											{active ? <CheckIcon /> : null}
										</span>
										<span
											aria-hidden="true"
											className={styles.epicSwatch}
											style={hueStyle(epicHueOf(epic ?? undefined))}
										/>
										<span className={styles.epicText}>
											<span className={styles.rowName}>{label}</span>
											{epic === null ? null : <span className={styles.epicKey}>{epic.key}</span>}
										</span>
										{epic === null ? (
											<span className={styles.epicCount}>{option.count}</span>
										) : (
											<span className={styles.epicProgress} title={t("epicDoneTitle", epic.done, epic.all)}>
												<span aria-hidden="true" className={styles.epicTrack}>
													<span className={styles.epicFill} style={{ inlineSize: `${pct}%` }} />
												</span>
												<span className={styles.epicCount}>{t("epicProgress", epic.done, epic.all)}</span>
											</span>
										)}
									</button>
								);
							})}
						</div>
					</Popover.Popup>
				</Popover.Positioner>
			</Popover.Portal>
		</Popover.Root>
	);
}

function TypeMenu({
	types,
	selected,
	onToggle,
}: {
	readonly types: readonly TicketType[];
	readonly selected: readonly string[];
	readonly onToggle: (id: string) => void;
}) {
	const { t } = useMessages(messages);
	const popup = usePopup();

	return (
		<Popover.Root popup={popup}>
			<Popover.Trigger
				render={
					<Button
						className={styles.menuTrigger}
						data-active={selected.length > 0 ? "true" : undefined}
						data-jb-filter="type"
						density="compact"
						hierarchy="tertiary"
						iconEnd={<ExpandMoreIcon />}
					/>
				}
			>
				{t("typesFilter")}
			</Popover.Trigger>
			<Popover.Portal>
				<Popover.Positioner align="start" side="bottom" sideOffset={6}>
					<Popover.Popup className={styles.popup} data-jb-interactive="">
						<div className={styles.menuList}>
							{types.map((type) => {
								const active = selected.includes(type.id);
								return (
									<button
										aria-pressed={active}
										className={styles.menuRow}
										data-active={active ? "true" : undefined}
										data-jb-type-option={type.id}
										key={type.id}
										onClick={() => onToggle(type.id)}
										type="button"
									>
										<span aria-hidden="true" className={styles.checkSlot}>
											{active ? <CheckIcon /> : null}
										</span>
										<TypeMarked type={type} />
										<span className={styles.rowName}>{type.name}</span>
									</button>
								);
							})}
						</div>
					</Popover.Popup>
				</Popover.Positioner>
			</Popover.Portal>
		</Popover.Root>
	);
}
