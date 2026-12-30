// A drop-down with one choice.

import { Dropdown } from "@earendil-works/elanor-react";
import styles from "./jira.module.css";
import look from "./look.module.css";

/** The drop-down. `label` names it for a screen reader. */
export function Choice({
	label,
	items,
	value,
	onPick,
	data,
	isOff = false,
}: {
	readonly label: string;
	readonly items: readonly {
		readonly value: string;
		readonly label: string;
		/** A few words below the label, in the open list only. */
		readonly note?: string;
		/** It shows, but nobody can choose it. */
		readonly isOff?: boolean;
	}[];
	readonly value: string;
	readonly onPick: (value: string) => void;
	readonly data: string;
	readonly isOff?: boolean;
}) {
	return (
		<Dropdown.Root<string>
			disabled={isOff}
			items={items}
			onValueChange={(next) => {
				if (next !== null) onPick(next);
			}}
			value={value}
		>
			<Dropdown.Trigger aria-label={label} data-jira-choice={data}>
				<Dropdown.Value />
				<Dropdown.Icon />
			</Dropdown.Trigger>
			<Dropdown.Portal>
				<Dropdown.Positioner>
					<Dropdown.Popup className={look.above}>
						<Dropdown.List>
							{items.map((item) => (
								<Dropdown.Item disabled={item.isOff === true} key={item.value} value={item.value}>
									{item.note === undefined ? (
										<Dropdown.ItemText>{item.label}</Dropdown.ItemText>
									) : (
										<span className={styles.noted}>
											<Dropdown.ItemText>{item.label}</Dropdown.ItemText>
											<span className={styles.quiet}>{item.note}</span>
										</span>
									)}
									<Dropdown.ItemIndicator />
								</Dropdown.Item>
							))}
						</Dropdown.List>
					</Dropdown.Popup>
				</Dropdown.Positioner>
			</Dropdown.Portal>
		</Dropdown.Root>
	);
}
