// The service worker that shows the notices. The page's own (`/sw.js`) belongs to the base and has no part for a push,
// so the plugin has a worker of its own below its route. It controls no page and keeps nothing.

import { contribute, type FacetHost, type PiRoamPrincipal } from "@earendil-works/pi-roam/v1";
import { Http } from "@earendil-works/pi-roam/v1/server";
import { ownerTasksPlugin, WORKER_PATH } from "./plugin.ts";

/** The pages that a notice opens, by its kind. A notice with an agent's address opens the first of `AGENT_APPS` there. */
const PAGES = {
	tasks: "/?app=tenant.owner-tasks.tasks",
	blocked: "/?app=tenant.hc-agents.agents",
};

/** The pages that show one agent, each with the agent's address in its path (`/-/laptop/t7`). */
const AGENT_APPS = ["tenant.hc-terminal.terminal", "tenant.hc-chat.chat", "tenant.hc-window.window"];

/** A worker lives without the page, so it has its texts here. */
const SCRIPT = `
const PAGES = ${JSON.stringify(PAGES)};
const AGENT_APPS = ${JSON.stringify(AGENT_APPS)};
// Short: a browser lets a press open or focus a window only for a moment (Firefox: 1 second).
const ANSWER_MS = 300;
const words = ({ kind, count }) =>
	kind === "done"
		? "An agent is done"
		: kind === "tasks"
		? count === 1 ? "A new task waits for you" : count + " new tasks wait for you"
		: count === 1 ? "An agent is blocked" : count + " agents are blocked";
const pageOf = ({ kind, address }) =>
	address === undefined
		? PAGES[kind]
		: "/-/" + address.split("/").map(encodeURIComponent).join("/") + "?app=" + AGENT_APPS[0];
// The address of a window as its page tells it (device.ts, answerWorker): "url" is only the one that it was loaded with.
const addressOf = (one) =>
	new Promise((resolve) => {
		const { port1, port2 } = new MessageChannel();
		port1.onmessage = ({ data }) => resolve(data);
		setTimeout(resolve, ANSWER_MS);
		one.postMessage(${JSON.stringify(WORKER_PATH)}, [port2]);
	});
// The windows that show the page of a notice; for an agent, any page of that agent. The window of tenant.hc-window can have
// a page or an artifact beside the agent, which its address names from "~beside", "~half" or
// "~artifact" on. Under a page from "~full" on, the agent does not show.
const showing = async (page) => {
	const wanted = new URL(page, self.location.origin);
	const app = wanted.searchParams.get("app");
	const apps = app === AGENT_APPS[0] ? AGENT_APPS : [app];
	const windows = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
	const addresses = await Promise.all(windows.map(addressOf));
	return windows.filter((_, at) => {
		if (addresses[at] === undefined) return false;
		const { pathname, searchParams } = new URL(addresses[at]);
		return pathname.split(/\\/~(?:beside|half|artifact)\\//)[0] === wanted.pathname && apps.includes(searchParams.get("app"));
	});
};
const show = async (notice) => {
	const page = pageOf(notice);
	// The owner looks at this agent now. Where each push must show a notice (push.ts, mustShow), it comes all the same.
	if (notice.kind === "done" && !notice.mustShow && (await showing(page)).some(({ focused }) => focused)) return;
	await self.registration.showNotification(notice.space || "Pi Roam", {
		body: words(notice),
		icon: "/icons/icon-192.png",
		tag: notice.kind + ":" + (notice.address ?? notice.space),
		renotify: true,
		data: { page },
	});
};
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("push", (event) => event.waitUntil(show(event.data.json())));
self.addEventListener("notificationclick", (event) => {
	event.notification.close();
	const { page } = event.notification.data;
	event.waitUntil(showing(page).then(([open]) => (open ? open.focus() : self.clients.openWindow(page))));
});
`;

/** Serves the worker to anyone: a browser fetches it without the page's sign-in, and it holds nothing private. */
export function serveWorker(host: FacetHost<PiRoamPrincipal>): void {
	contribute(host, ownerTasksPlugin.id("worker"), (self) => {
		self.contribute(Http, {
			routes: {
				[`GET ${WORKER_PATH}`]: {
					public: true,
					handler: async () => ({
						kind: "html",
						body: SCRIPT,
						headers: { "Content-Type": "text/javascript; charset=utf-8", "Cache-Control": "no-cache" },
					}),
				},
			},
		});
	});
}
