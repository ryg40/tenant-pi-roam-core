// The browser's side of the notices: whether this device can have them, and its subscription at the push service.

import { WORKER_PATH } from "./plugin.ts";

/** Why this device can have no notices, by the name of its text; `undefined`: it can. */
export function obstacle(): "noticeInsecure" | "noticeMissing" | "noticeDenied" | undefined {
	if (!window.isSecureContext) return "noticeInsecure";
	if (!("serviceWorker" in navigator && "PushManager" in window && "Notification" in window)) return "noticeMissing";
	return Notification.permission === "denied" ? "noticeDenied" : undefined;
}

/** What the server needs to reach this device. */
export type Reached = { readonly endpoint: string; readonly keys: { readonly p256dh: string; readonly auth: string } };

/** The subscription of this device, if it has one. */
export async function subscription(): Promise<PushSubscription | undefined> {
	const worker = await navigator.serviceWorker.getRegistration(WORKER_PATH);
	return (await worker?.pushManager.getSubscription()) ?? undefined;
}

/** Subscribes this device with the server's key; asks the person first. Rejects when the browser gives nothing. */
export async function subscribed(publicKey: string): Promise<Reached> {
	// First of all: a browser asks only right after a click.
	if ((await Notification.requestPermission()) !== "granted") throw new Error("no permission");
	const registration = await navigator.serviceWorker.register(WORKER_PATH);
	// A browser keeps the worker that it has for up to a day, and an old one does not know each kind of notice.
	await registration.update();
	const worker = await active(registration);
	const before = await worker.pushManager.getSubscription();
	// One of another key cannot be reached any more, for example after the Pi's data was made new.
	if (before !== null && keyOf(before) !== publicKey) await before.unsubscribe();
	const { endpoint, keys } = (
		await worker.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: publicKey })
	).toJSON();
	if (endpoint === undefined || keys?.p256dh === undefined || keys.auth === undefined) throw new Error("no address");
	return { endpoint, keys: { p256dh: keys.p256dh, auth: keys.auth } };
}

/**
 * Tells the worker the address of this page when it asks, until the answer is called. A worker sees only the address
 * that a window was loaded with, not where the page went since then.
 */
export function answerWorker(): () => void {
	if (!("serviceWorker" in navigator)) return () => {};
	const answer = ({ data, ports }: MessageEvent) => {
		if (data === WORKER_PATH) ports[0]?.postMessage(location.href);
	};
	navigator.serviceWorker.addEventListener("message", answer);
	return () => navigator.serviceWorker.removeEventListener("message", answer);
}

/** `registration` once its newest worker is active: a browser refuses a subscription without one. */
async function active(registration: ServiceWorkerRegistration): Promise<ServiceWorkerRegistration> {
	const worker = registration.installing ?? registration.waiting;
	if (worker === null) return registration;
	await new Promise<void>((resolve, reject) => {
		worker.addEventListener("statechange", () => {
			if (worker.state === "activated") resolve();
			else if (worker.state === "redundant") reject(new Error("the worker did not start"));
		});
	});
	return registration;
}

function keyOf({ options }: PushSubscription): string {
	const bytes = new Uint8Array(options.applicationServerKey ?? new ArrayBuffer(0));
	return btoa(String.fromCharCode(...bytes))
		.replaceAll("+", "-")
		.replaceAll("/", "_")
		.replaceAll("=", "");
}
