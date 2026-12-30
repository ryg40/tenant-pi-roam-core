// Serves the settings page: the projects to tick, the texts of new tickets, and the choices of one project. For owners
// only. Jira is read only while a page has them open.

import type { Context, EpochMs, FacetHost, PiRoamPrincipal, Self } from "@earendil-works/pi-roam/v1";
import { admitOwner, configFile, ServerRuntime } from "@earendil-works/pi-roam/v1/server";
import { JiraBoardFile, placeOf, settingsOf } from "./config.ts";
import { Failure } from "./failure.ts";
import { changedBy, goalOf, rowsOf } from "./fields.ts";
import { type JiraNow, type JiraOf, signalOf } from "./jira-now.ts";
import {
	type JiraField,
	JiraSettings,
	ProjectSettings,
	type ProjectSetupNow,
	type ProjectsNow,
	type Status,
	type Trouble,
} from "./own.ts";
import { ProjectStore, projectsAt } from "./project-store.ts";
import { refusal } from "./refusal.ts";
import type { ProjectSeen, TypeFields } from "./source.ts";
import { TemplateStore } from "./templates.ts";
import { whileSame } from "./while-same.ts";

/** What was read of Jira, before the choices of the person come to it. */
type Read<T> =
	| { readonly kind: "reading" }
	| { readonly kind: "failed"; readonly trouble: Trouble }
	/** `place` and `site`: of the Jira that it was read from. */
	| {
			readonly kind: "read";
			readonly place: string;
			readonly site: string;
			readonly value: T;
			readonly at: EpochMs;
	  };

/** What Jira has for the settings of one project. */
type ProjectRead = {
	readonly project: ProjectSeen;
	readonly types: readonly TypeFields[];
	readonly open: readonly Pick<JiraField, "id" | "name" | "kind">[];
	readonly goals: readonly Status[];
};

/** Serves `JiraSettings` and `ProjectSettings` on `host`. */
export function serveSettings(host: FacetHost<PiRoamPrincipal>, jiraOf: JiraOf): void {
	host.serve(
		JiraSettings,
		(_params, _principal, _admitted, self) => {
			const { now: jira, settings, store, stored } = around(self, jiraOf);
			const templates = self.get(TemplateStore, {});
			const read = self.writable<Read<readonly ProjectSeen[]>>({ kind: "reading" });
			const readAll = async (isFresh: boolean) => {
				const its = jira();
				const next =
					its === undefined
						? NO_JIRA
						: await answered(its, () => its.interactions.read("projects", "", () => its.projects(isFresh)));
				// A slow answer of the Jira of before does not count any more.
				if (jira() !== its) return false;
				read.set(next);
				return next.kind === "read";
			};
			self.onLive((ctx) => whileSame(settings, ctx, async () => void (await readAll(false))));
			return {
				key: self.derive([settings], ([set]) => {
					const way = set === "unreadable" ? undefined : set.jira;
					return way === undefined || way.way === "demo" ? null : way.key.slice(1);
				}),
				projects: self.derive([read, stored], ([one, rows]): ProjectsNow => {
					if (one.kind !== "read") return one;
					const { site } = one;
					const its = projectsAt(rows, one.place);
					const projects = one.value.map(({ id, key, name, style }) => {
						const row = its.find((other) => other.id === id);
						return { site, id, key, name, style, ticked: row?.ticked ?? false, revision: row?.revision ?? 0 };
					});
					return { kind: "projects", projects, at: one.at };
				}),
				templates: self.derive([templates.templates], ([all]) => all),
				again: () => readAll(true),
				seen: async () => {
					jira()?.interactions.seen("projects", "", "page");
					return null;
				},
				tick: async ({ project, on, revision }, ctx) => {
					const its = jira();
					// The page showed the projects of another Jira.
					if (its === undefined || its.site !== project.site) return "changed";
					const one = read.value;
					const seen = one.kind === "read" ? one.value.find(({ id }) => id === project.id) : undefined;
					if (seen === undefined || one.kind !== "read" || one.place !== its.place) return "changed";
					const { id, key, name } = seen;
					return store.tick({ place: its.place, id, key, name, on, revision }, ctx);
				},
				write: (change, ctx) => templates.write(change, ctx),
			};
		},
		{ admit: admitOwner },
	);

	host.serve(
		ProjectSettings,
		({ site, project: id }, _principal, _admitted, self) => {
			const { now: jira, settings, store, stored } = around(self, jiraOf);
			const read = self.writable<Read<ProjectRead>>({ kind: "reading" });
			const readAll = async (isFresh: boolean, ctx: Context) => {
				const its = jira();
				if (its === undefined) return read.set(NO_JIRA);
				if (its.site !== site) return read.set(failed("other-site"));
				const readProject = async (): Promise<ProjectRead> => {
					if (!(await its.allows(id))) throw new Failure("not-ticked");
					const [projects, types, open, goals] = await Promise.all([
						its.projects(false),
						its.interactions.uncounted((source) => source.types(id, signalOf(ctx))),
						its.openFields(id, isFresh),
						its.goals(id, isFresh),
					]);
					const project = projects.find((one) => one.id === id);
					if (project === undefined) throw new Failure("gone");
					return { project, types, open, goals };
				};
				const next = await answered(its, readProject);
				if (jira() === its) read.set(next);
			};
			// The row of now, for the page and for a change of it.
			const row = self.derive(
				[settings, stored],
				([set, rows]) => projectsAt(rows, placeOf(set)).find((one) => one.id === id) ?? null,
			);
			const isTicked = self.derive([row], ([one]) => one?.ticked ?? false);
			// Two things to begin anew for: another file, as with a repaired key, and a tick that comes or goes.
			const reason = self.derive([settings, isTicked], ([set, ticked]) => ({ set, ticked }));
			self.onLive((ctx) => whileSame(reason, ctx, (_reason, during) => readAll(false, during)));
			return {
				now: self.derive([read, row], ([one, its]): ProjectSetupNow => {
					if (one.kind !== "read") return one;
					if (its === null || !its.ticked) return failed("not-ticked");
					if (its.place !== one.place) return { kind: "reading" };
					const { project, types, open, goals } = one.value;
					return {
						kind: "setup",
						setup: {
							project: { site, ...project, ticked: true, revision: its.revision },
							types: types.map(({ type }) => type),
							fields: rowsOf(types, open, its.choices),
							goals: [...goals],
							goal: goalOf(goals, its.choices),
						},
					};
				}),
				again: async (ctx) => {
					await readAll(true, ctx);
					return null;
				},
				seen: async () => {
					jira()?.interactions.seen("person", `of ${id}`, "page");
					return null;
				},
				change: async ({ revision, change }, ctx) => {
					const its = row.value;
					const one = read.value;
					if (jira()?.site !== site || one.kind !== "read" || its === null || !its.ticked) return "changed";
					// The change goes into the choices of `its`, so the page must have shown those.
					if (its.place !== one.place || its.revision !== revision) return "changed";
					const choices = changedBy(its.choices, change, one.value.types, one.value.open);
					if (choices === undefined) return "changed";
					return store.choose({ place: its.place, id, revision, choices }, ctx);
				},
				people: async ({ text }, ctx) => {
					const its = jira();
					try {
						if (its?.site !== site) throw new Failure("other-site");
						if (!(await its.allows(id))) throw new Failure("not-ticked");
						const people = await its.interactions.read("person", `of ${id}`, (source) =>
							source.peopleOf(id, text, signalOf(ctx)),
						);
						return [...people];
					} catch (error) {
						throw error instanceof Failure ? refusal(error.trouble) : error;
					}
				},
			};
		},
		{ admit: admitOwner },
	);
}

/** The Jira of the settings and the table, for one object. */
function around(self: Self<PiRoamPrincipal>, jiraOf: JiraOf) {
	const file = self.follow(configFile(self, JiraBoardFile).attach);
	const settings = self.derive([file], ([state]) => settingsOf(state));
	const runtime = self.registry(ServerRuntime);
	const store = self.get(ProjectStore, {});
	return { now: () => jiraOf(settings.value, runtime.value.host), settings, store, stored: store.projects };
}

const failed = (why: Trouble["why"]) => ({ kind: "failed", trouble: { why, detail: "" } }) as const;

/** Without a usable configuration there is no Jira. */
const NO_JIRA = failed("no-key");

/** What `read` answers about the Jira `its`, or why it does not. */
async function answered<T>(its: JiraNow, read: () => Promise<T>): Promise<Read<T>> {
	try {
		return { kind: "read", place: its.place, site: its.site, value: await read(), at: Date.now() as EpochMs };
	} catch (error) {
		if (!(error instanceof Failure)) throw error;
		return { kind: "failed", trouble: error.trouble };
	}
}
