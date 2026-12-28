// Module declarations for virtual `walkr:*` esbuild specifiers used by `walkr-ui/src/boot.ts`.

declare module "walkr:compare.js" {
	import type { CompareShell, createCompareFlow } from "./compare-flow.ts";
	import type { createDraftManager } from "./drafts.ts";
	import type { PendingStore } from "./pending.ts";
	import type { PlaceSync } from "./place.ts";
	import type { PersonStore } from "./store.ts";
	import type { WalkrShown } from "./types.ts";

	export type WalkrRoamBridge = {
		readonly store: PersonStore;
		readonly pending: PendingStore;
		readonly drafts: ReturnType<typeof createDraftManager>;
		readonly place: PlaceSync;
		readonly createCompareFlow: (shell: CompareShell) => ReturnType<typeof createCompareFlow>;
	};

	export type BootCompareOptions = {
		readonly fetch: (
			url: string,
			options?: { readonly method?: string; readonly body?: unknown; readonly retry?: boolean },
		) => Promise<{ readonly ok: boolean; readonly status: number; readonly json: () => Promise<unknown> }>;
		readonly refreshMs: number;
		readonly feedbackModule: string;
		readonly previewModule: string;
		readonly roam: WalkrRoamBridge;
	};

	export type BootedCompare = {
		readonly ready: Promise<void>;
		readonly load: () => Promise<void>;
		readonly touchDraft: () => void;
		readonly applyPlace: (place: WalkrShown) => void;
		readonly close: () => void;
	};

	export function bootCompare(win: Window, options: BootCompareOptions): BootedCompare;
}

declare module "walkr:theme.js" {
	export const THEME_KEY: string;
	export function normalizeTheme(value: string | null | undefined): string;
}
