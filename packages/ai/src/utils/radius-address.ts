// Fork: this build does not contact Radius (docs/branches.md, "Radius"). The one rule for an address there, and the
// checks that ask it. The rule has a copy in apps/roam/plugins/providers/radius-address.ts and in plugins/mcp/own.ts.

/** Whether `address` is at Radius or a gateway of it. */
export function isRadiusAddress(address: unknown): boolean {
	return typeof address === "string" && /^(.+\.)?radius\.pi\.dev\.?$/.test(URL.parse(address)?.hostname ?? "");
}

/** The names of the fields and variables that hold an address or a host. `NO_PROXY` and the like are lists, not one. */
const ENDPOINT = /(url|uri|host|endpoint|domain|gateway|origin)$/i;

/**
 * Whether an endpoint is at Radius: `value` itself, an address or a bare host, or a field of it, at any depth, whose name
 * says that it holds one (`ENDPOINT`). Only the host counts, so no other text is refused. The token of a GitHub Copilot
 * sign-in, `access`, names its endpoint as `proxy-ep=<host>`.
 */
export function hasRadiusEndpoint(value: unknown): boolean {
	if (typeof value === "string") {
		return isRadiusAddress(value.includes("://") ? value : `https://${value.trim()}`);
	}
	if (typeof value !== "object" || value === null) return false;
	return Object.entries(value).some(([key, field]) => {
		if (typeof field !== "string") return hasRadiusEndpoint(field);
		if (key === "access") return hasRadiusEndpoint(field.match(/proxy-ep=([^;]+)/)?.[1]);
		return ENDPOINT.test(key) && hasRadiusEndpoint(field);
	});
}

/** Refuses an endpoint at Radius (`hasRadiusEndpoint`); `what` says in the error where it stands. */
export function refuseRadius(what: string, value: unknown): void {
	if (hasRadiusEndpoint(value)) throw new Error(`Radius is not in this build of Pi, and ${what} has an address there`);
}

const GUARDED = Symbol.for("tenant-pi-roam.no-radius");

interface Dispatcher {
	dispatch(options: { readonly origin?: unknown }, handler: unknown): boolean;
	[GUARDED]?: true;
}

/**
 * The last check, where the requests go out: `fetch` and `WebSocket` of this process, and what is built on them, send
 * nothing to Radius, whatever the address came from. It also sees the target of a redirect and one behind a proxy. Call
 * it at the start of a process, and again after a change of the global dispatcher.
 */
export function guardRadiusRequests(): void {
	// Node makes its dispatcher when it loads undici, and this getter loads it.
	void globalThis.WebSocket;
	for (const version of [1, 2]) {
		const dispatcher = Reflect.get(globalThis, Symbol.for(`undici.globalDispatcher.${version}`)) as
			| Dispatcher
			| undefined;
		if (dispatcher === undefined || dispatcher[GUARDED]) continue;
		const dispatch = dispatcher.dispatch;
		dispatcher.dispatch = function (options, handler) {
			if (isRadiusAddress(String(options.origin))) {
				throw new Error("Radius is not in this build of Pi, so no request goes there");
			}
			return dispatch.call(this, options, handler);
		};
		dispatcher[GUARDED] = true;
	}
}
