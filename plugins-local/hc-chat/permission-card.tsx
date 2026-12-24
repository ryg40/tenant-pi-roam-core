// A permission that waits. In the core edition only the terminal answers it, so the card has its summary and no more.

import type { Request } from "./own.ts";

/** The part of the card of `request` between its summary and what came of the answer: nothing. */
export function PermissionCard(_: {
	readonly request: Request;
	readonly open: boolean;
	readonly disabled: boolean;
	readonly onDecide: (decision: string) => void;
}) {
	return null;
}
