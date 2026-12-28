// The page: the terminal that the address names, or the picker without one.

import { type AppProps, ErrorLine, NotAvailable, useLinks, useMe } from "@earendil-works/pi-roam/v1/web";
import { useLayoutEffect } from "react";
import { useTerminals } from "./hold.ts";
import { kept } from "./kept.ts";
import { Picker } from "./picker.tsx";
import { TerminalView } from "./terminal-view.tsx";

/** Where a thing that is opened inside this app goes: to its own page. */
const DEFAULTS = { kind: "default" } as const;

/** The page. */
export function TerminalPage({ focus, route }: AppProps<string | undefined>) {
	const links = useLinks();
	const me = useMe();
	const hold = useTerminals();
	const denied = me?.kind === "person" && !me.owner;
	useLayoutEffect(() => {
		if (focus !== null) links.replace(focus, DEFAULTS);
	}, [focus, links]);
	useLayoutEffect(() => {
		if (denied || hold.kind === "unavailable" || route.value === undefined) kept.clear();
	}, [denied, hold.kind, route.value]);
	if (focus !== null) return null;
	if (denied) return <NotAvailable />;
	switch (hold.kind) {
		case "loading":
			return null;
		case "unavailable":
			return <NotAvailable />;
		case "failed":
			return <ErrorLine text={hold.error} />;
		case "ready":
			return route.value === undefined ? (
				<Picker terminals={hold.held.plain} />
			) : (
				<TerminalView address={route.value} key={route.value} terminals={hold.held.plain} />
			);
	}
}
