// Clears the mark "done" of an agent that the person looks at in this window, on whatever page its terminal or its chat
// shows. No plugin tells another one what it draws, but both pages mark it in the document, also inside `tenant.hc-window`.
// A look is what it is in Herdr: the window has the focus and the agent is drawn in it.

import { type Held, useAction } from "@earendil-works/pi-roam/v1/web";
import { useEffect, useEffectEvent, useRef } from "react";
import { useAgents, useOwner } from "./hold.ts";
import type { HcAgents, Unseen } from "./own.ts";

/** How often the window is looked through while an agent in it could need it. */
const LOOK_MS = 500;

/** How long after a look that did not get to hc the same one is tried again. */
const AGAIN_MS = 5_000;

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
	const told = useRef(new Map<string, number>());
	const look = useEffectEvent(() => {
		for (const { address, turn } of newLooks(unseen, told.current))
			void overlap((ctx) => held.plain.looked({ address, turn }, ctx)).then(({ kind }) => {
				if (kind === "done") return;
				setTimeout(() => {
					if (told.current.get(address) === turn) told.current.delete(address);
				}, AGAIN_MS);
			});
	});
	useEffect(() => {
		const timer = setInterval(look, LOOK_MS);
		return () => clearInterval(timer);
	}, []);
	return null;
}

/** The agents of `unseen` in sight whose turn is not in `told`; keeps `told` to what is in sight. */
export function newLooks(unseen: readonly Unseen[], told: Map<string, number>): readonly Unseen[] {
	if (unseen.length === 0 && told.size === 0) return [];
	const inSight = agentsInSight();
	for (const address of told.keys()) if (!inSight.has(address)) told.delete(address);
	const looks = unseen.filter(({ address, turn }) => inSight.has(address) && told.get(address) !== turn);
	for (const { address, turn } of looks) told.set(address, turn);
	return looks;
}

/** The addresses of the terminals and chats that a person has in front of them; none in a window without the focus. */
export function agentsInSight(): ReadonlySet<string> {
	const inSight = new Set<string>();
	if (document.visibilityState !== "visible" || !document.hasFocus()) return inSight;
	// `tenant.hc-terminal` and `tenant.hc-chat` set these marks. Both also say whether what they show is that agent now.
	for (const page of document.querySelectorAll<HTMLElement>("[data-hc-terminal], [data-hc-thread]")) {
		const { hcTerminal, hcTerminalState, hcThread } = page.dataset;
		const current =
			hcTerminal === undefined ? page.querySelector("[data-hc-current]") !== null : hcTerminalState === "live";
		const address = hcTerminal ?? hcThread;
		if (address !== undefined && current && isDrawn(page)) inSight.add(address);
	}
	return inSight;
}

/** Whether a part of `element` is in the window. */
function isDrawn(element: HTMLElement): boolean {
	const { top, bottom, left, right } = element.getBoundingClientRect();
	const inside = bottom > 0 && right > 0 && top < window.innerHeight && left < window.innerWidth;
	return inside && bottom > top && right > left && element.checkVisibility();
}
