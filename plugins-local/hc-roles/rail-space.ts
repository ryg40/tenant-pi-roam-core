// What the parts in the rail of `tenant.hc-window` know of their space: nothing for a person who is not an owner, and
// one short line while the space is not known now.

import { checkValue } from "@earendil-works/pi-roam/v1";
import { useHeld, useMessages } from "@earendil-works/pi-roam/v1/web";
import { type HeldNext, READ, useOnline, useOwner } from "./hold.ts";
import { messages } from "./messages.ts";
import { HcNext, HcRoles, type Space, SpaceId } from "./own.ts";

/** The space of a part. */
export type RailSpace =
	| { readonly kind: "hidden" }
	| { readonly kind: "said"; readonly text: string; readonly failed: boolean }
	| { readonly kind: "ready"; readonly next: HeldNext; readonly space: Space };

/** The space `id` with its preview. */
export function useRailSpace(id: string): RailSpace {
	const owner = useOwner();
	const online = useOnline();
	const { t } = useMessages(messages);
	// The id is of another plugin: one of another form would only be refused.
	const params = owner && checkValue(SpaceId, id) === undefined ? { space: id } : undefined;
	const spaces = useHeld(HcRoles, params === undefined ? undefined : {}, READ.board);
	const board = spaces.kind === "ready" ? spaces.held.data.board : undefined;
	const space = board?.kind === "live" ? board.spaces.find((one) => one.id === id) : undefined;
	// A space that is not there has no preview.
	const next = useHeld(HcNext, space === undefined ? undefined : params, READ.next);
	if (params === undefined) return { kind: "hidden" };
	const said = (text: string, failed = false) => ({ kind: "said", text, failed }) as const;
	if (!online) return said(t("pageOffline"));
	for (const one of [spaces, next]) {
		if (one.kind === "failed") return said(one.error, true);
		if (one.kind === "unavailable") return { kind: "hidden" };
	}
	if (board === undefined || board.kind === "reading") return said(t("reading"));
	if (board.kind === "lost") return said(t("lost"), true);
	if (space === undefined) return said(t("gone"));
	return next.kind === "ready" ? { kind: "ready", next: next.held, space } : said(t("reading"));
}
