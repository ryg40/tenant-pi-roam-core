// The server's end of a page's socket, for the page tests, and the clock of that page. The stand-in beats as the real
// server does. A slow computer would still make a beat old before the page can hear the next one, and the page then
// takes no key. So the clock of the page stands, and only a test moves it.

import assert from "node:assert/strict";
import { mock } from "node:test";
import { BEAT_MS, INPUT_HEAD, LOST_MS, type PageMessage, type ServerMessage } from "../socket-protocol.ts";

/** The sockets that served each terminal, by its address, the newest one last. */
export const sockets = new Map<string, StandInSocket[]>();

/** The input that each terminal got, by its address. */
export const typed = new Map<string, string>();

const open = new Set<StandInSocket>();

/** A socket of the page, in place of the browser's `WebSocket`. */
export class StandInSocket {
	static readonly OPEN = 1;
	readonly isSpare: boolean;
	/** The terminal that it serves; `""`: a waiting one, before its `hello`. */
	address: string;
	readyState = 1;
	binaryType = "";
	onmessage: ((event: { readonly data: string | ArrayBuffer }) => void) | undefined;
	onclose: ((event: { readonly code: number; readonly wasClean: boolean }) => void) | undefined;
	/** The beats after the first one. A test whose server falls silent clears them. */
	readonly beats: ReturnType<typeof setInterval>;

	constructor(url: string) {
		const path = new URL(url).pathname;
		this.isSpare = path === "/socket/~spare";
		this.address = this.isSpare ? "" : path.slice("/socket/".length);
		open.add(this);
		const beat = () => this.tell({ type: "beat", at: performance.now(), isWhole: true });
		setTimeout(() => {
			if (this.readyState !== 1) return;
			beat();
			if (!this.isSpare) this.serves();
		});
		this.beats = setInterval(beat, BEAT_MS);
	}

	/** It serves its terminal from now on: behind the first beat, a waiting one from its `hello`. */
	protected serves(): void {
		sockets.set(this.address, [...(sockets.get(this.address) ?? []), this]);
	}

	/** The page sent `text` as input. */
	protected typed(text: string): void {
		typed.set(this.address, (typed.get(this.address) ?? "") + text);
	}

	/** The page sent `message`. */
	protected heard(_message: PageMessage): void {}

	/** What the server answers to `leave`: whether all input arrived. */
	protected get isWhole(): boolean {
		return true;
	}

	tell(message: ServerMessage): void {
		this.onmessage?.({ data: JSON.stringify(message) });
	}

	output(text: string): void {
		const bytes = new TextEncoder().encode(text);
		this.onmessage?.({ data: bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) });
	}

	send(data: string | Uint8Array): void {
		if (typeof data !== "string") {
			this.typed(new TextDecoder().decode(data.subarray(INPUT_HEAD)));
			return;
		}
		const message = JSON.parse(data) as PageMessage;
		if (message.type === "hello") {
			if (this.isSpare) {
				assert.ok(message.address !== undefined, "waiting socket hello carries address");
				assert.equal(this.address, "", "waiting socket binds once only");
				this.address = message.address;
				this.serves();
			} else assert.equal(message.address, undefined, "fixed socket hello omits address");
		} else if (message.type === "leave") {
			const { isWhole } = this;
			setTimeout(() => this.tell({ type: "left", isWhole }));
		}
		this.heard(message);
	}

	close(code = 1000): void {
		clearInterval(this.beats);
		open.delete(this);
		if (this.readyState === 3) return;
		this.readyState = 3;
		setTimeout(() => this.onclose?.({ code, wasClean: code === 1000 }));
	}
}

/** Closes the sockets that a test left open, and forgets what came. */
export function closeSockets(): void {
	for (const socket of open) socket.close();
	sockets.clear();
	typed.clear();
}

/**
 * Stops both clocks of the page until `mock.restoreAll`. A test adds the milliseconds that go by. The page's timer for a
 * silent server stands too: behind a block of the computer it can run before a beat that is due as well. No test mocks one
 * of the three again: `mock.restoreAll` would leave the one of here in place for the next test.
 */
export function stopClock(): { mono: number; wall: number } {
	const passed = { mono: 0, wall: 0 };
	const [mono, wall] = [Math.ceil(performance.now()), Date.now()];
	mock.method(performance, "now", () => mono + passed.mono);
	mock.method(Date, "now", () => wall + passed.wall);
	const realTimeout = globalThis.setTimeout;
	mock.method(globalThis, "setTimeout", ((run: (...args: unknown[]) => void, ms?: number, ...args: unknown[]) =>
		realTimeout(run, ms === LOST_MS ? 600_000 : ms, ...args)) as typeof setTimeout);
	return passed;
}
