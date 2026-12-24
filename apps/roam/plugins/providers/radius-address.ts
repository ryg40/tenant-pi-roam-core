// Fork: this build does not contact Radius (docs/branches.md, "Radius"), also not by an address that a person gives now
// or gave before an update. Every place of this plugin that takes an address, or reads a stored one, asks here.

/** Whether `address` is at Radius or a gateway of it. The rule of packages/ai/src/utils/radius-address.ts. */
export function atRadius(address: unknown): boolean {
	return typeof address === "string" && /^(.+\.)?radius\.pi\.dev\.?$/.test(URL.parse(address)?.hostname ?? "");
}

/** Whether provider entry `entry` (pi's) or one of its models has an address at Radius. */
export function hasRadiusAddress(entry: { readonly baseUrl?: unknown; readonly models?: unknown }): boolean {
	const models: readonly unknown[] = Array.isArray(entry.models) ? entry.models : [];
	return [entry, ...models].some((each) => atRadius((each as { readonly baseUrl?: unknown } | null)?.baseUrl));
}
