// Clears the mark "done" of an agent that the person looks at in this window, on whatever page its terminal or its chat
// shows. No plugin tells another one what it draws, but both pages mark it in the document, also inside `tenant.hc-window`.
// A look is what it is in Herdr: the window has the focus and the agent is drawn in it.

import { type Held, useAction } from "@earendil-works/pi-roam/v1/web";
import { useEffect, useEffectEvent, useRef, useState } from "react";
import { useAgents, useOwner } from "./hold.ts";
import type { HcAgents, Unseen } from "./own.ts";

/** How long after a look that did not get to hc the same one is tried again. */
const AGAIN_MS = 5_000;

/** Elements that mark an agent's terminal or chat in the document. */
const PAGES = "[data-hc-terminal], [data-hc-thread]";

/** Those elements, plus the mark that says a chat shows current rows. */
const PAGES_OR_CURRENT = "[data-hc-terminal], [data-hc-thread], [data-hc-current]";

/** Attributes whose change directly changes whether an agent counts as current. */
const MARK_ATTRS = new Set(["data-hc-terminal", "data-hc-terminal-state", "data-hc-thread", "data-hc-current"]);

/** Attributes observed on the document: the marks above, plus visibility and layout attributes on ancestors. */
const WATCH_ATTRS = [
	"data-hc-terminal",
	"data-hc-terminal-state",
	"data-hc-thread",
	"data-hc-current",
	"hidden",
	"data-hc-covered",
	"data-pane-kept",
	"class",
	"style",
];

const READ = ["unseen"] as const;

/** Draws nothing; only an owner's page has it at work. */
export function Looks() {
	const owner = useOwner();
	const agents = useAgents(READ);
	return owner && agents.kind === "ready" ? <Looking held={agents.held} /> : null;
}

function Looking({ held }: { readonly held: Held<typeof HcAgents, typeof READ> }) {
	const { overlap } = useAction(held);
	const { unseen } = held.data;
	/** The turns told while their agent stays in sight: "mark unread" in another window holds until the next look. */
	const told = useRef(new Map<string, Unseen>());
	/** The looks that hc did not take yet, each with its timer once it failed. One ends with its visit or a new turn. */
	const open = useRef(new Map<Unseen, ReturnType<typeof setTimeout> | undefined>());
	/** Keeps observers attached while `told` tracks an agent in sight, even after `unseen` empties. */
	const [hasTold, setHasTold] = useState(false);
	const syncObserved = useRef(() => {});

	const readWanted = useEffectEvent(() => wantedOf(unseen, told.current));
	const look = useEffectEvent(() => {
		const found = newLooks(unseen, told.current);
		setHasTold(told.current.size > 0);
		for (const [attempt, timer] of open.current) {
			if (told.current.get(attempt.address) === attempt) continue;
			clearTimeout(timer);
			open.current.delete(attempt);
		}
		for (const attempt of found) {
			const { address, turn } = attempt;
			open.current.set(attempt, undefined);
			void overlap((ctx) => held.plain.looked({ address, turn }, ctx)).then(({ kind }) => {
				if (!open.current.has(attempt)) return;
				if (kind === "done") {
					open.current.delete(attempt);
					return;
				}
				const again = () => {
					told.current.delete(address);
					look();
				};
				open.current.set(attempt, setTimeout(again, AGAIN_MS));
			});
		}
	});

	useEffect(() => {
		const attempts = open.current;
		return () => {
			for (const timer of attempts.values()) clearTimeout(timer);
			attempts.clear();
		};
	}, []);

	const active = unseen.length > 0 || hasTold;

	useEffect(() => {
		if (!active) return;
		let frame = 0;
		let blurTimer: ReturnType<typeof setTimeout> | undefined;

		const observed = new Set<HTMLElement>();
		const lastSeen = new WeakMap<Element, boolean>();
		const run = () => {
			frame = 0;
			syncTargets();
			look();
		};
		const schedule = () => {
			if (frame === 0) frame = requestAnimationFrame(run);
		};

		const io =
			typeof IntersectionObserver === "function"
				? new IntersectionObserver(
						(entries) => {
							let changed = false;
							for (const entry of entries) {
								const now =
									entry.isIntersecting &&
									entry.intersectionRect.width > 0 &&
									entry.intersectionRect.height > 0;
								const prev = lastSeen.get(entry.target);
								lastSeen.set(entry.target, now);
								if (prev === undefined ? now : prev !== now) changed = true;
							}
							if (changed) schedule();
						},
						{ threshold: [0, 0.001] },
					)
				: undefined;

		const syncTargets = () => {
			if (io === undefined) return;
			const wanted = readWanted();
			const next = new Set<HTMLElement>();
			if (wanted.size > 0) {
				for (const page of document.querySelectorAll<HTMLElement>(PAGES)) {
					const address = page.dataset.hcTerminal ?? page.dataset.hcThread;
					if (address !== undefined && wanted.has(address)) next.add(page);
				}
			}
			for (const element of observed)
				if (!next.has(element)) {
					io.unobserve(element);
					observed.delete(element);
					lastSeen.delete(element);
				}
			for (const element of next)
				if (!observed.has(element)) {
					io.observe(element);
					observed.add(element);
				}
		};
		syncObserved.current = syncTargets;

		const onFocus = () => {
			if (blurTimer !== undefined) {
				clearTimeout(blurTimer);
				blurTimer = undefined;
			}
			look();
		};
		const onBlur = () => {
			look();
			// Browsers can update `document.hasFocus()` right after `blur` fires (leaving the window vs focusing a frame).
			if (document.hasFocus() && blurTimer === undefined) {
				blurTimer = setTimeout(() => {
					blurTimer = undefined;
					look();
				}, 0);
			}
		};
		const onVisibility = () => look();
		const onScroll = ({ target }: Event) => {
			if (
				target === document ||
				target === window ||
				(target instanceof Element && target.querySelector(PAGES) !== null)
			)
				schedule();
		};

		const mutations = new MutationObserver((records) => {
			if (records.some(isRelevantMutation)) schedule();
		});
		if (document.body !== null) {
			mutations.observe(document.body, {
				childList: true,
				subtree: true,
				attributes: true,
				attributeFilter: WATCH_ATTRS,
			});
		}

		window.addEventListener("focus", onFocus);
		window.addEventListener("blur", onBlur);
		document.addEventListener("visibilitychange", onVisibility);
		document.addEventListener("scroll", onScroll, { capture: true, passive: true });
		window.addEventListener("resize", schedule, { passive: true });

		return () => {
			syncObserved.current = () => {};
			if (frame !== 0) cancelAnimationFrame(frame);
			if (blurTimer !== undefined) clearTimeout(blurTimer);
			mutations.disconnect();
			io?.disconnect();
			window.removeEventListener("focus", onFocus);
			window.removeEventListener("blur", onBlur);
			document.removeEventListener("visibilitychange", onVisibility);
			document.removeEventListener("scroll", onScroll, true);
			window.removeEventListener("resize", schedule);
		};
	}, [active]);

	// biome-ignore lint/correctness/useExhaustiveDependencies: re-sync targets and check whenever `unseen` changes while active.
	useEffect(() => {
		if (!active) return;
		syncObserved.current();
		look();
	}, [active, unseen]);

	return null;
}

/**
 * The agents of `unseen` in sight whose turn is not in `told`, each as a new object, which stands for this one look;
 * keeps `told` to what is in sight.
 */
export function newLooks(unseen: readonly Unseen[], told: Map<string, Unseen>): readonly Unseen[] {
	if (unseen.length === 0 && told.size === 0) return [];
	const inSight = agentsInSightOf(wantedOf(unseen, told));
	for (const address of told.keys()) if (!inSight.has(address)) told.delete(address);
	const looks = unseen
		.filter(({ address, turn }) => inSight.has(address) && told.get(address)?.turn !== turn)
		.map(({ address, turn }) => ({ address, turn }));
	for (const look of looks) told.set(look.address, look);
	return looks;
}

/** The addresses of the terminals and chats that a person has in front of them; none in a window without the focus. */
export function agentsInSight(): ReadonlySet<string> {
	return agentsInSightOf(undefined);
}

function agentsInSightOf(wanted: ReadonlySet<string> | undefined): ReadonlySet<string> {
	const inSight = new Set<string>();
	if (document.visibilityState !== "visible" || !document.hasFocus()) return inSight;
	// `tenant.hc-terminal` and `tenant.hc-chat` set these marks. Both also say whether what they show is that agent now.
	for (const page of document.querySelectorAll<HTMLElement>(PAGES)) {
		const { hcTerminal, hcTerminalState, hcThread } = page.dataset;
		const address = hcTerminal ?? hcThread;
		if (address === undefined || (wanted !== undefined && !wanted.has(address))) continue;
		const current =
			hcTerminal === undefined ? page.querySelector("[data-hc-current]") !== null : hcTerminalState === "live";
		if (current && isDrawn(page)) inSight.add(address);
	}
	return inSight;
}

function wantedOf(unseen: readonly Unseen[], told: ReadonlyMap<string, Unseen>): ReadonlySet<string> {
	const wanted = new Set<string>(told.keys());
	for (const { address } of unseen) wanted.add(address);
	return wanted;
}

/** Whether `record` can change which terminals or chats are mounted, current or drawn. */
function isRelevantMutation(record: MutationRecord): boolean {
	const { target } = record;
	if (!(target instanceof Element)) return false;
	if (record.type === "attributes") {
		const attr = record.attributeName;
		if (attr !== null && MARK_ATTRS.has(attr)) return true;
		if (target.matches(PAGES)) return true;
		// Mutations inside a terminal screen cannot hide or contain another terminal or chat.
		if (target.closest("[data-hc-terminal]") !== null) return false;
		return target.querySelector(PAGES) !== null;
	}
	if (target.closest("[data-hc-terminal]") !== null) return false;
	for (const node of record.addedNodes) if (hasPageOrCurrent(node)) return true;
	for (const node of record.removedNodes) if (hasPageOrCurrent(node)) return true;
	return false;
}

function hasPageOrCurrent(node: Node): boolean {
	return node instanceof Element && (node.matches(PAGES_OR_CURRENT) || node.querySelector(PAGES_OR_CURRENT) !== null);
}

/** The values of `overflow` that cut off what is outside the box. */
const CLIPS = /auto|scroll|hidden|clip/;

/** Whether a part of `element` is in the window, and in each box around it that cuts off its content. */
function isDrawn(element: HTMLElement): boolean {
	// A chat under a page over it keeps its box and is only invisible.
	if (!element.checkVisibility({ visibilityProperty: true })) return false;
	let { top, bottom, left, right } = element.getBoundingClientRect();
	top = Math.max(top, 0);
	left = Math.max(left, 0);
	bottom = Math.min(bottom, window.innerHeight);
	right = Math.min(right, window.innerWidth);
	// The overflow of the body is that of the window.
	for (let box = element.parentElement; box !== null && box !== document.body; box = box.parentElement) {
		if (bottom <= top || right <= left) return false;
		const { overflowX, overflowY } = getComputedStyle(box);
		const clipsX = CLIPS.test(overflowX);
		const clipsY = CLIPS.test(overflowY);
		if (!clipsX && !clipsY) continue;
		const edge = box.getBoundingClientRect();
		if (clipsY) {
			top = Math.max(top, edge.top);
			bottom = Math.min(bottom, edge.bottom);
		}
		if (clipsX) {
			left = Math.max(left, edge.left);
			right = Math.min(right, edge.right);
		}
	}
	return bottom > top && right > left;
}
