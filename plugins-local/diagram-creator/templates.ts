// The templates: what a diagram is about, the levels that each one has, and its sheet at a level. Pure.

import type { Subject } from "./layout.ts";
import { detail, type Level, overview, type PlanWords, type Sheet, services } from "./plan.ts";
import { compute } from "./plan-compute.ts";
import { network } from "./plan-network.ts";
import { apps } from "./plan-services.ts";
import type { Things } from "./things.ts";

/** The templates, the one for everything first. */
export const TEMPLATES = ["all", "network", "compute", "services"] as const;

/** A template. */
export type Template = (typeof TEMPLATES)[number];

/** The levels of each template. The level Detail shows one group or one host, so only those that are about them have it. */
export const LEVELS_OF: Readonly<Record<Template, readonly Level[]>> = {
	all: ["overview", "services", "detail"],
	network: ["overview", "services"],
	compute: ["overview", "services", "detail"],
	services: ["overview", "services"],
};

/** Whether the level Detail of `template` can show `subject`: Compute is about hosts only. */
export const canShow = (template: Template, { kind }: Subject) =>
	template === "all" || (template === "compute" && kind === "host");

/** What a person asks for. `subject`: the cluster or host of the level Detail. */
export type Wanted = {
	readonly things: Things;
	readonly template: Template;
	readonly level: Level;
	readonly subject: Subject | undefined;
};

/** The sheet of a template at a level; `undefined`: the view has nothing for it. */
export function sheetOf({ things, template, level, subject }: Wanted, words: PlanWords): Sheet | undefined {
	if (level === "detail") return subject === undefined ? undefined : detail(things, subject, words);
	switch (template) {
		case "all":
			return level === "overview" ? overview(things, words) : services(things, words);
		case "network":
			return network(things, words, level);
		case "compute":
			return compute(things, words, level);
		case "services":
			return apps(things, words, level);
	}
}
