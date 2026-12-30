// Searchable, project-grouped board switcher popover for the board head.

import { Button, Search } from "@earendil-works/elanor-react";
import { CheckIcon, ExpandMoreIcon, Popover, useMessages, usePopup } from "@earendil-works/pi-roam/v1/web";
import { type KeyboardEvent, useEffect, useId, useMemo, useRef, useState } from "react";
import styles from "./board-choice.module.css";
import look from "./look.module.css";
import { messages } from "./messages.ts";
import type { Board, BoardRef } from "./own.ts";

type BoardGroup = {
	readonly key: string;
	readonly name: string;
	readonly boards: readonly BoardRef[];
};

/** Board title that opens a searchable, project-grouped switcher when multiple boards exist. */
export function BoardChoice({
	board,
	boards,
	onSelectBoard,
}: {
	readonly board: Board;
	readonly boards: readonly BoardRef[];
	readonly onSelectBoard: (id: string) => void;
}) {
	const { t } = useMessages(messages);
	const popup = usePopup();
	const listId = useId();
	const searchRef = useRef<HTMLInputElement | null>(null);
	const listRef = useRef<HTMLDivElement | null>(null);
	const [query, setQuery] = useState("");
	const [activeIndex, setActiveIndex] = useState(0);
	const wasOpenRef = useRef(false);

	useEffect(() => {
		if (popup.open && !wasOpenRef.current) {
			setQuery("");
			const currentAt = boards.findIndex((ref) => ref.id === board.id);
			setActiveIndex(currentAt >= 0 ? currentAt : 0);
		}
		wasOpenRef.current = popup.open;
	}, [popup.open, boards, board.id]);

	const filtered = useMemo(() => {
		const needle = query.trim().toLowerCase();
		if (needle === "") return boards;
		return boards.filter((ref) => {
			const styleText = ref.style === "sprints" ? t("boardStyleSprints") : t("boardStyleKanban");
			return (
				ref.name.toLowerCase().includes(needle) ||
				ref.project.key.toLowerCase().includes(needle) ||
				ref.project.name.toLowerCase().includes(needle) ||
				styleText.toLowerCase().includes(needle)
			);
		});
	}, [boards, query, t]);

	const groups = useMemo<readonly BoardGroup[]>(() => {
		const map = new Map<string, { name: string; boards: BoardRef[] }>();
		for (const ref of filtered) {
			let group = map.get(ref.project.key);
			if (group === undefined) {
				group = { name: ref.project.name, boards: [] };
				map.set(ref.project.key, group);
			}
			group.boards.push(ref);
		}
		return [...map.entries()].map(([key, value]) => ({ key, name: value.name, boards: value.boards }));
	}, [filtered]);

	const visible = useMemo(() => groups.flatMap((group) => group.boards), [groups]);

	if (boards.length <= 1) {
		return <h1 className={styles.titleOnly}>{board.name}</h1>;
	}

	const safeIndex = visible.length === 0 ? -1 : Math.min(Math.max(activeIndex, 0), visible.length - 1);
	const activeBoard = safeIndex >= 0 ? visible[safeIndex] : undefined;
	const optionIdOf = (id: string) => `${listId}-opt-${id}`;

	const choose = (id: string) => {
		popup.onOpenChange(false);
		if (id !== board.id) onSelectBoard(id);
	};

	const moveActive = (next: number) => {
		if (visible.length === 0) return;
		const wrapped = ((next % visible.length) + visible.length) % visible.length;
		setActiveIndex(wrapped);
		const target = visible[wrapped];
		if (target !== undefined) {
			listRef.current?.querySelector<HTMLElement>(`#${CSS.escape(optionIdOf(target.id))}`)?.scrollIntoView({
				block: "nearest",
			});
		}
	};

	const onKeyDown = (event: KeyboardEvent<HTMLElement>) => {
		switch (event.key) {
			case "ArrowDown":
				event.preventDefault();
				moveActive(safeIndex + 1);
				break;
			case "ArrowUp":
				event.preventDefault();
				moveActive(safeIndex - 1);
				break;
			case "Home":
				event.preventDefault();
				moveActive(0);
				break;
			case "End":
				event.preventDefault();
				moveActive(visible.length - 1);
				break;
			case "Enter":
				if (activeBoard !== undefined) {
					event.preventDefault();
					choose(activeBoard.id);
				}
				break;
		}
	};

	let flatCursor = 0;

	return (
		<Popover.Root popup={popup}>
			<Popover.Trigger
				render={
					<Button
						aria-label={`${t("switchBoard")}: ${board.name}`}
						className={styles.trigger}
						data-jb-board-trigger=""
						density="compact"
						hierarchy="tertiary"
						iconEnd={<ExpandMoreIcon />}
					/>
				}
			>
				<span className={styles.titleText}>{board.name}</span>
			</Popover.Trigger>
			<Popover.Portal>
				<Popover.Positioner align="start" sideOffset={4}>
					<Popover.Popup
						className={`${look.above} ${styles.popup}`}
						data-jb-board-choice=""
						initialFocus={searchRef}
						onKeyDown={onKeyDown}
					>
						<div className={styles.searchWrap}>
							<Search
								aria-activedescendant={activeBoard === undefined ? undefined : optionIdOf(activeBoard.id)}
								aria-autocomplete="list"
								aria-controls={listId}
								aria-expanded={popup.open}
								aria-label={t("searchBoards")}
								data-jb-board-search=""
								density="compact"
								onChange={(event) => {
									setQuery(event.currentTarget.value);
									setActiveIndex(0);
								}}
								placeholder={t("searchBoards")}
								ref={searchRef}
								role="combobox"
								value={query}
							/>
						</div>
						<div className={styles.list} id={listId} ref={listRef} role="listbox">
							{groups.length === 0 ? (
								<div className={styles.empty}>{t("noMatchingBoards")}</div>
							) : (
								groups.map((group) => (
									<fieldset className={styles.group} key={group.key}>
										<legend className={styles.groupHead}>
											<span className={styles.groupKey}>{group.key}</span>
											<span className={styles.groupName}>{group.name}</span>
										</legend>
										{group.boards.map((ref) => {
											const index = flatCursor++;
											const isActive = index === safeIndex;
											const isCurrent = ref.id === board.id;
											const styleLabel =
												ref.style === "sprints" ? t("boardStyleSprints") : t("boardStyleKanban");
											return (
												<button
													aria-current={isCurrent ? "true" : undefined}
													aria-selected={isCurrent}
													className={styles.option}
													data-active={isActive ? "true" : undefined}
													data-current={isCurrent ? "true" : undefined}
													data-jb-board-option={ref.id}
													id={optionIdOf(ref.id)}
													key={ref.id}
													onClick={() => choose(ref.id)}
													onMouseEnter={() => setActiveIndex(index)}
													role="option"
													type="button"
												>
													<span className={styles.optionCopy}>
														<span className={styles.optionName}>{ref.name}</span>
														<span className={styles.optionStyle}>{styleLabel}</span>
													</span>
													{isCurrent ? (
														<span className={styles.currentCheck}>
															<CheckIcon />
														</span>
													) : null}
												</button>
											);
										})}
									</fieldset>
								))
							)}
						</div>
					</Popover.Popup>
				</Popover.Positioner>
			</Popover.Portal>
		</Popover.Root>
	);
}
