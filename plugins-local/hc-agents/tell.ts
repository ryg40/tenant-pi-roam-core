// Tells the person of an agent that needs them or is done: a sound, a system notice. Each tab and window of the browser
// hears the same call, so they agree on one of them, and none tells it when one of them shows that agent.

import { agentsInSight } from "./looks.tsx";
import type { Call } from "./own.ts";
import { hcAgentsPlugin } from "./plugin.ts";
import { canSound, playSound } from "./sound.ts";

/** What the person wants in this browser. */
export type Wants = { readonly sound: boolean; readonly notice: boolean };

/** What a system notice says, and what a click on it does. */
export type NoticeText = { readonly title: string; readonly body: string; readonly open: () => void };

/** The time that a tab with the agent in sight has to take the call. A hidden tab hears it as soon as a shown one. */
const FIRST_MS = 400;

/** How long a call stays taken: longer than a browser holds back the timers of a hidden tab. */
const TAKEN_MS = 90_000;

/** From this age on a call is old news: a tab that the browser froze hears it late. Below `TAKEN_MS`: till then it is taken. */
const OLD_MS = 60_000;

/** The channel on which a tab says what it took. */
const TAKEN = hcAgentsPlugin.id("taken");

/** One way of one call that a tab took, and when the server sent the call. */
type Taken = { readonly name: string; readonly at: number };

/** What the tabs took, by its name: a lock ends when its tab closes, and this does not. */
const taken = new Map<string, number>();

/** Keeps what the tabs take from now on, each until its call is old. Gives the way to end it. */
export function hearTaken(): () => void {
	const tabs = new BroadcastChannel(TAKEN);
	tabs.onmessage = ({ data }: MessageEvent<Taken>) => {
		for (const [name, at] of taken) if (isOld(at)) taken.delete(name);
		taken.set(data.name, data.at);
	};
	return () => tabs.close();
}

/** Tells `call`, which the server sent `at`, in the ways that `wants` has and this browser allows, once for all its tabs. */
export async function tell(call: Call, at: number, wants: Wants, text: NoticeText): Promise<void> {
	// Without a secure address there are no locks, and no notices either (`obstacle`).
	if (!window.isSecureContext) return;
	if (agentsInSight().has(call.address)) {
		await Promise.all([once("sound", call, at, () => {}), once("notice", call, at, () => {})]);
		return;
	}
	await sleep(FIRST_MS);
	// Each way has a lock of its own: a tab that the person never clicked in can show a notice and make no sound.
	await Promise.all([
		wants.sound && canSound() ? once("sound", call, at, () => void playSound(call.why)) : undefined,
		wants.notice && Notification.permission === "granted"
			? once("notice", call, at, () => showNotice(text, `${call.address}:${call.turn}:${call.why}`))
			: undefined,
	]);
}

/** Runs `act` when no other tab took this way of `call` and the call is not old. */
async function once(way: keyof Wants, { address, turn, why }: Call, at: number, act: () => void): Promise<void> {
	const name = `tenant.hc-agents:${way}:${address}:${turn}:${why}`;
	await navigator.locks.request(name, { ifAvailable: true }, async (lock) => {
		// The age counts here, after each wait: the tab can also freeze in one.
		if (lock === null || isOld(at) || !isOld(taken.get(name) ?? 0)) return;
		act();
		const tabs = new BroadcastChannel(TAKEN);
		tabs.postMessage({ name, at } satisfies Taken);
		tabs.close();
		await sleep(TAKEN_MS);
	});
}

function isOld(at: number): boolean {
	return Date.now() - at > OLD_MS;
}

/** Shows a system notice. Throws where a page cannot show one (Chrome on Android). */
export function showNotice({ title, body, open }: NoticeText, tag: string): void {
	// Silent: the sound has a switch of its own.
	const notice = new Notification(title, { body, tag, icon: "/icons/icon-192.png", silent: true });
	notice.onclick = () => {
		window.focus();
		notice.close();
		open();
	};
}

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));
