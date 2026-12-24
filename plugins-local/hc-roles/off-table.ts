// The models that are in no model table of the helper.

/** The models of GitHub Copilot, which are in no model table, and the harness that runs them. */
export const OFF_TABLE = {
	harness: "pi",
	family: "copilot",
	label: "Copilot",
	account: "GitHub Copilot",
	/** Before the name of a model in a label of the helper. */
	prefix: "copilot/",
	/** Before the name of a model in a line for an agent. */
	linePrefix: "github-copilot/",
} as const;
