// Entry of Walkr's bundled page inside Pi Roam's iframe: connects Walkr's `bootCompare` to the Pi Roam host bridge
// placed on `window.frameElement`, wires the per-person store, place sync, pending queue, debounced draft saver,
// host theme fallback, lazy Feedback/A2UI chunks, request limits, and hidden-page GET pauses.

import { bootCompare } from "walkr:compare.js";
import { normalizeTheme, THEME_KEY } from "walkr:theme.js";
import { createCompareFlow } from "./compare-flow.ts";
import { createDraftManager } from "./drafts.ts";
import { createPendingStore, pendingItemFromAction } from "./pending.ts";
import { createPlaceSync } from "./place.ts";
import { createPersonStore, mountTheme } from "./store.ts";
import { type FramePassRequest, WALKR_HOST_KEY, type WalkrHost } from "./types.ts";

/** Maximum encoded UTF-8 bytes of a POST JSON body: keeps the Chord frame safely below 1 MiB. */
const PASS_BODY_MAX = 512 * 1024;

/** Walkr's polling interval inside Pi Roam (15 s, matching the plugin's list poll interval). */
const REFRESH_MS = 15_000;

type FetchResponseLike = {
	readonly ok: boolean;
	readonly status: number;
	readonly json: () => Promise<unknown>;
};

const jsonResponse = (status: number, body: unknown): FetchResponseLike => ({
	ok: status >= 200 && status < 300,
	status,
	json: async () => body,
});

const errorResponse = (status: number, code: string, message: string): FetchResponseLike =>
	jsonResponse(status, { error: { code, message } });

const encoder = new TextEncoder();

function makeFetch(host: WalkrHost, isClosed: () => boolean) {
	return async (
		url: string,
		options: { readonly method?: string; readonly body?: unknown; readonly retry?: boolean } = {},
	): Promise<FetchResponseLike> => {
		const method = (options.method ?? "GET").toUpperCase() as "GET" | "POST";
		const isRetry = options.retry === true;
		let request: FramePassRequest;
		if (method === "POST") {
			let parsed: unknown;
			if (typeof options.body === "string") {
				try {
					parsed = JSON.parse(options.body);
				} catch {
					if (isRetry) throw new Error("The request body is not valid JSON.");
					return errorResponse(400, "INVALID_REQUEST", "The request body is not valid JSON.");
				}
			} else {
				parsed = options.body ?? {};
			}
			if (encoder.encode(JSON.stringify(parsed)).byteLength > PASS_BODY_MAX) {
				// Never return a NOT_SAVED answer on a retry: its first send may already be saved.
				if (isRetry) throw new Error("The request body is over 512 KiB.");
				return errorResponse(413, "INVALID_REQUEST", "The request body is over 512 KiB.");
			}
			request = { method: "POST", path: url, body: parsed };
		} else {
			await host.whenVisible();
			if (isClosed()) throw new Error("detached");
			request = { method, path: url };
		}

		const answer = await host.pass(request);
		if (isClosed()) throw new Error("detached");
		switch (answer.kind) {
			case "answer":
				return jsonResponse(answer.status, answer.body);
			case "protocol":
				if (method === "POST" && isRetry) throw new Error("Walkr protocol mismatch.");
				return errorResponse(
					409,
					"INVALID_REQUEST",
					`Walkr protocol mismatch: bundle expects ${answer.expected}, server has ${answer.actual}.`,
				);
			case "body-too-large":
				// Pre-send body size refusal: definite on first send so fields reopen; never clears a retry.
				if (isRetry) throw new Error("The request body is over 512 KiB.");
				return errorResponse(413, "INVALID_REQUEST", "The request body is over 512 KiB.");
			case "error":
				// Only returned for GET refusals; POST failures reject `host.pass` so Walkr preserves retry state.
				return errorResponse(answer.status, "PASS_FAILED", answer.message);
		}
	};
}

function start(): void {
	const frame = window.frameElement as (Element & { [WALKR_HOST_KEY]?: WalkrHost }) | null;
	const host = frame?.[WALKR_HOST_KEY];
	if (host === undefined) {
		const hint = document.getElementById("hint");
		if (hint !== null) hint.textContent = "Open Walkr from Pi Roam.";
		return;
	}
	let closed = false;
	const store = createPersonStore(window, host.personId);
	const pending = createPendingStore(store);
	const drafts = createDraftManager(
		window,
		store,
		(entry) => host.onUnsent(entry),
		() => host.retryUnsent?.() ?? false,
	);
	const place = createPlaceSync(host.initialPlace, (next, replace) => host.onPlace(next, replace));
	const stopTheme = mountTheme(window, store, normalizeTheme, THEME_KEY);

	let flow: ReturnType<typeof createCompareFlow> | undefined;
	const booted = bootCompare(window, {
		fetch: makeFetch(host, () => closed),
		refreshMs: REFRESH_MS,
		feedbackModule: "./feedback.js",
		previewModule: "./compare-a2ui.js",
		roam: {
			store,
			pending,
			drafts,
			place,
			createCompareFlow: (shell) => {
				flow = createCompareFlow(drafts, pending, shell, host.result);
				return flow;
			},
		},
	});

	const onVisibilityChange = () => {
		if (document.visibilityState === "hidden") {
			booted.touchDraft();
			drafts.flush();
		}
	};
	const close = () => {
		if (closed) return;
		closed = true;
		document.removeEventListener("visibilitychange", onVisibilityChange);
		window.removeEventListener("pagehide", close);
		booted.close();
		stopTheme();
	};
	document.addEventListener("visibilitychange", onVisibilityChange);
	window.addEventListener("pagehide", close, { once: true });
	void booted.ready.then(() => {
		if (!closed) flow?.joinPending();
	});
	host.onBoot({
		applyPlace: (next) => {
			if (!closed) booted.applyPlace(next);
		},
		onStripSaved: () => {
			if (!closed) flow?.reportStorage(true);
		},
		retry: (request, isRetry, title) => {
			if (!closed && flow !== undefined && !flow.isInFlight(request.sessionId)) {
				void flow.send(pendingItemFromAction(request), { isRetry, title });
			}
		},
		close,
	});
}

start();
