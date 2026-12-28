// The harnesses whose setup shows, with what is special about each: Pi alone.

import type { AccountProgram } from "./accounts.ts";
import { CODEX_ACCOUNTS } from "./codex-accounts.ts";

/** The harnesses whose setup shows, in the order of the columns. */
export const HARNESSES = ["pi"] as const;

/** One harness. */
export type Harness = (typeof HARNESSES)[number];

/** What a harness is called on the page: servr's own names. */
export const HARNESS_NAMES: Readonly<Record<Harness, string>> = { pi: "Pi" };

/** A value for each harness. */
export const eachHarness = <T>(of: (harness: Harness) => T) => ({ pi: of("pi") });

/** Whether servr's harness `name` has no place on the page: servr can know more of them. */
export const isLeftOut = (name: unknown): boolean => typeof name === "string" && name !== "pi";

/** The harnesses with hooks. Without any, the page has no such section. */
export const HOOK_HARNESSES: readonly Harness[] = [];

/** Whether servr's record of skills that stay off counts here: it holds only skills that are links. */
export const HAS_OFF_RECORD: boolean = false;

/** The services with accounts. */
export const SERVICES = ["codex"] as const;

/** What a service is called on the page. */
export const SERVICE_NAMES: Readonly<Record<(typeof SERVICES)[number], string>> = { codex: "Codex" };

/** The program of each service. */
export const ACCOUNT_PROGRAMS: readonly AccountProgram<(typeof SERVICES)[number]>[] = [CODEX_ACCOUNTS];

/** Harness-specific environment variables that tests clear so real settings are never read or written. */
export const HARNESS_ENV: readonly string[] = [];

/** The Python function `hooks` of `bridge.ts`. */
export const HOOKS = `
def hooks(where):
    return {'rows': [], 'broken': []}
`;
