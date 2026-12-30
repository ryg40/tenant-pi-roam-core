// The one Jira of the server: the one that the file names now, with its gate and with what is kept of it for the settings.

import {
	BACKGROUND_CONTEXT,
	type Context,
	type Host,
	type PiRoamPrincipal,
	reportError,
} from "@earendil-works/pi-roam/v1";
import { DONE_DAYS, placeOf, type Settings, setupOf } from "./config.ts";
import { DemoJira } from "./demo.ts";
import { InteractionStore } from "./interaction-store.ts";
import { type Interaction, Interactions } from "./interactions.ts";
import { RestJira } from "./jira.ts";
import { Kept, SHARED_MS } from "./kept.ts";
import type { JiraField, Status } from "./own.ts";
import { ProjectStore } from "./project-store.ts";
import type { Gate, ProjectSeen } from "./source.ts";

/** What ends a read for the call `ctx`. */
export const signalOf = (ctx: Context) => ctx.abortSignal ?? AbortSignal.timeout(SHARED_MS);

/** The Jira of the settings. */
export type JiraNow = {
	readonly settings: Settings;
	/** The only way to it, so that each thing that somebody asks for counts. */
	readonly interactions: Interactions;
	/** Its address, which the page and the contract name. */
	readonly site: string;
	/** What its rows in the table have. */
	readonly place: string;
	/** Whether a project is ticked at this moment. */
	readonly allows: Gate;
	/** Kept 10 minutes. `isFresh`: read them again now. */
	projects(isFresh: boolean): Promise<readonly ProjectSeen[]>;
	openFields(project: string, isFresh: boolean): Promise<readonly Pick<JiraField, "id" | "name" | "kind">[]>;
	goals(project: string, isFresh: boolean): Promise<readonly Status[]>;
};

/** Gives the Jira of `settings`; `undefined`: they name none that can be used. */
export type JiraOf = (
	settings: Settings | "unreadable",
	host: Pick<Host<PiRoamPrincipal>, "root">,
) => JiraNow | undefined;

/** One Jira for all objects: the demo keeps its tickets in it, and a real one its count of open requests. */
export function oneJira(): JiraOf {
	let made: JiraNow | undefined;
	return (settings, host) => {
		if (settings === "unreadable" || made?.settings === settings) return settings === "unreadable" ? undefined : made;
		const setup = setupOf(settings);
		const place = placeOf(settings);
		if (setup.kind !== "ready" || settings.jira === undefined || place === undefined) return undefined;
		made = jiraAt(settings, settings.jira, { site: setup.site, place }, host);
		return made;
	};
}

function jiraAt(
	settings: Settings,
	jira: NonNullable<Settings["jira"]>,
	{ site, place }: Pick<JiraNow, "site" | "place">,
	host: Pick<Host<PiRoamPrincipal>, "root">,
): JiraNow {
	// As the server: the Jira is there longer than each object that asks for it.
	const allows: Gate = (id) =>
		host.root(async (ctx) => (await ctx.get(ProjectStore, {})).allowed({ place, id }, ctx), BACKGROUND_CONTEXT);
	const { doneDays = DONE_DAYS } = settings;
	const record = (one: Interaction) =>
		host.root(async (ctx) => (await ctx.get(InteractionStore, {})).add(one, ctx), BACKGROUND_CONTEXT);
	const interactions =
		jira.way === "demo"
			? new Interactions(new DemoJira(allows))
			: new Interactions(new RestJira(jira, { doneDays }, allows), record);
	if (jira.way !== "demo")
		host
			.root(async (ctx) => (await ctx.get(InteractionStore, {})).begin(ctx), BACKGROUND_CONTEXT)
			.catch((error) => reportError("jira-board: the count did not begin", error, BACKGROUND_CONTEXT));
	const signal = () => AbortSignal.timeout(SHARED_MS);
	const projects = new Kept<readonly ProjectSeen[]>();
	const openFields = new Kept<readonly Pick<JiraField, "id" | "name" | "kind">[]>();
	const goals = new Kept<readonly Status[]>();
	const readProjects = async () => {
		const seen = await interactions.uncounted((source) => source.projects(signal()));
		const names = seen.map(({ id, key, name }) => ({ id, key, name }));
		await host.root(
			async (ctx) => (await ctx.get(ProjectStore, {})).rename({ place, projects: names }, ctx),
			BACKGROUND_CONTEXT,
		);
		return seen;
	};
	return {
		...{ settings, interactions, site, place, allows },
		projects: (isFresh) => projects.read("", isFresh, readProjects),
		openFields: (id, isFresh) =>
			openFields.read(id, isFresh, () => interactions.uncounted((source) => source.openFields(id, signal()))),
		goals: (id, isFresh) =>
			goals.read(id, isFresh, () => interactions.uncounted((source) => source.goals(id, signal()))),
	};
}
