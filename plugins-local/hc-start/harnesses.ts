// The agents that the page can start: the programs of the list without a configuration, and what each takes.

import { str } from "@earendil-works/pi-roam/v1";
import type { ProgramSetting } from "./config.ts";
import { PI, PI_PROGRAM } from "./pi.ts";
import type { Takes } from "./programs.ts";

/** The `options` of a setting in the configuration file: any, as the file can be one of the full edition. */
export const Options = str({ max: 64 });

/** What a program takes, by the `options` of its setting. */
export const TAKES: ReadonlyMap<string, Takes> = new Map([["pi", PI]]);

/** The programs without a configuration. One that is not installed does not show. */
export const DEFAULT_PROGRAMS: readonly ProgramSetting[] = [PI_PROGRAM];
