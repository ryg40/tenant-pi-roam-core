// The platforms whose keys and mouse buttons differ, by what the browser says it runs on.

/** Whether it is an Apple platform: its shortcuts have Cmd, and Ctrl with the left button is the right button. */
export function isApple(): boolean {
	return typeof navigator !== "undefined" && /Mac|iPhone|iPad/.test(navigator.platform);
}

/** Whether it is Linux, where a selection is also the primary selection, which the middle button pastes. */
export function isLinux(): boolean {
	return typeof navigator !== "undefined" && /^Linux/.test(navigator.platform);
}

/** Whether it is Windows, where Ctrl+V pastes a text, as in the Herdr app. */
export function isWindows(): boolean {
	return typeof navigator !== "undefined" && /^Win/.test(navigator.platform);
}
