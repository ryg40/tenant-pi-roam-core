// Fork: the switches that the plugin tools thing of a new Pi starts with off, in the core edition (docs/branches.md,
// "Off in the core"): each tool that changes Pi Roam. The tools that only read stay on. Data only: the contract reads it.

import type { PLUGIN_SWITCHES } from "./contract.ts";

type Switch = (typeof PLUGIN_SWITCHES)[number];

/** The switches off at the start. `manage` is one of them: else an agent could switch the others on. */
export const SEEDED_OFF = [
	"apply",
	"restart",
	"switch",
	"install",
	"remove",
	"update",
	"retry",
	"new",
	"manage",
] as const satisfies readonly (Switch | "manage")[];

/** The switches on at the start: every other one. A new tool of upstream in neither list is a type error here. */
export const SEEDED_ON: Readonly<Record<Exclude<Switch, (typeof SEEDED_OFF)[number]>, true>> = {
	config: true,
	errors: true,
	list: true,
	sources: true,
	check_updates: true,
};
