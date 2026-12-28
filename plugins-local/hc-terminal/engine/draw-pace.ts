// Draw pacing for one visible terminal: keeps the first output after a pause or Enter and active interaction (typing,
// scrolling, clicks, blocked agent prompts) at full speed, while throttling DOM redraws during sustained idle floods
// so the main thread stays responsive. Parsing into VtTerminal and flow-control acks continue without waiting for
// paced redraws (though hc can still send a fresh paint if parsing falls behind its credit window); selection holds
// rows frozen separately (`selection-hold.ts`).

/** Output silence (ms) that ends a flood so the next output chunk draws immediately (above Wi-Fi DTIM stalls). */
export const FLOOD_PAUSE_MS = 500;

/** Continuous output duration (ms) drawn at full speed before flood throttling begins (covers first chat responses). */
export const FLOOD_GRACE_MS = 250;

/** Time (ms) after user interaction (key, scroll, pointer) during which draws stay at full speed. */
export const ACTIVE_INPUT_MS = 400;

/** Interval (ms) between DOM draws during a sustained idle flood (~6.7 Hz, chosen from streaming CPU measures). */
export const FLOOD_DRAW_MS = 150;

/**
 * Quiet time (ms) from receipt of the last bytes on the page before a deferred draw flushes. Above server coalescing
 * (10 ms) and 60 Hz streaming intervals so steady floods stay paced, then flushes once parsing completes.
 */
export const FLOOD_SETTLE_MS = 30;

/** Pure draw-pacing state machine for one terminal session. */
export class DrawPace {
	#burstStartAt = 0;
	#lastOutputAt = 0;
	#lastInteractAt = Number.NEGATIVE_INFINITY;
	#lastDrawAt = Number.NEGATIVE_INFINITY;

	/** Resets all pacing state (on hide, stop, or new screen). */
	reset(): void {
		this.#burstStartAt = 0;
		this.#lastOutputAt = 0;
		this.#lastInteractAt = Number.NEGATIVE_INFINITY;
		this.#lastDrawAt = Number.NEGATIVE_INFINITY;
	}

	/** Records incoming output bytes; output after a pause starts a fresh full-speed grace window. */
	onOutput(now: number, bytes: number): void {
		if (bytes <= 0) return;
		if (this.#lastOutputAt === 0 || now - this.#lastOutputAt >= FLOOD_PAUSE_MS) this.#burstStartAt = now;
		this.#lastOutputAt = now;
	}

	/** Records an Enter press so the first response lines draw immediately at full speed. */
	onEnter(now: number): void {
		this.#burstStartAt = 0;
		this.#lastOutputAt = 0;
		this.#lastInteractAt = now;
	}

	/** Records user interaction (key press, wheel/touch scroll, pointer press) to restore full speed. */
	onInteraction(now: number): void {
		this.#lastInteractAt = now;
	}

	/** Records that a DOM draw ran at `now`. */
	onDraw(now: number): void {
		this.#lastDrawAt = now;
	}

	/**
	 * Whether the screen should draw immediately at `now`, or defer to the flood cadence.
	 * Always returns true for urgent states (blocked prompts), active input, or the initial grace window.
	 */
	shouldDrawNow(now: number, urgent: boolean): boolean {
		if (urgent) return true;
		if (now - this.#lastInteractAt < ACTIVE_INPUT_MS) return true;
		if (this.#burstStartAt === 0 || now - this.#burstStartAt < FLOOD_GRACE_MS) return true;
		return now - this.#lastDrawAt >= FLOOD_DRAW_MS;
	}

	/** Milliseconds until the next periodic flood draw should run. */
	cadenceDelay(now: number): number {
		return Math.max(0, this.#lastDrawAt + FLOOD_DRAW_MS - now);
	}
}
