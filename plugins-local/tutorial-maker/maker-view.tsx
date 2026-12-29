// The page: who may see it, and the list of the projects or the open one.

import { type AppProps, ErrorLine, type Hold, NotAvailable, useLinks, useMe } from "@earendil-works/pi-roam/v1/web";
import { type ReactNode, useLayoutEffect } from "react";
import { useOwner, useProject, useProjects } from "./hold.ts";
import { ProjectDesk } from "./project-desk.tsx";
import { ProjectList } from "./project-list.tsx";

/** Where a thing that is opened inside this app goes: to its own page. */
const DEFAULTS = { kind: "default" } as const;

/** The page. */
export function MakerView({ focus, route }: AppProps<string | undefined>) {
	const links = useLinks();
	const me = useMe();
	const owner = useOwner();
	useLayoutEffect(() => {
		if (focus !== null) links.replace(focus, DEFAULTS);
	}, [focus, links]);
	if (focus !== null || me === undefined) return null;
	if (!owner) return <NotAvailable />;
	return route.value === undefined ? <List onOpen={route.go} /> : <Open key={route.value} name={route.value} />;
}

function List({ onOpen }: { readonly onOpen: (name: string) => void }) {
	return whenReady(useProjects(), (held) => <ProjectList held={held} onOpen={onOpen} />);
}

function Open({ name }: { readonly name: string }) {
	return whenReady(useProject(name), (held) => <ProjectDesk held={held} name={name} />);
}

function whenReady<T>(
	hold: { readonly kind: "ready"; readonly held: T } | Exclude<Hold<never>, { readonly kind: "ready" }>,
	ready: (held: T) => ReactNode,
): ReactNode {
	switch (hold.kind) {
		case "loading":
			return null;
		case "unavailable":
			return <NotAvailable />;
		case "failed":
			return <ErrorLine text={hold.error} />;
		case "ready":
			return ready(hold.held);
	}
}
