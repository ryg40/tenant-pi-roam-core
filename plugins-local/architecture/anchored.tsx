// A popup at an element that opened it, such as the editor of a cell: it opens as it mounts, and tells its owner once
// it closed, also by Back.

import { Popover, usePopup } from "@earendil-works/pi-roam/v1/web";
import { type ReactNode, type RefObject, useEffect, useEffectEvent, useLayoutEffect, useRef } from "react";
import styles from "./anchored.module.css";

/** The popup. Its first field gets the focus. */
export function Anchored({
	anchor,
	label,
	onClose,
	children,
}: {
	readonly anchor: RefObject<HTMLElement | null>;
	readonly label: string;
	readonly onClose: () => void;
	readonly children: ReactNode;
}) {
	const popup = usePopup();
	const { open, onOpenChange } = popup;
	const wasOpen = useRef(false);
	const closed = useEffectEvent(onClose);
	useLayoutEffect(() => onOpenChange(true), [onOpenChange]);
	useEffect(() => {
		if (open) wasOpen.current = true;
		else if (wasOpen.current) closed();
	}, [open]);
	return (
		<Popover.Root popup={popup}>
			<Popover.Portal>
				<Popover.Positioner
					align="start"
					anchor={anchor}
					className={styles.positioner}
					side="bottom"
					sideOffset={2}
				>
					<Popover.Popup aria-label={label} className={styles.popup} finalFocus={false}>
						{children}
					</Popover.Popup>
				</Popover.Positioner>
			</Popover.Portal>
		</Popover.Root>
	);
}
