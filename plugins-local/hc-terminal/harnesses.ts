// Known hc agent app names whose input box qualifies for local echo and Enter clearing in the core edition.

/** hc `status.app` names that represent known interactive agents (unknown names count as a shell). */
export const KNOWN_AGENT_APPS: ReadonlySet<string> = new Set(["pi", "codex"]);
