// The seam between the desk core and question sources (`dialogs.ts`, `reports.ts`, and test sources).

import type { Ctx, JsonValue } from "@earendil-works/pi-roam/v1";
import type { Answer, Ended, PressBy, RefusedWhy, SourceQuestion, Words } from "./wire.ts";

export type SourceTimeouts = { readonly prepareMs: number; readonly sendMs: number; readonly lookMs: number };
export type SourceSnapshot = {
	readonly ready: boolean;
	readonly open: readonly SourceQuestion[];
	readonly ended: readonly Ended[];
	readonly noHc?: boolean;
};
export type LookTarget = { readonly q: string; readonly address: string; readonly lookup: JsonValue };
export type NotNowWhy = "waits" | "not_live";
export type Prepared =
	| { readonly kind: "ready" }
	| { readonly kind: "not_now"; readonly why: NotNowWhy }
	| { readonly kind: "refused"; readonly why: RefusedWhy };
export type Sent =
	| { readonly kind: "taken"; readonly answer: readonly Words[]; readonly by: PressBy }
	| { readonly kind: "not_now"; readonly why: NotNowWhy }
	| { readonly kind: "refused"; readonly why: RefusedWhy }
	| { readonly kind: "unknown" };
export type Looked =
	| { readonly kind: "open"; readonly q: string }
	| { readonly kind: "answered"; readonly answer: readonly Words[]; readonly by: PressBy }
	| { readonly kind: "gone" | "unknown" };
export type OpenPress = { readonly q: string; readonly address: string; readonly sent: boolean };

/** Question source contract: only the source of a press row is asked for that row. */
export interface Source {
	readonly name: string;
	readonly timeouts: SourceTimeouts;
	follow(told: (now: SourceSnapshot) => void, ctx: Ctx): Promise<void>;
	prepare(question: SourceQuestion, answers: readonly Answer[], ctx: Ctx): Promise<Prepared>;
	send(question: SourceQuestion, answers: readonly Answer[], version: string, ctx: Ctx): Promise<Sent>;
	look(target: LookTarget, ctx: Ctx): Promise<Looked>;
	stored?(qs: readonly string[]): void;
	presses?(open: readonly OpenPress[]): void;
}
