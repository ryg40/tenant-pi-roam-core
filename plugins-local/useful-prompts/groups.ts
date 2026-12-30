// How the entries are sorted into groups: the topics and the weights, in the order in which the page shows them. Without an
// import of its own, so that `import.mjs` reads the same two lists.

/** What a prompt is for. */
export const TOPICS = [
	"write",
	"explore",
	"design",
	"understand",
	"code",
	"debug",
	"check",
	"measure",
	"run",
	"steer",
	"teach",
	"resume",
] as const;

/** One of them. */
export type Topic = (typeof TOPICS)[number];

/** How much work a prompt sets off: it shapes the next answer, one agent works on it, or several agents or hours. */
export const WEIGHTS = ["light", "medium", "heavy"] as const;

/** One of them. */
export type Weight = (typeof WEIGHTS)[number];
