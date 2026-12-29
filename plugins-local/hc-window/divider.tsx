// The divider beside a part of the window that the person can make wider: a line that takes the pointer, and more room
// beside it than one can see.

import type { DOMAttributes } from "react";
import styles from "./divider.module.css";
import type { PanelWidth } from "./panel-width.ts";

/** The divider of `of`: before the page or the right rail, or after the left rail. */
export function Divider({
	of,
	label,
	width: { share, onPointerDown, onKeyDown, onDoubleClick },
	hidden,
	inPanel,
}: {
	readonly of: "rail" | "beside" | "right-rail";
	readonly label: string;
	readonly width: PanelWidth;
	readonly hidden: boolean;
	/** The events that tell the keyboard that the person uses the page. */
	readonly inPanel?: Pick<DOMAttributes<HTMLElement>, "onPointerDownCapture" | "onFocusCapture">;
}) {
	return (
		// biome-ignore lint/a11y/useSemanticElements: a focusable separator is the ARIA pattern for a splitter; <hr> takes no focus.
		<div
			{...inPanel}
			aria-label={label}
			aria-orientation="vertical"
			aria-valuemax={share.most}
			aria-valuemin={share.least}
			aria-valuenow={share.now}
			className={styles.divider}
			data-hc-divider={of}
			// The line of the left rail has the colours of that rail (`desk.module.css`).
			data-tenant-pi-dark={of === "rail" ? "" : undefined}
			hidden={hidden}
			onDoubleClick={onDoubleClick}
			onKeyDown={onKeyDown}
			onPointerDown={onPointerDown}
			role="separator"
			tabIndex={0}
		/>
	);
}
