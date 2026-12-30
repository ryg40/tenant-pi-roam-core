// The button "Filter" with its popover. Each choice counts at once: the list behind it changes.

import { Button } from "@earendil-works/elanor-react";
import { ExpandMoreIcon, Popover, useMessages, usePopup } from "@earendil-works/pi-roam/v1/web";
import type { ReactNode } from "react";
import { countOf, type Filter, NO_FILTER, STARS_WANTED, toggled } from "./filter.ts";
import styles from "./filter-button.module.css";
import { TOPICS, WEIGHTS } from "./groups.ts";
import { messages } from "./messages.ts";

/** The button, with the number of choices that are on. */
export function FilterButton({
	filter,
	onChange,
}: {
	readonly filter: Filter;
	readonly onChange: (filter: Filter) => void;
}) {
	const { t } = useMessages(messages);
	const popup = usePopup();
	const count = countOf(filter);
	return (
		<Popover.Root popup={popup}>
			<Popover.Trigger
				render={
					<Button
						aria-label={t("filterCount", count)}
						className={styles.trigger}
						data-prompts-filter={count}
						density="compact"
						hierarchy="secondary"
						iconEnd={<ExpandMoreIcon />}
					/>
				}
			>
				{t("filter")}
				{count === 0 ? null : <span className={styles.count}>{count}</span>}
			</Popover.Trigger>
			<Popover.Portal>
				<Popover.Positioner align="start" side="bottom" sideOffset={6}>
					<Popover.Popup aria-label={t("filter")} className={styles.popup} data-prompts-filter-popup="">
						<Choices name={t("filterStars")}>
							{STARS_WANTED.map((one) => (
								<Choice
									isOn={filter.stars === one}
									key={one}
									onPress={() => onChange({ ...filter, stars: one })}
								>
									{t("starsWanted", one)}
								</Choice>
							))}
						</Choices>
						<Choices name={t("filterWeight")}>
							{WEIGHTS.map((one) => (
								<Choice
									isOn={filter.weights.includes(one)}
									key={one}
									onPress={() => onChange({ ...filter, weights: toggled(filter.weights, one) })}
								>
									{t("weight", one)}
								</Choice>
							))}
						</Choices>
						<Choices name={t("filterTopic")}>
							{TOPICS.map((one) => (
								<Choice
									isOn={filter.topics.includes(one)}
									key={one}
									onPress={() => onChange({ ...filter, topics: toggled(filter.topics, one) })}
								>
									{t("topic", one)}
								</Choice>
							))}
						</Choices>
						<Button
							aria-label={t("clearFiltersName")}
							className={styles.clear}
							density="compact"
							disabled={count === 0}
							focusableWhenDisabled
							hierarchy="tertiary"
							onClick={() => onChange(NO_FILTER)}
						>
							{t("clearFilters")}
						</Button>
					</Popover.Popup>
				</Popover.Positioner>
			</Popover.Portal>
		</Popover.Root>
	);
}

function Choices({ name, children }: { readonly name: string; readonly children: ReactNode }) {
	return (
		<fieldset className={styles.choices}>
			<legend>{name}</legend>
			{children}
		</fieldset>
	);
}

function Choice({
	isOn,
	onPress,
	children,
}: {
	readonly isOn: boolean;
	readonly onPress: () => void;
	readonly children: ReactNode;
}) {
	return (
		<button aria-pressed={isOn} onClick={onPress} type="button">
			{children}
		</button>
	);
}
