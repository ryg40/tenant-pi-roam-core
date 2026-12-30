// A Pi with this plugin, its configuration, the stand-in for the Jira board and an owner's page.

import { cp, mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import {
	type Ctx,
	constant,
	BACKGROUND_CONTEXT as context,
	defineFacet,
	type FacetHost,
	type PiRoamPrincipal,
	until,
} from "@earendil-works/pi-roam/v1";
import {
	owner,
	type PagePerson,
	TEST_MODEL_PROVIDER,
	type TestServer,
	testServer,
	within,
} from "@earendil-works/pi-roam/v1/testing";
import { Desk, type Draft, type DraftId, type Lacks } from "../own.ts";
import { type Initiative, TravelrWork } from "../travelr.ts";
import { SITE, type StandInBoard } from "./stand-in-board.ts";
import type { StandInPlaces } from "./stand-in-places.ts";

const ROOT = fileURLToPath(new URL("../", import.meta.url));

/** The repository of the stand-in for the tracker. */
export const REPOSITORY = "git.example.com/acme/shop";

/** What a test does with the desk. */
export type Page = {
	readonly desk: Awaited<ReturnType<typeof deskOf>>;
	readonly ctx: Ctx<PiRoamPrincipal>;
	/** Makes one draft of each issue for `type` of the project DEMO, and answers them in that order. */
	readonly drafts: (type: string, ...numbers: readonly number[]) => Promise<[Draft, ...Draft[]]>;
	/** The draft once `test` holds. */
	readonly draft: (id: DraftId, what: string, test: (draft: Draft) => boolean) => Promise<Draft>;
	/** Presses "Make this ticket" for the draft as it is now. */
	readonly submit: (id: DraftId) => Promise<Lacks>;
};

/** Copies the source of this plugin to `to`, without its tests and packages: a server loads no plugin that has those. */
export const copyPlugin = (to: string) =>
	cp(ROOT, to, { recursive: true, filter: (from) => !/\/(?:node_modules|test)$/.test(from) });

/** The work of Travelr. `read`: ends when a hold of it gets the work; without it that is at once. */
type Travelr = { readonly initiatives: readonly Initiative[]; readonly read?: (() => Promise<void>) | undefined };

/**
 * A Pi whose plugin has `settings`. `prepare` may change the copy of the plugin before the start. `travelr`: the work of
 * Travelr, and `places`: the repositories of the computer; without them the Pi has no plugin that serves this.
 */
export async function world(
	settings: object,
	board: StandInBoard,
	prepare: (plugin: string) => Promise<void> = async () => {},
	travelr?: Travelr,
	places?: StandInPlaces,
) {
	const folder = await mkdtemp(join(tmpdir(), "issues-to-jira-"));
	const admin = { folder: join(folder, "admin") };
	await mkdir(admin.folder);
	const plugin = join(folder, "issues-to-jira");
	await copyPlugin(plugin);
	await prepare(plugin);
	// The plugin that this one requires. What it serves comes from the process of the test.
	const required = join(folder, "jira-board");
	await mkdir(required);
	await writeFile(join(required, "plugin.json"), JSON.stringify(REQUIRED));
	await writeFile(join(required, "server.ts"), EMPTY_FACET);
	await writeFile(join(admin.folder, "tenant.issues-to-jira.json"), JSON.stringify(settings));
	const server: TestServer = await testServer(
		{
			plugins: [plugin, required, TEST_MODEL_PROVIDER],
			facets: [
				{ name: "stand-in-board", facet: board.facet },
				...(travelr === undefined ? [] : [{ name: "stand-in-travelr", facet: standInTravelr(travelr) }]),
				...(places === undefined ? [] : [{ name: "stand-in-places", facet: places.facet }]),
			],
			...{ bases: "installed", admin },
		},
		context,
	);
	const boss: PagePerson = await owner(server, context);
	return {
		...{ server, boss, folder, plugin },
		asOwner: <T>(body: (page: Page) => Promise<T>) => asOwner(server, boss, body),
		close: async () => {
			await server.close(context);
			await rm(folder, { recursive: true, force: true });
		},
	};
}

const standInTravelr = ({ initiatives, read }: Travelr) =>
	defineFacet((host: FacetHost<PiRoamPrincipal>) =>
		host.serve(TravelrWork, (_params, self) => {
			const work = self.writable<Initiative[] | null>(read === undefined ? [...initiatives] : null);
			if (read !== undefined)
				self.onLive(async () => {
					await read();
					work.set([...initiatives]);
				});
			return { initiatives: self.derive([work], ([now]) => now), oldSince: constant(null) };
		}),
	);

const REQUIRED = { name: "tenant.jira-board", version: "0.0.0", title: "Jira board", description: "A stand-in" };
const EMPTY_FACET = `import { defineFacet } from "@earendil-works/pi-roam/v1";\n\nexport default defineFacet(() => {});\n`;

/** Runs `body` on a page of `boss` at `server`. */
export const asOwner = <T>(server: TestServer, boss: PagePerson, body: (page: Page) => Promise<T>) =>
	server.host.root(async (ctx) => body(await pageOf(ctx)), context, { principal: boss });

/** A store that does not open keeps the desk waiting for ever. */
const deskOf = (ctx: Ctx<PiRoamPrincipal>) => ctx.get(Desk, {}, { readyTimeout: 10_000 });

async function pageOf(ctx: Ctx<PiRoamPrincipal>): Promise<Page> {
	const desk = await deskOf(ctx);
	const draft: Page["draft"] = async (id, what, test) => {
		const has = (rows: readonly Draft[]) => rows.find((one) => one.id === id && test(one));
		return has((await until(desk.drafts, ({ rows }) => has(rows) !== undefined, within(what, ctx))).rows)!;
	};
	return {
		desk,
		ctx,
		draft,
		drafts: async (type, ...numbers) => {
			const issues = numbers.map((number) => ({ id: crypto.randomUUID() as DraftId, number }));
			await desk.make({ repository: REPOSITORY, project: "DEMO", type, issues }, ctx);
			const [first, ...others] = await Promise.all(issues.map(({ id }) => draft(id, "the new draft", () => true)));
			return [first!, ...others];
		},
		submit: async (id) => {
			const { version } = await draft(id, "the draft", () => true);
			return desk.submit({ site: SITE, id, version }, ctx);
		},
	};
}
