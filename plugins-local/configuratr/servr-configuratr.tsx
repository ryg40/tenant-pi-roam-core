// Mounts servr's compiled Configuratr page (`servr-ui/`) inside a shadow root and keeps it synced with Pi Roam's holds.

import { type Held, useAction } from "@earendil-works/pi-roam/v1/web";
import * as marked from "marked";
import { useEffect, useEffectEvent, useLayoutEffect, useRef } from "react";
import type { Accounts, AgentSetup, Failure, KitModules, KnownList, Modules, Setup } from "./own.ts";
import { type Calls, Desk, extraOf, inventoryOf, isDefiniteSaveRefusal, type ReadOf } from "./servr-desk.ts";
import { mountConfiguratr } from "./servr-ui/configuratr-ui.js";
import styles from "./setup-view.module.css";

/** Input types that take no typed text: plain keys on them belong to shortcuts, not the input. */
const NO_TEXT_INPUTS: ReadonlySet<string> = new Set([
	"button",
	"checkbox",
	"color",
	"file",
	"image",
	"radio",
	"range",
	"reset",
	"submit",
]);

const FUNCTION_KEY = /^F([1-9]|1[0-2])$/;
const OFFLINE_ERROR = "No connection to Pi.";

function isShadowFieldKey(event: KeyboardEvent): boolean {
	if (event.ctrlKey || event.metaKey || event.altKey || event.key === "Escape" || FUNCTION_KEY.test(event.key))
		return false;
	const target = event.composedPath()[0];
	if (!(target instanceof HTMLElement)) return false;
	if (target.tagName === "TEXTAREA" || target.tagName === "SELECT") return true;
	return target.tagName === "INPUT" && !NO_TEXT_INPUTS.has(target.getAttribute("type") ?? "text");
}

/** The Configuratr matrix page, hosted in a shadow root. */
export function ServrConfiguratr({
	held,
	modulesHeld,
	locked = false,
	setup,
	setupAt,
	setupFailure,
	accounts,
	modules,
	modulesAt = null,
	known,
	initialSection,
}: {
	readonly held: Held<typeof AgentSetup, readonly ["read", "readAt", "accounts"]> | null;
	readonly modulesHeld?: Held<typeof KitModules, readonly ["read", "readAt", "known"]> | null;
	readonly locked?: boolean;
	readonly setup: Setup;
	readonly setupAt: number;
	readonly setupFailure: Failure | null;
	readonly accounts: ReadOf<readonly Accounts[]>;
	readonly modules: ReadOf<Modules>;
	readonly modulesAt?: number | null;
	readonly known: readonly KnownList[];
	readonly initialSection: string | null;
}) {
	const box = useRef<HTMLDivElement>(null);
	const { overlap } = useAction(held ?? undefined);
	const modulesAction = useAction(modulesHeld ?? undefined);

	const calls: Calls = {
		refresh: () =>
			held === null
				? Promise.resolve({ kind: "failed", error: OFFLINE_ERROR })
				: overlap((ctx) => held.plain.refresh(ctx)),
		refreshModules: async () => {
			if (modulesHeld != null) await modulesAction.overlap((ctx) => modulesHeld.plain.refresh(ctx));
		},
		explanation: (id) =>
			held === null
				? Promise.resolve({ kind: "failed", error: OFFLINE_ERROR })
				: overlap((ctx) => held.plain.explanation({ id }, ctx)),
		review: (change) =>
			held === null
				? Promise.resolve({ kind: "failed", error: OFFLINE_ERROR })
				: overlap((ctx) => held.plain.review(change, ctx)),
		copies: (file) =>
			held === null
				? Promise.resolve({ kind: "failed", error: OFFLINE_ERROR })
				: overlap((ctx) => held.plain.copies({ file }, ctx)),
		save: async (ticket) => {
			if (held === null) return { kind: "failed", refused: false, error: OFFLINE_ERROR };
			let refused = false;
			const result = await overlap((ctx) =>
				held.plain.save({ ticket }, ctx).catch((error: unknown) => {
					refused = isDefiniteSaveRefusal(error);
					throw error;
				}),
			);
			return result.kind === "done" ? result : { kind: "failed", refused, error: result.error };
		},
	};
	const newest = useRef(calls);
	const mounted = useRef<{ readonly desk: Desk; readonly drawn: ReturnType<typeof mountConfiguratr> }>(undefined);

	const draw = useEffectEvent((root: ShadowRoot) => {
		const desk = new Desk(() => newest.current, setup, setupAt, accounts, modules, modulesAt, known);
		const first = inventoryOf(setup, setupAt, modules, modulesAt, known);
		const extra = extraOf(setup, accounts, modules);
		return { desk, drawn: mountConfiguratr(root, desk, first, extra, initialSection, marked) };
	});

	useLayoutEffect(() => {
		newest.current = calls;
	});

	useLayoutEffect(() => {
		if (locked || held === null) mounted.current?.desk.disconnected();
	}, [locked, held]);

	// Skip `drawn.update` on renders caused only by `useAction` pending state, or derived sheet props churn.
	useLayoutEffect(() => {
		if (mounted.current !== undefined) {
			const { inventory, extra, goodRead } = mounted.current.desk.show(
				setup,
				setupAt,
				setupFailure,
				accounts,
				modules,
				modulesAt,
				known,
			);
			mounted.current.drawn.update(inventory, extra, goodRead);
		}
	}, [setup, setupAt, setupFailure, accounts, modules, modulesAt, known]);

	// Only remount when the shadow container changes; live updates flow through `update()`.
	useEffect(() => {
		const host = box.current;
		if (host === null) return;
		const root = host.shadowRoot ?? host.attachShadow({ mode: "open" });
		// Pi's window key dispatcher reads `document.activeElement`, which stops at the shadow host, so plain keys typed
		// in Configuratr inputs or selects would otherwise start Pi shortcuts.
		const onKeyDown = (event: Event) => {
			if (isShadowFieldKey(event as KeyboardEvent)) event.stopPropagation();
		};
		root.addEventListener("keydown", onKeyDown);
		const drawn = draw(root);
		mounted.current = drawn;
		return () => {
			mounted.current = undefined;
			root.removeEventListener("keydown", onKeyDown);
			drawn.desk.dispose();
			drawn.drawn.unmount();
		};
	}, []);

	// Reveal legacy route sections (`~settings`, `~roles`, ...) when the route changes while mounted.
	useEffect(() => {
		if (initialSection !== null) mounted.current?.drawn.reveal(initialSection);
	}, [initialSection]);

	return <div className={styles.servr} data-configuratr-ui="" inert={locked || held === null} ref={box} />;
}
