// The contract between the Pi Roam page (`walkr-view.tsx`) and the Walkr frame (`walkr-ui/src/boot.ts`).
// Passed on the iframe element under a cross-realm symbol before `src` is set.

/** Cross-realm symbol on the `<iframe>` element holding the host bridge for Walkr's page. */
export const WALKR_HOST_KEY = Symbol.for("tenant.servr.walkrHost");

/** Where Walkr's page sits in Pi Roam's address. */
export type WalkrShown =
	| { readonly kind: "listed" }
	| { readonly kind: "archive" }
	| { readonly kind: "session"; readonly id: string };

/** One field of typed words that Walkr does not hold, shown in the "Not in Walkr" strip above the frame. */
export type UnsentPart = {
	readonly label: string;
	readonly text: string;
};

/** One session's unsent words emitted by Walkr's draft reconciliation. */
export type UnsentEntry = {
	readonly sessionId: string;
	readonly title: string;
	readonly parts: readonly UnsentPart[];
};

/** One API request from Walkr's page to the Pi Roam server. */
export type FramePassRequest = {
	readonly method: "GET" | "POST";
	readonly path: string;
	readonly body?: unknown;
};

/** What `host.pass` returns: Walkr's HTTP status and JSON body, a protocol mismatch, an oversized body, or a GET error. */
export type FramePassAnswer =
	| { readonly kind: "answer"; readonly status: number; readonly body: unknown }
	| { readonly kind: "protocol"; readonly expected: number; readonly actual: number }
	| { readonly kind: "body-too-large" }
	| { readonly kind: "error"; readonly status: number; readonly message: string };

/** One Walkr answer/action operation surfaced by the bottom-left result toast. */
export type WalkrActionOp = "submit" | "respond" | "expand" | "splice";

/** Exact Walkr request preserved for Retry with the same `actionId`. */
export type WalkrActionRequest = {
	readonly mode: "compare" | "feedback";
	readonly op: WalkrActionOp;
	readonly sessionId: string;
	readonly actionId: string;
	/** Exact JSON text of the POST body (includes `actionId`). */
	readonly bodyJson: string;
	/** Target identifiers within the session (e.g. Feedback `itemId`s) so unrelated items never settle a failure. */
	readonly targets: readonly string[];
};

/** Metadata reported when Walkr begins sending an answer or retry. */
export type WalkrSendMeta = {
	readonly request: WalkrActionRequest;
	readonly title: string;
	readonly isRetry: boolean;
};

/** Final outcome reported when a Walkr send finishes while the frame is mounted. */
export type WalkrSendFinish =
	| { readonly kind: "sent"; readonly note: string }
	| { readonly kind: "unconfirmed"; readonly message: string }
	| { readonly kind: "failed"; readonly message: string; readonly canRetry: boolean };

/** Host callbacks connecting Walkr's send flow to Pi Roam's bottom-left result toast and persistent state. */
export type WalkrResultHost = {
	readonly begin: (meta: WalkrSendMeta) => void;
	readonly finish: (request: WalkrActionRequest, title: string, outcome: WalkrSendFinish) => void;
	readonly select: (sessionId: string | null, pending: WalkrActionRequest | null, title: string) => void;
	/** In-flight or settled-offscreen POSTs held by the host for this person, to be joined by a mounted frame. */
	readonly pendingPosts: () => readonly WalkrSendMeta[];
};

/** What the booted Walkr page exposes back to the Pi Roam host so it can tear it down or navigate it cleanly. */
export type WalkrBootHandle = {
	readonly applyPlace: (place: WalkrShown) => void;
	readonly onStripSaved: () => void;
	readonly retry: (request: WalkrActionRequest, isRetry: boolean, title: string) => void;
	readonly close: () => void;
};

/** What the Pi Roam page puts on the iframe element before loading Walkr's document. */
export type WalkrHost = {
	/** Opaque ID of the signed-in person, scoping all browser storage keys. */
	readonly personId: string;
	/** Initial place from Pi Roam's address, handed in before the first draw so the frame never overwrites a deep link. */
	readonly initialPlace: WalkrShown;
	/** Sends one Walkr API request through the signed-in Pi Roam connection. Rejects on uncertain POST failure. */
	readonly pass: (request: FramePassRequest) => Promise<FramePassAnswer>;
	/** Resolves once the Walkr page is visible (tab and pane); resolves immediately when already visible. */
	readonly whenVisible: () => Promise<void>;
	/** Tells the Pi when Walkr's own view changes place; `replace` avoids leaving a deleted or missing session in Back. */
	readonly onPlace: (place: WalkrShown, replace: boolean) => void;
	/** Adds words that Walkr did not hold to the per-person "Not in Walkr" strip; returns whether browser storage saved them. */
	readonly onUnsent: (entry: UnsentEntry) => boolean;
	/** Retries persisting any strip entries held in memory after freeing draft storage; returns whether all saved. */
	readonly retryUnsent?: () => boolean;
	/** Result toast host hooks provided by Pi Roam's `WalkrView`. */
	readonly result: WalkrResultHost;
	/** Registers the booted Walkr handle for cleanup on unmount or sign-out and Back/Forward updates. */
	readonly onBoot: (handle: WalkrBootHandle) => void;
};
