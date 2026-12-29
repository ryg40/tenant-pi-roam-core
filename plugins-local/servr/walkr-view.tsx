// The page of Walkr: mounts Walkr's real bundled page inside a same-origin iframe, connected to the plugin's
// owner-only `pass` method on the server, syncing place with Pi Roam's address, showing words that Walkr does not hold,
// keeping in-flight POST promises per host so remounted frames join and settle them through `compare-flow.ts`, and
// rendering bottom-left answer result toasts.

import { Notice } from "@earendil-works/elanor-react";
import { withAbortSignal } from "@earendil-works/pi-roam/v1";
import {
	type AppProps,
	ErrorLine,
	type Held,
	NotAvailable,
	slotOf,
	useAction,
	useHeld,
	useHost,
	useLinks,
	useMe,
	useMessages,
	usePageSlot,
} from "@earendil-works/pi-roam/v1/web";
import { useEffect, useEffectEvent, useLayoutEffect, useRef, useState } from "react";
import { useOnline, WalkrApp, WalkrResult, type WalkrShown, walkrOnServr } from "./hold.ts";
import light from "./light-page.module.css";
import { messages } from "./messages.ts";
import { PopOut } from "./pop-out.tsx";
import styles from "./walkr.module.css";
import {
	NO_WALKR_ARRIVALS,
	type PassAnswer,
	WALKR_PAGE_PATH,
	type WalkrArrivals,
	WalkrBridge,
	WalkrWaiting,
} from "./walkr-own.ts";
import {
	beginWalkrSend,
	dismissWalkrOutcome,
	finishWalkrSend,
	leaveWalkrPage,
	type OpenWalkrFailure,
	selectWalkrSession,
} from "./walkr-result-state.ts";
import { WalkrResultToast } from "./walkr-result-toast.tsx";
import {
	type FramePassAnswer,
	type FramePassRequest,
	type UnsentEntry,
	WALKR_HOST_KEY,
	type WalkrBootHandle,
	type WalkrHost,
	type WalkrSendMeta,
} from "./walkr-ui/src/types.ts";
import {
	addUnsentEntry,
	flushUnsavedEntries,
	loadLegacyEntries,
	loadUnsentEntries,
	removeUnsentEntry,
	type StripEntry,
	unsentKeyPrefix,
	WalkrUnsentStrip,
} from "./walkr-unsent.tsx";

/** Where a thing that is opened inside this app goes: to its own page. */
const DEFAULTS = { kind: "default" } as const;

const BRIDGE_READ = ["digest"] as const;
const WAITING_READ = ["count", "failed", "arrivals"] as const;

type WaitingState = {
	readonly count: number | null;
	readonly failed: boolean;
	readonly arrivals: WalkrArrivals;
};

/** Holds `WalkrWaiting` only while the tab is visible so hidden tabs stop server `walkr-count` polling after linger. */
export function useVisibleWalkrWaiting(): WaitingState {
	const [visible, setVisible] = useState(() => document.visibilityState === "visible");
	const [last, setLast] = useState<{ readonly count: number | null; readonly failed: boolean }>({
		count: null,
		failed: false,
	});
	useEffect(() => {
		const onVis = () => setVisible(document.visibilityState === "visible");
		document.addEventListener("visibilitychange", onVis);
		return () => document.removeEventListener("visibilitychange", onVis);
	}, []);
	const waiting = useHeld(WalkrWaiting, visible ? {} : undefined, WAITING_READ);
	const online = useOnline();
	// Read all members unconditionally while ready so Pi Roam's read tracker marks each used also while offline.
	const ready =
		waiting.kind === "ready"
			? {
					count: waiting.held.data.count,
					failed: waiting.held.data.failed,
					arrivals: waiting.held.data.arrivals,
				}
			: null;
	const shown = !online
		? { count: null, failed: true }
		: !visible || waiting.kind === "loading"
			? last
			: ready !== null
				? { count: ready.count, failed: ready.failed }
				: { count: null, failed: false };
	const readyCount = ready?.count;
	const readyFailed = ready?.failed;
	useLayoutEffect(() => {
		if (visible && online && readyCount !== undefined && readyFailed !== undefined) {
			setLast((prev) =>
				prev.count === readyCount && prev.failed === readyFailed
					? prev
					: { count: readyCount, failed: readyFailed },
			);
		}
	}, [visible, online, readyCount, readyFailed]);
	return { ...shown, arrivals: online && visible && ready !== null ? ready.arrivals : NO_WALKR_ARRIVALS };
}

function samePlace(a: WalkrShown, b: WalkrShown): boolean {
	if (a.kind !== b.kind) return false;
	return a.kind !== "session" || (b.kind === "session" && a.id === b.id);
}

function isFrameVisible(frame: HTMLIFrameElement | null): boolean {
	return (
		document.visibilityState === "visible" &&
		frame !== null &&
		(frame.checkVisibility?.({ visibilityProperty: true, contentVisibilityAuto: true }) ?? true)
	);
}

type PageHost = ReturnType<typeof useHost>;

type PassCallResult =
	| { readonly kind: "done"; readonly value: PassAnswer }
	| { readonly kind: "failed"; readonly error: string };

type PendingPost = {
	readonly meta: WalkrSendMeta;
	readonly promise: Promise<PassCallResult>;
	settledOffscreen: boolean;
};

type PersonHostState = {
	frame: HTMLIFrameElement | null;
	readonly posts: Map<string, PendingPost>;
};

/** Keeps unsettled POST promises and the active frame per host and person outside `WalkrFrame`. */
const hostStates = new WeakMap<PageHost, Map<string, PersonHostState>>();

function personStateOf(host: PageHost, personId: string): PersonHostState {
	let byPerson = hostStates.get(host);
	if (byPerson === undefined) {
		byPerson = new Map();
		hostStates.set(host, byPerson);
	}
	let state = byPerson.get(personId);
	if (state === undefined) {
		state = { frame: null, posts: new Map() };
		byPerson.set(personId, state);
	}
	return state;
}

/** The page. */
export function WalkrView({ focus, route }: AppProps<WalkrShown>) {
	const links = useLinks();
	const me = useMe();
	useLayoutEffect(() => {
		if (focus !== null) links.replace(focus, DEFAULTS);
	}, [focus, links]);
	return (
		<div className={`${light.light} ${styles.ground}`} data-servr-page="">
			{focus !== null || me === undefined ? null : me.kind === "person" && me.owner ? (
				<>
					<PopOut app={WalkrApp} path={walkrOnServr(route.value)} />
					<WalkrOwnerView key={me.person} personId={me.person} route={route} />
				</>
			) : (
				<NotAvailable />
			)}
		</div>
	);
}

function WalkrOwnerView({
	personId,
	route,
}: {
	readonly personId: string;
	readonly route: AppProps<WalkrShown>["route"];
}) {
	const hold = useHeld(WalkrBridge, {}, BRIDGE_READ);
	switch (hold.kind) {
		case "loading":
			return null;
		case "unavailable":
			return <NotAvailable />;
		case "failed":
			return <ErrorLine text={hold.error} />;
		case "ready":
			return <WalkrFrame held={hold.held} personId={personId} route={route} />;
	}
}

type HeldBridge = Held<typeof WalkrBridge, typeof BRIDGE_READ>;

type ProtocolMismatch = { readonly expected: number; readonly actual: number };

type HostedIframe = HTMLIFrameElement & { [WALKR_HOST_KEY]?: WalkrHost };

function WalkrFrame({
	held,
	personId,
	route,
}: {
	readonly held: HeldBridge;
	readonly personId: string;
	readonly route: AppProps<WalkrShown>["route"];
}) {
	const { t } = useMessages(messages);
	const host = useHost();
	const online = useOnline();
	const { overlap } = useAction(held);
	const [resultState] = usePageSlot(WalkrResult, personId);
	const frameRef = useRef<HTMLIFrameElement>(null);
	const bootedRef = useRef<WalkrBootHandle | undefined>(undefined);
	const [bootedReady, setBootedReady] = useState(false);
	const routeRef = useRef<WalkrShown>(route.value);
	const lastEmittedRef = useRef<WalkrShown>(route.value);
	const onlineRef = useRef(online);
	const offlineAbortRef = useRef(new AbortController());
	const visibilityCleanups = useRef(new Set<() => void>());
	const [mismatch, setMismatch] = useState<ProtocolMismatch | null>(null);
	const unsavedRef = useRef<StripEntry[]>([]);
	const [entries, setEntries] = useState<StripEntry[]>(() => [
		...loadUnsentEntries(personId),
		...loadLegacyEntries(personId),
	]);

	const [selectedSession, setSelectedSession] = useState<string | null>(() =>
		route.value.kind === "session" ? route.value.id : null,
	);
	const selectedSessionRef = useRef(selectedSession);

	useEffect(() => {
		const prefix = unsentKeyPrefix(personId);
		const onStorage = (event: StorageEvent) => {
			if (event.key === null || event.key.startsWith(prefix)) {
				setEntries([...loadUnsentEntries(personId), ...unsavedRef.current, ...loadLegacyEntries(personId)]);
			}
		};
		window.addEventListener("storage", onStorage);
		return () => window.removeEventListener("storage", onStorage);
	}, [personId]);

	useLayoutEffect(() => {
		onlineRef.current = online;
		if (!online) {
			// Abort any POST parked in the link before it can fire after a later reconnect.
			offlineAbortRef.current.abort(new Error("offline"));
			offlineAbortRef.current = new AbortController();
		}
	}, [online]);

	useLayoutEffect(() => {
		routeRef.current = route.value;
		if (samePlace(route.value, lastEmittedRef.current)) return;
		lastEmittedRef.current = route.value;
		bootedRef.current?.applyPlace(route.value);
	}, [route.value]);

	const handlePlace = useEffectEvent((place: WalkrShown, replace: boolean) => {
		lastEmittedRef.current = place;
		if (replace) route.replace(place);
		else route.go(place);
	});

	const handleUnsent = useEffectEvent((entry: UnsentEntry): boolean => {
		const res = addUnsentEntry(personId, entry, unsavedRef.current);
		unsavedRef.current = res.unsaved;
		setEntries([...res.entries, ...loadLegacyEntries(personId)]);
		return res.saved;
	});

	const handleRetry = (outcome: OpenWalkrFailure) => {
		if (!outcome.canRetry || !onlineRef.current) return;
		bootedRef.current?.retry(outcome.request, outcome.kind === "unconfirmed", outcome.title);
	};

	const handleCloseResult = (outcomeId: number) => {
		slotOf(host, WalkrResult, personId).set((now) => dismissWalkrOutcome(now, outcomeId, selectedSessionRef.current));
	};

	const executePass = useEffectEvent(
		(request: FramePassRequest, signal: AbortSignal | undefined): Promise<PassCallResult> =>
			overlap((ctx) => held.plain.pass(request, signal === undefined ? ctx : withAbortSignal(signal, ctx))),
	);

	const offlineText = useEffectEvent(() => t("offline"));

	const { digest } = held.data;
	useLayoutEffect(() => {
		const iframe = frameRef.current as HostedIframe | null;
		if (iframe === null) return;
		let mounted = true;
		let booted: WalkrBootHandle | undefined;
		const bootedPlace = routeRef.current;
		const resultSlot = slotOf(host, WalkrResult, personId);
		const personState = personStateOf(host, personId);
		personState.frame = iframe;
		const metaByAction = new Map<string, WalkrSendMeta>();
		const offscreenActions = new Set<string>();

		const waitForVisible = (): Promise<void> => {
			if (isFrameVisible(frameRef.current)) return Promise.resolve();
			return new Promise((resolve) => {
				const cleanups = visibilityCleanups.current;
				const target = frameRef.current;
				const observer =
					target !== null && typeof IntersectionObserver === "function"
						? new IntersectionObserver(() => check())
						: null;
				const finish = () => {
					document.removeEventListener("visibilitychange", check);
					observer?.disconnect();
					cleanups.delete(finish);
					resolve();
				};
				const check = () => {
					if (!mounted || isFrameVisible(frameRef.current)) finish();
				};
				document.addEventListener("visibilitychange", check);
				if (target !== null) observer?.observe(target);
				cleanups.add(finish);
			});
		};

		const runPass = async (request: FramePassRequest): Promise<FramePassAnswer> => {
			if (!mounted) throw new Error("detached");
			const actionId =
				request.method === "POST" &&
				request.body &&
				typeof request.body === "object" &&
				typeof (request.body as Record<string, unknown>).actionId === "string"
					? ((request.body as Record<string, unknown>).actionId as string)
					: undefined;
			let entry = actionId === undefined ? undefined : personState.posts.get(actionId);

			let promise: Promise<PassCallResult>;
			if (entry !== undefined) {
				promise = entry.promise;
			} else {
				if (!onlineRef.current) {
					if (request.method === "POST") throw new Error("offline");
					return { kind: "error", status: 503, message: offlineText() };
				}
				// `useAction(held)` keeps the Chord reference alive across unmount so returning frames can join and settle.
				const signal = request.method === "POST" ? offlineAbortRef.current.signal : undefined;
				promise = executePass(request, signal);
				const meta = actionId === undefined ? undefined : metaByAction.get(actionId);
				if (actionId !== undefined && meta !== undefined) {
					const next: PendingPost = { meta, promise, settledOffscreen: false };
					personState.posts.set(actionId, next);
					entry = next;
					void promise.finally(() => {
						if (!isFrameVisible(personState.frame)) next.settledOffscreen = true;
					});
				}
			}

			const result = await promise;
			if (!mounted) throw new Error("detached");
			if (entry !== undefined && actionId !== undefined) {
				if (entry.settledOffscreen) offscreenActions.add(actionId);
				personState.posts.delete(actionId);
			}
			if (result.kind === "failed") {
				if (request.method === "POST") throw new Error(result.error);
				return { kind: "error", status: 503, message: result.error };
			}
			if (result.value.kind === "protocol") {
				setMismatch({ expected: result.value.expected, actual: result.value.actual });
			} else {
				setMismatch(null);
			}
			return result.value;
		};

		const walkrHost: WalkrHost = {
			personId,
			initialPlace: bootedPlace,
			pass: (request) => runPass(request),
			whenVisible: () => waitForVisible(),
			onPlace: (place, replace) => handlePlace(place, replace),
			onUnsent: (entry) => handleUnsent(entry),
			retryUnsent: () => {
				unsavedRef.current = flushUnsavedEntries(personId, unsavedRef.current);
				return unsavedRef.current.length === 0;
			},
			result: {
				begin: (meta) => {
					metaByAction.set(meta.request.actionId, meta);
					resultSlot.set((now) => beginWalkrSend(now, meta));
				},
				finish: (request, title, outcome) => {
					metaByAction.delete(request.actionId);
					const visible = !offscreenActions.delete(request.actionId) && isFrameVisible(frameRef.current);
					resultSlot.set((now) => finishWalkrSend(now, request, title, outcome, visible));
				},
				select: (sessionId, pending, title) => {
					selectedSessionRef.current = sessionId;
					setSelectedSession(sessionId);
					resultSlot.set((now) => selectWalkrSession(now, sessionId, pending, title));
				},
				pendingPosts: () => [...personState.posts.values()].map((item) => item.meta),
			},
			onBoot: (handle) => {
				if (!mounted) {
					handle.close();
					return;
				}
				booted = handle;
				bootedRef.current = handle;
				setBootedReady(true);
				if (!samePlace(routeRef.current, bootedPlace)) handle.applyPlace(routeRef.current);
			},
		};
		iframe[WALKR_HOST_KEY] = walkrHost;
		iframe.src = `${WALKR_PAGE_PATH}/${digest}/`;
		return () => {
			mounted = false;
			if (personState.frame === iframe) personState.frame = null;
			booted?.close();
			if (bootedRef.current === booted) {
				bootedRef.current = undefined;
				setBootedReady(false);
			}
			delete iframe[WALKR_HOST_KEY];
			for (const cleanup of [...visibilityCleanups.current]) cleanup();
			resultSlot.set((now) => leaveWalkrPage(now, new Set(personState.posts.keys())));
		};
	}, [digest, host, personId]);

	return (
		<div className={styles.walkrHost} data-walkr-host="">
			{mismatch === null ? null : (
				<div className={styles.walkrBanner} data-walkr-protocol-mismatch="">
					<Notice.Root semantic="warning">
						<Notice.Icon />
						<Notice.Title>{t("walkrProtocol", mismatch.expected, mismatch.actual)}</Notice.Title>
					</Notice.Root>
				</div>
			)}
			<WalkrUnsentStrip
				entries={entries}
				onDiscard={(entry) => {
					const res = removeUnsentEntry(personId, entry, unsavedRef.current, host);
					unsavedRef.current = res.unsaved;
					if (res.removed) {
						setEntries((now) => now.filter((item) => item.id !== entry.id));
						if (res.unsaved.length === 0) bootedRef.current?.onStripSaved();
					}
					return res.removed;
				}}
			/>
			<iframe
				className={styles.walkrFrame}
				data-walkr-archive={route.value.kind === "archive" ? "true" : undefined}
				data-walkr-frame=""
				ref={frameRef}
				title={t("walkr")}
			/>
			<WalkrResultToast
				canRetryNow={online && bootedReady}
				onClose={handleCloseResult}
				onRetry={handleRetry}
				selectedSession={selectedSession}
				state={resultState}
			/>
		</div>
	);
}
