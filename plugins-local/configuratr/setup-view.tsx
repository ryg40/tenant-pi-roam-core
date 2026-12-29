// The page: mounts servr's Configuratr matrix over the plugin's `AgentSetup` and `KitModules` holds, with Pi Roam's
// owner gate, offline notice, loading, failure and stale-read states above it. Keeps the mounted UI alive under an
// `inert` offline banner across short disconnects, and drops server holds while folded in `tenant.hc-window`.

import { Container } from "@earendil-works/elanor-react";
import {
	type AppProps,
	ErrorLine,
	type Hold,
	NotAvailable,
	useAction,
	useHeld,
	useLinks,
	useMe,
	useMessages,
} from "@earendil-works/pi-roam/v1/web";
import { useEffect, useLayoutEffect, useRef } from "react";
import { type Section, SetupApp, useOnline, useShows } from "./hold.ts";
import light from "./light-page.module.css";
import { messages } from "./messages.ts";
import {
	type Accounts,
	AgentSetup,
	type Failure,
	KitModules,
	type KnownList,
	type Modules,
	type Setup,
} from "./own.ts";
import { PopOut } from "./pop-out.tsx";
import { ServrConfiguratr } from "./servr-configuratr.tsx";
import type { ReadOf } from "./servr-desk.ts";
import styles from "./setup-view.module.css";
import { Empty, NotRead, OfflineNotice, ReadingNotice, StaleNotice } from "./states.tsx";

const SETUP_READ = ["read", "readAt", "accounts"] as const;
const MODULES_READ = ["read", "readAt", "known"] as const;
const HELD_PARAMS = {} as const;
const MODULES_STALE_MS = 60_000;
const READING_MODULES: ReadOf<Modules> = { kind: "reading" };
const NO_LISTS: readonly KnownList[] = [];

/** Where a thing that is opened inside this app goes: to its own page. */
const DEFAULTS = { kind: "default" } as const;

const SECTION_ANCHOR: Readonly<Record<Section, string | null>> = {
	matrix: null,
	skills: "skills",
	extensions: "settings",
	roles: "models",
	settings: "settings",
	accounts: "accounts",
	hooks: "hooks",
	modules: "modules",
};

type Snapshot = {
	readonly setup: Setup;
	readonly setupAt: number;
	readonly setupFailure: Failure | null;
	readonly accounts: ReadOf<readonly Accounts[]>;
	readonly modules: ReadOf<Modules>;
	readonly modulesAt: number | null;
	readonly known: readonly KnownList[];
};

/** Latest good snapshot from both holds, keeping `prev` across disconnects, folds, and failed or running first reads. */
function snapshotOf(
	setupHold: Hold<typeof AgentSetup, typeof SETUP_READ>,
	modulesHold: Hold<typeof KitModules, typeof MODULES_READ>,
	prev: Snapshot | null,
): Snapshot | null {
	if (setupHold.kind !== "ready" || setupHold.held.data.read.kind !== "read") return prev;
	const { read, readAt, accounts } = setupHold.held.data;
	const setupAt = readAt ?? 0;
	const modules: ReadOf<Modules> =
		modulesHold.kind === "ready"
			? modulesHold.held.data.read
			: modulesHold.kind !== "failed"
				? READING_MODULES
				: prev?.modules.kind === "failed" &&
						prev.modules.failure.why === "failed" &&
						prev.modules.failure.detail === modulesHold.error
					? prev.modules
					: { kind: "failed", failure: { why: "failed", detail: modulesHold.error } };
	const modulesAt = modulesHold.kind === "ready" ? modulesHold.held.data.readAt : null;
	// Until the first read of a new hold the lists from before stay, so that no dropdown turns into a text field.
	const known = (modulesHold.kind === "ready" ? modulesHold.held.data.known : null) ?? prev?.known ?? NO_LISTS;
	return prev !== null &&
		prev.setup === read.value &&
		prev.setupAt === setupAt &&
		prev.setupFailure === read.failure &&
		prev.accounts === accounts &&
		prev.modules === modules &&
		prev.modulesAt === modulesAt &&
		prev.known === known
		? prev
		: { setup: read.value, setupAt, setupFailure: read.failure, accounts, modules, modulesAt, known };
}

/** The page. */
export function SetupView({ focus, route }: AppProps<Section>) {
	const links = useLinks();
	const me = useMe();
	useLayoutEffect(() => {
		if (focus !== null) links.replace(focus, DEFAULTS);
	}, [focus, links]);
	return (
		<div className={`${light.light} ${styles.ground}`} data-servr-page="">
			{focus !== null || me === undefined ? null : me.kind === "person" && me.owner ? (
				<>
					{/* servr's page has no address for a section. */}
					<PopOut app={SetupApp} path="/configuratr" />
					<SetupLoaded initialSection={SECTION_ANCHOR[route.value]} />
				</>
			) : (
				<NotAvailable />
			)}
		</div>
	);
}

function SetupLoaded({ initialSection }: { readonly initialSection: string | null }) {
	const shows = useShows();
	const setupHold = useHeld(AgentSetup, shows ? HELD_PARAMS : undefined, SETUP_READ);
	const modulesHold = useHeld(KitModules, shows ? HELD_PARAMS : undefined, MODULES_READ);
	const modulesAction = useAction(modulesHold.kind === "ready" ? modulesHold.held : undefined);
	const online = useOnline();
	const { t } = useMessages(messages);
	const last = useRef<Snapshot | null>(null);
	const checkedModules = useRef(false);

	// Ask for modules again when opening a page whose shared modules reading is older than 60 s (or failed).
	useEffect(() => {
		if (!shows || !online) {
			checkedModules.current = false;
			return;
		}
		if (checkedModules.current || modulesHold.kind !== "ready") return;
		const modRead = modulesHold.held.data.read;
		if (modRead.kind === "reading") {
			checkedModules.current = true;
			return;
		}
		checkedModules.current = true;
		const modAt = modulesHold.held.data.readAt;
		if (modRead.kind === "failed" || modAt === null || Date.now() - modAt > MODULES_STALE_MS) {
			void modulesAction.overlap((ctx) => modulesHold.held.plain.refresh(ctx));
		}
	}, [shows, online, modulesHold, modulesAction]);

	const current = snapshotOf(setupHold, modulesHold, last.current);
	useLayoutEffect(() => {
		last.current = current;
	});

	if (setupHold.kind === "unavailable") return <NotAvailable />;
	if (setupHold.kind === "failed" && online) {
		return (
			<Container className={styles.page} data-setup={initialSection ?? "matrix"} data-tenant-page="">
				<div data-semantic="negative" data-tenant-notice="">
					<ErrorLine text={setupHold.error} />
				</div>
			</Container>
		);
	}

	if (current === null) {
		if (!shows) return null;
		return (
			<Container className={styles.page} data-setup={initialSection ?? "matrix"} data-tenant-page="">
				{!online ? (
					<Empty title={t("pageOffline")} />
				) : setupHold.kind === "ready" && setupHold.held.data.read.kind !== "read" ? (
					<NotRead held={setupHold.held} read={setupHold.held.data.read} reading={t("reading")} />
				) : null}
			</Container>
		);
	}

	const setupRead = setupHold.kind === "ready" ? setupHold.held.data.read : null;
	const hasGoodRead = setupRead?.kind === "read";
	const setupFailure =
		setupRead?.kind === "failed" ? setupRead.failure : setupRead?.kind === "read" ? setupRead.failure : null;
	const banner = !online ? (
		<OfflineNotice />
	) : setupHold.kind !== "ready" || setupRead?.kind === "reading" ? (
		<ReadingNotice />
	) : setupFailure !== null ? (
		<StaleNotice at={current.setupAt} failure={setupFailure} held={setupHold.held} />
	) : null;

	return (
		<div className={styles.host} data-setup={initialSection ?? "matrix"}>
			{banner === null ? null : <div className={styles.banner}>{banner}</div>}
			<ServrConfiguratr
				accounts={current.accounts}
				held={setupHold.kind === "ready" ? setupHold.held : null}
				initialSection={initialSection}
				known={current.known}
				locked={!online || !hasGoodRead}
				modules={current.modules}
				modulesAt={current.modulesAt}
				modulesHeld={modulesHold.kind === "ready" ? modulesHold.held : null}
				setup={current.setup}
				setupAt={current.setupAt}
				setupFailure={current.setupFailure}
			/>
		</div>
	);
}
