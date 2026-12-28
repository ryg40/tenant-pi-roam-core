// Primary mouse press in place of release for switching tabs and rows: acts on unmodified primary mouse `pointerdown`,
// prevents focus theft on `pointerdown` and `mousedown`, suppresses the trailing `click`, and leaves touch and keyboard
// on `click`.

import { type MouseEvent, type PointerEvent, useEffect, useLayoutEffect, useMemo, useRef } from "react";

/** Attribute held on a switch button while its primary mouse press is under way, so a stray focus does not steal keys. */
export const PRESSING_ATTR = "data-hc-pressing";

/** Whether a mouse event is an unmodified primary-button press. */
export function isPrimaryMouse(event: {
	readonly button: number;
	readonly ctrlKey: boolean;
	readonly metaKey: boolean;
	readonly shiftKey: boolean;
	readonly altKey: boolean;
}): boolean {
	return event.button === 0 && !event.ctrlKey && !event.metaKey && !event.shiftKey && !event.altKey;
}

/** Handlers for a button that switches on primary mouse press and falls back to `click` for touch and keyboard. */
export type PressHandlers = {
	readonly onPointerDown: (event: PointerEvent<HTMLElement>) => void;
	readonly onMouseDown: (event: MouseEvent<HTMLElement>) => void;
	readonly onClick: (event: PressClick) => void;
};

/** A click; one on a part of Base UI can also keep that part from its own use of it. */
type PressClick = MouseEvent<HTMLElement> & { readonly preventBaseUIHandler?: () => void };

/**
 * Stable handlers that call `onPress` on primary mouse `pointerdown` and `onClick` (defaults to `onPress`) on touch or
 * keyboard `click`. The trailing `click` after a handled primary mouse press does nothing, also in Base UI: a tab that
 * lost its place by Back while the button was down would take it again.
 */
export function usePress(onPress: () => void, onClick: () => void = onPress): PressHandlers {
	const actions = useRef({ onPress, onClick });
	useLayoutEffect(() => {
		actions.current = { onPress, onClick };
	});
	const state = useRef<{
		pressed: boolean;
		cleanup: (() => void) | undefined;
		timer: ReturnType<typeof setTimeout> | undefined;
	}>({ pressed: false, cleanup: undefined, timer: undefined });
	useEffect(
		() => () => {
			state.current.cleanup?.();
			clearTimeout(state.current.timer);
		},
		[],
	);
	return useMemo(
		(): PressHandlers => ({
			onPointerDown: (event) => {
				if (event.pointerType !== "mouse" || !isPrimaryMouse(event)) return;
				event.preventDefault();
				state.current.cleanup?.();
				clearTimeout(state.current.timer);
				state.current.pressed = true;
				const target = event.currentTarget;
				target.setAttribute(PRESSING_ATTR, "");
				const clearAttr = () => {
					target.removeAttribute(PRESSING_ATTR);
				};
				const end = () => {
					window.removeEventListener("pointerup", end, true);
					window.removeEventListener("pointercancel", end, true);
					window.removeEventListener("blur", end);
					state.current.cleanup = clearAttr;
					// Keep `pressed` and `PRESSING_ATTR` through the synchronous `click` after `pointerup`, then clear if
					// no `click` fired (pointer dragged off the button).
					state.current.timer = setTimeout(() => {
						state.current.pressed = false;
						clearAttr();
						state.current.cleanup = undefined;
					}, 0);
				};
				state.current.cleanup = () => {
					window.removeEventListener("pointerup", end, true);
					window.removeEventListener("pointercancel", end, true);
					window.removeEventListener("blur", end);
					clearAttr();
					state.current.cleanup = undefined;
				};
				window.addEventListener("pointerup", end, true);
				window.addEventListener("pointercancel", end, true);
				window.addEventListener("blur", end);
				actions.current.onPress();
			},
			onMouseDown: (event) => {
				if (isPrimaryMouse(event)) event.preventDefault();
			},
			onClick: (event) => {
				if (state.current.pressed) {
					event.preventBaseUIHandler?.();
					state.current.pressed = false;
					clearTimeout(state.current.timer);
					state.current.cleanup?.();
					return;
				}
				actions.current.onClick();
			},
		}),
		[],
	);
}
