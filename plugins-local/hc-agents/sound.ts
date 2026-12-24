// The two sounds of this plugin, made in the page (Web Audio). A browser lets a page make sound only after the person
// clicked or typed in it, so the sound is made ready then.

import type { Call } from "./own.ts";

/** Each note: its pitch, and its start in seconds. "Needs you" goes up and is a question; "done" is one lower step. */
const NOTES: Readonly<Record<Call["why"], readonly (readonly [hertz: number, start: number])[]>> = {
	"needs-you": [
		[587, 0],
		[880, 0.14],
	],
	done: [[440, 0]],
};

const LOUD = 0.12;
const NOTE_S = 0.32;

/** How long the audio output has to start or to stop. */
const OUTPUT_MS = 3_000;

/** How much later than planned a note can end. */
const LATE_MS = 1_000;

let audio: AudioContext | undefined;
let ready = false;
let playing: Call["why"] | undefined;
/** Whether "needs you" came while "done" played. */
let needsYouNext = false;

/** Makes the sound ready, if the browser allows it now. Call it in the handler of a click or a key. */
export async function readySound(): Promise<void> {
	if (ready) return;
	audio ??= new AudioContext();
	// Without the permission this waits until a later call has it.
	await audio.resume();
	ready = true;
	// A running context costs power, also in silence.
	if (playing === undefined) await audio.suspend();
}

/** Whether this page can make a sound. */
export function canSound(): boolean {
	return ready;
}

/** Plays the sound of `why`. While another one plays, only "needs you" after "done" is still to come. */
export async function playSound(why: Call["why"]): Promise<void> {
	if (audio === undefined || !ready) return;
	if (playing !== undefined) {
		if (playing === "done" && why === "needs-you") needsYouNext = true;
		return;
	}
	playing = why;
	try {
		// Each wait has a limit: an output that went away must not keep the page silent when it is back.
		if (await within(audio.resume(), OUTPUT_MS)) {
			const from = audio.currentTime + 0.02;
			await Promise.all(NOTES[why].map(([hertz, start]) => note(audio!, hertz, from + start)));
		}
		await within(audio.suspend(), OUTPUT_MS);
	} finally {
		playing = undefined;
	}
	if (!needsYouNext) return;
	needsYouNext = false;
	await playSound("needs-you");
}

/** One soft note; answers at its end, or when that is overdue. */
async function note(context: AudioContext, hertz: number, at: number): Promise<void> {
	const tone = new OscillatorNode(context, { type: "sine", frequency: hertz });
	const volume = new GainNode(context, { gain: 0 });
	volume.gain.setValueAtTime(0, at);
	volume.gain.linearRampToValueAtTime(LOUD, at + 0.015);
	volume.gain.exponentialRampToValueAtTime(0.0001, at + NOTE_S);
	tone.connect(volume).connect(context.destination);
	const { promise, resolve } = Promise.withResolvers<void>();
	tone.onended = () => resolve();
	tone.start(at);
	tone.stop(at + NOTE_S);
	await within(promise, (at - context.currentTime + NOTE_S) * 1_000 + LATE_MS);
	// An overdue one must not sound with the next one.
	tone.stop();
}

/** Whether `done` came true in `ms`. */
function within(done: Promise<void>, ms: number): Promise<boolean> {
	return Promise.race([
		done.then(
			() => true,
			() => false,
		),
		new Promise<boolean>((resolve) => setTimeout(resolve, ms, false)),
	]);
}
