// The start app (`StartApp`), what `/` opens in the core edition until an owner picks another: it draws nothing and
// replaces its address, so Back never lands on it. An owner goes where Coding leads (`useCodingPath`) once the first run
// is behind them on this device: its intro ended here, or a model provider reaches new sessions. Everyone else, a new
// Pi's owner, and an owner whose Coding leads nowhere else, goes to the home app.

import { bool, PI_WORKSPACE } from "@earendil-works/pi-roam/v1";
import {
	type AppProps,
	homePath,
	redirect,
	useComponent,
	useMe,
	usePageSlot,
	useWorkspace,
} from "@earendil-works/pi-roam/v1/web";
import { useRoute } from "@earendil-works/pi-roam/v1/web/kit";
import { ModelPicker } from "@earendil-works/pi-roam/v1/web/providers";
import { useEffect, useLayoutEffect } from "react";
import { HomeApp, StartApp } from "./contract.ts";
import { INFO, IntroSeen, useProvidersThere } from "./home-app.tsx";
import { useCodingPath } from "./home-parts.tsx";
import { homeWeb } from "./web-plugin.ts";

const HOME = homePath([], HomeApp);

/** Leads on to the reader's first page (see the file's head). */
export function StartAppView(_props: AppProps) {
	const me = useMe();
	const route = useRoute();
	// The page still draws this app while the address that Back or a move went to loads: that entry is never replaced.
	if (route.kind !== "home" || route.app?.app !== StartApp) return null;
	// Mounted only once the person is known: a `coding` part tells "none" until then.
	if (me === undefined) return null;
	return me.kind === "person" && me.owner ? <OwnerStart /> : <LeadTo path={HOME} />;
}

/** Leads an owner on. */
function OwnerStart() {
	const { path, way } = useCodingPath();
	return (
		<>
			{way}
			{path === undefined ? null : path === null ? <LeadTo path={HOME} /> : <PastFirstRun path={path} />}
		</>
	);
}

/** Whether a model provider was there on an earlier start on this device: the next one asks the server nothing. */
const ProviderSeen = homeWeb.pageSlot("provider-seen", { initial: false, stored: { version: 1, schema: bool() } });

/** Leads to `path`, or to the home app while the first run is ahead. */
function PastFirstRun({ path }: { readonly path: string }) {
	const [introSeen] = usePageSlot(IntroSeen);
	const [providerSeen, setProviderSeen] = usePageSlot(ProviderSeen);
	const isPast = introSeen || providerSeen;
	const providers = usePiProviders(!isPast);
	useEffect(() => {
		if (providers === "some") setProviderSeen(true);
	}, [providers, setProviderSeen]);
	if (!isPast && providers === undefined) return null;
	return <LeadTo path={!isPast && providers === "none" ? HOME : path} />;
}

/** Whether Pi has model providers, asked while `asks`: with none, Home opens with the first run. */
function usePiProviders(asks: boolean): ReturnType<typeof useProvidersThere> {
	const pi = useWorkspace(asks ? PI_WORKSPACE : undefined, INFO);
	// Without the providers plugin Home has no first run.
	const isOn = useComponent(ModelPicker) !== undefined;
	const info = pi.kind === "ready" ? pi.held.data.info : undefined;
	const providers = useProvidersThere(isOn && info?.present === true ? info.workspace : undefined);
	const isUnreadable = !isOn || pi.kind === "unavailable" || pi.kind === "failed" || info?.present === false;
	return asks && isUnreadable ? "unreadable" : providers;
}

/** Replaces the address by `path`; before the browser's next event, so a Back never comes between (see `StartAppView`). */
function LeadTo({ path }: { readonly path: string }) {
	useLayoutEffect(() => redirect(path), [path]);
	return null;
}
