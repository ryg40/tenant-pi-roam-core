// The words that no text of this plugin has, except an original: names of one agent program, its parts and its models, and
// the commands of the pack that the texts come from. A text with one of them works for that program only.
// `import.mjs` stops on them.

const FOREIGN = [
	// The program and the pack.
	/cursor|pstack|poteto/i,
	// Its parts.
	/\bhooks?\b/i,
	/\.mdc\b/,
	/\b(?:SKILL|AGENTS|CLAUDE)\.md\b/,
	/\b(?:subagent_type|generalPurpose|run_in_background|cloud_base_branch|AskQuestion|TodoWrite|agent-transcripts)\b/,
	// The folder of a person, where a program keeps its files.
	/~\//,
	// Models.
	/\b(?:opus|sonnet|haiku|fable|gemini|grok|gpt)\b/i,
	// Other agent programs.
	/\b(?:claude|codex|copilot|windsurf|aider|opencode|antigravity|bugbot)\b/i,
];

/** The commands that the pack uses and that are no skill of it. */
const MORE_COMMANDS = ["add-plugin", "create-skill", "deslop", "in-cloud", "loop", "visualize"];

/** What a text has of them. `commands`: the names of the skills, each of which is a command there. */
export function foreignIn(text, commands) {
	const command = new RegExp(`(?<![\\w./-])/(?:${[...commands, ...MORE_COMMANDS].join("|")})(?![\\w/-])`);
	return [...FOREIGN, command].flatMap((word) => word.exec(text)?.[0] ?? []);
}
