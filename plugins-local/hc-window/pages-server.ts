// The server side of the order of the pages: it follows the config file, tells each open page of an owner what the file
// says, and writes one save after the other.

import { contribute, type FacetHost, method, type PiRoamPrincipal } from "@earendil-works/pi-roam/v1";
import { admitOwner, configFile, ServerRuntime } from "@earendil-works/pi-roam/v1/server";
import { HcWindowPages, PageLists, PagesSaved, SavedPages } from "./page-lists.ts";
import { faultIn, NoSave, REPORTER, savedOf, WindowFile, writeLists } from "./pages-file.ts";
import { hcWindowPlugin } from "./plugin.ts";

/** The file for all pages, so that two saves at the same time are made one after the other. */
const PagesKept = hcWindowPlugin.local("pages-kept", {
	version: 2,
	params: {},
	members: { saved: SavedPages, save: method(PageLists, PagesSaved) },
});

/** Serves the order of the pages to owners. The facet contributes `WindowFile` itself. */
export function servePages(host: FacetHost<PiRoamPrincipal>): void {
	contribute(host, REPORTER, (own) => {
		const file = configFile(own, WindowFile);
		own.on(own.follow(file.attach), ({ value: state }) => {
			file.report({ generation: state.generation, reporter: REPORTER, entries: [] });
		});
	});
	host.serve(PagesKept, (_params, self) => {
		const runtime = self.registry(ServerRuntime);
		const file = self.follow(configFile(self, WindowFile).attach);
		let last: Promise<unknown> = Promise.resolve();
		return {
			saved: self.derive([file], ([state]) => savedOf(state)),
			save: (lists, ctx) => {
				const { config } = runtime.value;
				/** What Pi says against the file as it is at this moment. */
				const faultNow = async () => {
					await config.reconcile(ctx);
					return faultIn((config.state(WindowFile)?.problems ?? []).filter(({ layer }) => layer === "pi"));
				};
				const save = async (): Promise<PagesSaved> => {
					// The new file is Pi's own, so a save would make Pi take a text that it refuses now.
					const before = await faultNow();
					if (before !== undefined) throw new NoSave("fault", before);
					if (savedOf(file.value).fixed) throw new NoSave("fixed", "");
					// Pi names the place of a file in its report, also of one that is not there yet.
					const report = (await config.reports(ctx)).find(({ name }) => name === WindowFile.name);
					const path = report?.layers.find(({ layer }) => layer === "pi")?.looked[0];
					if (path === undefined) throw new NoSave("unwritable", WindowFile.name);
					await writeLists(path, lists);
					// Not left to the watcher: the answer comes when every page can have the new order.
					const after = await faultNow();
					if (after !== undefined) throw new NoSave("unread", after);
					return { kind: "saved" };
				};
				const done = last.then(save).catch((error: unknown): PagesSaved => {
					if (error instanceof NoSave) return { kind: "refused", why: error.why, detail: error.detail };
					throw error;
				});
				last = done.catch(() => {});
				return done;
			},
		};
	});
	host.serve(
		HcWindowPages,
		(_params, _principal, _admitted, self) => {
			const kept = self.get(PagesKept, {});
			return { saved: kept.saved, save: (lists, ctx) => kept.save(lists, ctx) };
		},
		{ admit: admitOwner },
	);
}
