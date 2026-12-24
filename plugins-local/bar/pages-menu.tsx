// The button "Pages" and what it opens: a sheet on a phone, a popover on a desktop, as the title bar's own ⋯ does
// (`plugins/chrome/title-bar-more.tsx`). The panel has the mark of ⋯'s panel, by which an entry shows its name there.

import { Button, IconButton, Popover } from "@earendil-works/elanor-react";
import { AppsIcon, SheetFrame, useMessages, usePopup, useSheet } from "@earendil-works/pi-roam/v1/web";
import type { TitleBarEntry } from "@earendil-works/pi-roam/v1/web/chrome";
import { Fragment, type MouseEvent } from "react";
import { type EntryGroup, Group } from "./group.tsx";
import { messages } from "./messages.ts";
import styles from "./pages-menu.module.css";

/** What is behind the button: the groups first, each with its heading, then the other entries. */
type Entries = { readonly groups: readonly EntryGroup[]; readonly entries: readonly TitleBarEntry[] };

/** The button in the bar's `form`; no button without an entry. */
export function PagesMenu({ form, ...behind }: Entries & { readonly form: "desktop" | "phone" }) {
	if (behind.groups.length === 0 && behind.entries.length === 0) return null;
	return form === "phone" ? <PagesSheet {...behind} /> : <PagesPopover {...behind} />;
}

/** The desktop's: a popover under the button. */
function PagesPopover(behind: Entries) {
	const { t } = useMessages(messages);
	const popup = usePopup();
	return (
		<Popover.Root {...popup}>
			<Popover.Trigger
				render={<Button data-tenant-pages="" hierarchy="tertiary" iconStart={<AppsIcon />} type="button" />}
			>
				{t("pages")}
			</Popover.Trigger>
			<Popover.Portal>
				<Popover.Positioner align="end" sideOffset={4}>
					<Popover.Popup aria-label={t("pages")}>
						<Panel {...behind} onClose={() => popup.onOpenChange(false)} />
					</Popover.Popup>
				</Popover.Positioner>
			</Popover.Portal>
		</Popover.Root>
	);
}

/** The phone's: a sheet, a history entry that Back closes. */
function PagesSheet(behind: Entries) {
	const { t } = useMessages(messages);
	const sheet = useSheet();
	return (
		<>
			<IconButton
				aria-label={t("pages")}
				className={styles.touch}
				data-tenant-pages=""
				hierarchy="tertiary"
				onClick={() => sheet.open("pages")}
			>
				<AppsIcon />
			</IconButton>
			{sheet.isOpen("pages") ? (
				<SheetFrame onClose={sheet.close} title={t("pages")}>
					<div className={styles.sheet}>
						<Panel {...behind} onClose={sheet.close} />
					</div>
				</SheetFrame>
			) : null}
		</>
	);
}

/** The entries, one below the other. A press on one closes the panel, but not a press that opens a popup beside it. */
function Panel({ groups, entries, onClose }: Entries & { readonly onClose: () => void }) {
	return (
		<div
			className={styles.panel}
			data-title-bar-panel=""
			// Before the entry's own handler, so a sheet that it opens comes after this one is gone.
			onClickCapture={(event) => closes(event) && onClose()}
		>
			{groups.map((group) => (
				<Group {...group} key={group.name} />
			))}
			{entries.map(({ id, node }) => (
				<Fragment key={id}>{node}</Fragment>
			))}
		</div>
	);
}

function closes(event: MouseEvent<HTMLElement>): boolean {
	// The press's target: the browser's, an `EventTarget`; an element inside the panel.
	const control = event.target instanceof Element ? event.target.closest("button, a") : null;
	if (control === null) return false;
	// A menu or a list needs its button to stay. A dialog does not, and one above the open panel would end with it.
	const popup = control.getAttribute("aria-haspopup");
	return popup === null || popup === "false" || popup === "dialog";
}
