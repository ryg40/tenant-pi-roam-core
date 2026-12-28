// Shows untrusted HTML options, previews, overviews, earlier rounds and relay proofs directly in `srcdoc` frames,
// resolved from the view that Walkr is drawing right now (never a stale traffic cache). Also implements Walkr's two
// frame checks (`frameUrlMatches` and `fittedHeightOf`) for `about:srcdoc` documents.

import { withKnownElements } from "../../known-elements.ts";

/** Fixed 64-hex placeholder matching Walkr's `COMPARE_FRAME` and `FEEDBACK_FRAME_BASE` checks. */
export const FRAME_CAP = "0".repeat(64);

/** What a frame shows when the requested name does not exist in the currently drawn view. */
export const MISSING_PAGE_HTML = "<!doctype html><p>This page is not in the current view.</p>";

const COMPARE_PATTERN = /^\/_walkr\/compare\/o\/([a-f0-9]{64})\/([^/]+)\/(?:(next)\/)?([^/]+)$/;
const FEEDBACK_PATTERN =
	/^\/_walkr\/feedback\/o\/([a-f0-9]{64})\/([^/]+)\/([^/]+)(?:\/rounds\/([1-9][0-9]*))?\/([^/]+)$/;

type HtmlBlock = { readonly format?: unknown; readonly content?: unknown };

type CompareOptionLike = HtmlBlock & { readonly optionId?: unknown };
type CompareNextRoundLike = { readonly roundId?: unknown; readonly preview?: HtmlBlock | null };
type CompareViewLike = {
	readonly sessionId?: unknown;
	readonly options?: readonly CompareOptionLike[];
	readonly nextRounds?: readonly CompareNextRoundLike[];
};

type FeedbackOptionLike = { readonly optionId?: unknown; readonly overview?: HtmlBlock | null };
type FeedbackRoundLike = {
	readonly round?: unknown;
	readonly preview?: HtmlBlock | null;
	readonly options?: readonly FeedbackOptionLike[];
};
type FeedbackItemLike = FeedbackRoundLike & {
	readonly itemId?: unknown;
	readonly kind?: unknown;
	readonly rounds?: readonly FeedbackRoundLike[];
};
type FeedbackViewLike = {
	readonly sessionId?: unknown;
	readonly relay?: unknown;
	readonly items?: readonly FeedbackItemLike[];
};

let currentCompareView: CompareViewLike | null = null;
let currentFeedbackView: FeedbackViewLike | null = null;

/** Logical frame name that `showPage` last assigned to each valid frame element. */
const shownPages = new WeakMap<HTMLIFrameElement, string>();

/** Updates the views that `showPage` resolves against (called at the start of every render and on reset). */
export function setDrawnView(compareView: CompareViewLike | null, feedbackView: FeedbackViewLike | null): void {
	currentCompareView = compareView ?? null;
	currentFeedbackView = feedbackView ?? null;
}

function decodeSegment(raw: string): string | null {
	try {
		return decodeURIComponent(raw);
	} catch {
		return null;
	}
}

/**
 * Resolves a Walkr logical frame name against the currently drawn Compare or Feedback view, following
 * `compare-server.js` and `feedback-server.js` (including `next/<roundId>`, `rounds/<n>/...`, and `proof-<n>`).
 * Returns the raw HTML string or `null` when absent.
 */
export function resolvePageHtml(name: string): string | null {
	const cmp = COMPARE_PATTERN.exec(name);
	if (cmp !== null) {
		if (cmp[1] !== FRAME_CAP) return null;
		const sessionId = cmp[2];
		const isNext = cmp[3] === "next";
		const targetId = decodeSegment(cmp[4] ?? "");
		if (targetId === null || currentCompareView === null || currentCompareView.sessionId !== sessionId) return null;
		const served = isNext
			? currentCompareView.nextRounds?.find((item) => item.roundId === targetId)?.preview
			: currentCompareView.options?.find((item) => item.optionId === targetId);
		return served?.format === "html" && typeof served.content === "string" ? served.content : null;
	}

	const fb = FEEDBACK_PATTERN.exec(name);
	if (fb !== null) {
		if (fb[1] !== FRAME_CAP) return null;
		const sessionId = fb[2];
		const itemId = decodeSegment(fb[3] ?? "");
		const roundStr = fb[4];
		const leaf = decodeSegment(fb[5] ?? "");
		if (
			itemId === null ||
			leaf === null ||
			currentFeedbackView === null ||
			currentFeedbackView.sessionId !== sessionId
		)
			return null;
		const item = currentFeedbackView.items?.find((entry) => entry.itemId === itemId);
		if (item === undefined) return null;
		let source: FeedbackRoundLike | null = item;
		if (roundStr !== undefined) {
			const roundNum = Number(roundStr);
			source = item.rounds?.find((entry) => entry.round === roundNum) ?? null;
			if (source === null) return null;
		}
		let served: HtmlBlock | null | undefined = null;
		if (item.kind === "component") {
			const expected =
				Boolean(currentFeedbackView.relay) && source === item
					? `proof-${(item.rounds?.length ?? 0) + 1}`
					: "preview";
			served = leaf === expected ? source.preview : null;
		} else {
			served = source.options?.find((opt) => opt.optionId === leaf)?.overview ?? null;
		}
		return served?.format === "html" && typeof served.content === "string" ? served.content : null;
	}

	return null;
}

/** Populates `frame.srcdoc` with the filtered HTML for `name`, or one line of text if `name` is not in the view. */
export function showPage(frame: HTMLIFrameElement, name: string): void {
	const html = resolvePageHtml(name);
	if (html === null) {
		shownPages.delete(frame);
		frame.srcdoc = MISSING_PAGE_HTML;
		return;
	}
	shownPages.set(frame, name);
	frame.srcdoc = withKnownElements(html);
}

/** The logical frame name last populated onto `frame` by `showPage`, if valid. */
export function shownPageOf(frame: HTMLIFrameElement): string | undefined {
	return shownPages.get(frame);
}

/** Strips origin/query/fragment if a caller passes an absolute URL, so logical frame names compare in one form. */
function canonicalFrameName(name: string): string {
	if (!name.includes("://")) return name.split(/[?#]/, 1)[0] ?? "";
	try {
		return new URL(name).pathname;
	} catch {
		return name;
	}
}

/** True when `url` is `about:srcdoc` (ignoring anything after `#`); `about:blank` is never accepted. */
function isSrcdocUrl(url: string): boolean {
	return url.split("#")[0] === "about:srcdoc";
}

function isLiveSrcdoc(
	frame: HTMLIFrameElement,
	expectedDoc: Document | null,
	docUrlOf: (doc: Document) => string,
): boolean {
	let liveDoc: Document | null;
	let liveWin: Window | null;
	try {
		liveDoc = frame.contentDocument;
		liveWin = frame.contentWindow;
	} catch {
		return false;
	}
	if (!liveDoc || !liveWin || (expectedDoc !== null && liveDoc !== expectedDoc)) return false;
	let docUrl = "";
	let winUrl = "";
	try {
		docUrl = docUrlOf(liveDoc);
		winUrl = liveWin.location?.href ?? "";
	} catch {
		return false;
	}
	return isSrcdocUrl(docUrl) && isSrcdocUrl(winUrl);
}

/** Replacement for `fittedHeightOf`'s URL check in `feedback.js`: checks `showPage` registration and `about:srcdoc`. */
export function frameMatchesSrcdoc(frame: HTMLIFrameElement, liveDoc: Document): boolean {
	return shownPages.has(frame) && isLiveSrcdoc(frame, liveDoc, (doc) => doc.URL);
}

type PickrEntryLike = { readonly frame?: HTMLIFrameElement | null; readonly expectedUrl?: string };
type SafeDomLike = { readonly url: (doc: Document) => string };

/** Replacement for `frameUrlMatches` in `compare.js`: checks `showPage`'s registered name and `about:srcdoc`. */
export function frameUrlMatchesSrcdoc(
	entry: PickrEntryLike | null | undefined,
	fdoc: Document | null,
	dom: SafeDomLike,
): boolean {
	if (!entry?.frame) return true;
	if (!entry.expectedUrl) return false;
	const registered = shownPages.get(entry.frame);
	if (registered === undefined || canonicalFrameName(registered) !== canonicalFrameName(entry.expectedUrl)) {
		return false;
	}
	return isLiveSrcdoc(entry.frame, fdoc, dom.url);
}
