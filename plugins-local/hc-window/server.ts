// The server side: one follower of the local core for the plugin's life, and what it sees for owners; and the Git facts
// of the spaces, only while a page shows the rail; and the order of the pages (`pages-server.ts`).

import {
	arr,
	defineFacet,
	type FacetHost,
	method,
	obj,
	type PiRoamPrincipal,
	sleep,
	str,
	until,
} from "@earendil-works/pi-roam/v1";
import { admitOwner, ConfigFiles } from "@earendil-works/pi-roam/v1/server";
import { corePath } from "./core-link.ts";
import { CoreStart } from "./core-start.ts";
import { followCore } from "./follow.ts";
import { Layouts } from "./layouts.ts";
import { Arranged, CoreState, HcCore, HcWindow, HcWindowGit, Order, Overview, SpaceGit, StartBy } from "./own.ts";
import { WindowFile } from "./pages-file.ts";
import { servePages } from "./pages-server.ts";
import { hcWindowPlugin } from "./plugin.ts";
import { type Resting, readGit } from "./space-git.ts";

/**
 * The view, kept while the plugin runs and not only while a page shows it: the end of a work counts as news only to
 * who saw it going on (`seenAfter`), and a new terminal gets its pane also when nobody looks (`Layouts`).
 */
const Followed = hcWindowPlugin.local("followed", {
	version: 1,
	params: {},
	members: {
		overview: Overview,
		arrange: method(Order, Arranged),
		core: CoreState,
		startCore: method(obj({ by: StartBy })),
	},
});

/**
 * The Git facts for all pages. It has a param, always the same one: an object without params lives as long as the server,
 * and it would read with no page open.
 */
const ReadGit = hcWindowPlugin.local("read-git", {
	version: 1,
	params: { while: str() },
	members: { git: arr(SpaceGit) },
});

/** The wait between two reads of the Git facts. */
const GIT_MS = 30_000;

const NO_GIT: SpaceGit[] = [];

export default defineFacet((host: FacetHost<PiRoamPrincipal>, facet) => {
	facet.contribute(ConfigFiles, [WindowFile]);
	servePages(host);
	// Not in `ReadGit`, which ends with the last page: the next page would ask a machine that still rests.
	const resting: Resting = new Map();
	host.serve(Followed, (_params, self) => {
		const overview = self.writable<Overview>({ kind: "connecting" });
		const layouts = new Layouts();
		const core = self.writable<CoreState>({ kind: "unknown" });
		const start = new CoreStart((state) => core.set(state));
		const show = (now: Overview) => {
			overview.set(now);
			start.saw(now);
		};
		self.onLive((ctx) => followCore(corePath, show, layouts, ctx, (ms) => start.pause(ms, ctx)));
		return {
			overview: self.derive([overview], ([now]) => now),
			arrange: (order) => layouts.arrange(order),
			core: self.derive([core], ([now]) => now),
			startCore: async ({ by }) => {
				void start.start(by);
				return null;
			},
		};
	});
	host.serve(
		HcWindow,
		(_params, _principal, _admitted, self) => {
			const followed = self.get(Followed, {});
			return { overview: followed.overview, arrange: (order, ctx) => followed.arrange(order, ctx) };
		},
		{ admit: admitOwner },
	);
	host.serve(
		HcCore,
		(_params, _principal, _admitted, self) => {
			const followed = self.get(Followed, {});
			return { core: followed.core, start: (order, ctx) => followed.startCore(order, ctx) };
		},
		{ admit: admitOwner },
	);
	host.serve(ReadGit, (_params, self) => {
		const { overview } = self.get(Followed, {});
		const latest = self.writable<SpaceGit[]>(NO_GIT);
		self.onLive(async (ctx) => {
			for (;;) {
				const now = await until(overview, (one) => one.kind === "live", ctx);
				if (now.kind === "live") latest.set(await readGit(corePath(), now, resting, ctx.abortSignal));
				await sleep(GIT_MS, ctx);
			}
		});
		// Without the link nobody knows where the terminals are.
		return { git: self.derive([latest, overview], ([git, now]) => (now.kind === "live" ? git : NO_GIT)) };
	});
	host.serve(
		HcWindowGit,
		(_params, _principal, _admitted, self) => ({ git: self.get(ReadGit, { while: "shown" }).git }),
		{ admit: admitOwner },
	);
});
