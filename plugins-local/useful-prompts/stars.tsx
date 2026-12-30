// My stars: the four of a row, and the popover that a press on one of them opens. Nothing changes before "Save".

import { Button } from "@earendil-works/elanor-react";
import type { Context } from "@earendil-works/pi-roam/v1";
import { ErrorLine, Popover, type Popup, useAction, useMessages } from "@earendil-works/pi-roam/v1/web";
import { type KeyboardEvent, type RefObject, useRef, useState } from "react";
import type { HeldRatings } from "./hold.ts";
import type { Entry } from "./library.ts";
import { messages } from "./messages.ts";
import { STARS, type Stars } from "./own.ts";
import styles from "./stars.module.css";

/** The question for the stars of an entry, as the press on a star opens it. */
export type StarsAsked = {
	readonly entry: Entry;
	/** The star that was pressed. */
	readonly pressed: Stars;
	/** Another number for each press: each one asks afresh. */
	readonly opening: number;
};

/**
 * The four stars of a row. Only one of them takes the Tab key: the popover changes the number too, and four stops in each
 * row would be many. `stars`: `undefined` without a rating. `onPress`: `undefined` while nobody knows the stars.
 */
export function RowStars({
	entry,
	stars,
	onPress,
}: {
	readonly entry: Entry;
	readonly stars: Stars | undefined;
	readonly onPress: ((entry: Entry, pressed: Stars) => void) | undefined;
}) {
	const { t } = useMessages(messages);
	const inTabOrder = stars ?? 1;
	return (
		<fieldset
			aria-label={t("starsOf", { name: entry.title, stars })}
			className={styles.stars}
			data-prompts-stars={stars ?? "none"}
			disabled={onPress === undefined}
		>
			{STARS.map((one) => (
				<button
					aria-haspopup="dialog"
					aria-label={t("star", one)}
					data-prompts-star={one}
					key={one}
					onClick={() => onPress?.(entry, one)}
					tabIndex={one === inTabOrder ? 0 : -1}
					title={t("star", one)}
					type="button"
				>
					<StarIcon isFilled={stars !== undefined && one <= stars} />
				</button>
			))}
		</fieldset>
	);
}

/** The popover, at the stars of the row that `anchor` finds. `focusAfter`: what gets the focus when it closes; `false`: nothing. */
export function StarsPopover({
	popup,
	asked,
	held,
	hasStars,
	isSaving,
	onSaving,
	anchor,
	focusAfter,
}: {
	readonly popup: Popup;
	readonly asked: StarsAsked;
	readonly held: HeldRatings;
	/** Whether the entry has a rating, which can be removed. */
	readonly hasStars: boolean;
	/** Whether a save is out. No star takes a press then: the end of the save closes the popover. */
	readonly isSaving: boolean;
	readonly onSaving: (isSaving: boolean) => void;
	readonly anchor: () => Element | null;
	readonly focusAfter: () => HTMLElement | false;
}) {
	const save = useRef<HTMLButtonElement>(null);
	const frame = useRef<HTMLDivElement>(null);
	const { onOpenChange } = popup;
	// While a save is out only its end closes the popover: a "Cancel" then would say that nothing changes.
	const guarded: Popup = {
		...popup,
		onOpenChange: (next) => {
			if (next || !isSaving) onOpenChange(next);
		},
	};
	/** Not when a press outside put the focus somewhere else already. */
	const finalFocus = () => {
		const { activeElement, body } = document;
		const isElsewhere =
			activeElement !== null && activeElement !== body && frame.current?.contains(activeElement) !== true;
		return isElsewhere ? false : focusAfter();
	};
	return (
		<Popover.Root popup={guarded}>
			<Popover.Portal>
				<Popover.Positioner align="end" anchor={anchor} side="bottom" sideOffset={4}>
					<Popover.Popup
						className={styles.popup}
						data-prompts-stars-popup=""
						finalFocus={finalFocus}
						initialFocus={save}
						key={asked.opening}
						ref={frame}
					>
						<Question
							asked={asked}
							close={() => onOpenChange(false)}
							hasStars={hasStars}
							held={held}
							isSaving={isSaving}
							onSaving={onSaving}
							save={save}
						/>
					</Popover.Popup>
				</Popover.Positioner>
			</Popover.Portal>
		</Popover.Root>
	);
}

function Question({
	asked: { entry, pressed },
	held,
	hasStars,
	save,
	isSaving,
	onSaving,
	close,
}: {
	readonly asked: StarsAsked;
	readonly held: HeldRatings;
	readonly hasStars: boolean;
	readonly save: RefObject<HTMLButtonElement | null>;
	readonly isSaving: boolean;
	readonly onSaving: (isSaving: boolean) => void;
	readonly close: () => void;
}) {
	const { t } = useMessages(messages);
	const [stars, setStars] = useState<Stars>(pressed);
	const action = useAction();
	const { name, title } = entry;
	const change = async (call: (ctx: Context) => Promise<null>) => {
		onSaving(true);
		const { kind } = await action.run(call);
		onSaving(false);
		if (kind === "done") close();
	};
	const onKey = (event: KeyboardEvent) => {
		// The Enter that opened the popover, still held, is no press on "Save".
		if (event.repeat) event.preventDefault();
		if (isSaving || event.ctrlKey || event.metaKey || event.altKey) return;
		const typed = STARS.find((one) => String(one) === event.key);
		if (typed !== undefined) setStars(typed);
	};
	return (
		// biome-ignore lint/a11y/noStaticElementInteractions: the number keys work wherever the focus is in the popover.
		<div className={styles.question} onKeyDown={onKey}>
			<Popover.Title className={styles.title}>{title}</Popover.Title>
			<div className={styles.choice}>
				<fieldset aria-label={t("filterStars")} className={styles.stars} disabled={isSaving}>
					{STARS.map((one) => (
						<button
							aria-label={t("star", one)}
							aria-pressed={one === stars}
							data-prompts-choose={one}
							key={one}
							onClick={() => setStars(one)}
							title={t("star", one)}
							type="button"
						>
							<StarIcon isFilled={one <= stars} />
						</button>
					))}
				</fieldset>
				<output className={styles.word}>{t("starsWord", stars)}</output>
			</div>
			<ErrorLine text={action.error} />
			<div className={styles.acts}>
				<Button
					data-prompts-stars-save=""
					density="compact"
					onClick={() => void change((ctx) => held.plain.rate({ name, stars }, ctx))}
					pending={isSaving}
					ref={save}
				>
					{t("save")}
				</Button>
				<Button
					data-prompts-stars-cancel=""
					density="compact"
					disabled={isSaving}
					hierarchy="secondary"
					onClick={close}
				>
					{t("cancel")}
				</Button>
				{hasStars ? (
					<Button
						data-prompts-stars-remove=""
						density="compact"
						disabled={isSaving}
						hierarchy="tertiary"
						onClick={() => void change((ctx) => held.plain.unrate({ name }, ctx))}
					>
						{t("removeStars")}
					</Button>
				) : null}
			</div>
		</div>
	);
}

/** A star, empty or filled: Pi Roam gives plugins no icon of one. */
function StarIcon({ isFilled }: { readonly isFilled: boolean }) {
	return (
		<svg
			aria-hidden="true"
			data-filled={isFilled ? "" : undefined}
			fill={isFilled ? "currentColor" : "none"}
			stroke="currentColor"
			viewBox="0 0 24 24"
		>
			<path
				d="M12 3.6l2.6 5.3 5.8.8-4.2 4.1 1 5.8-5.2-2.7-5.2 2.7 1-5.8L3.6 9.7l5.8-.8z"
				strokeLinejoin="round"
				strokeWidth="1.8"
			/>
		</svg>
	);
}
