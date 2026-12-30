// What a prompt needs that is not in its text. A text is written for a program that loads skills: it names other skills,
// files, the tools of one agent program and commands. Only `import.mjs` uses this; the page gets the result.
//
// The rule is careful: a code span or a link that no part of it knows counts as something that the text names, and so does a
// path (`folder/file.ext`, `../folder/file.ext`). A skill or a playbook without a mark counts only after some words ("the X
// skill", "use X playbook"): a wider rule took plain words for names.

/** Words and names of Cursor's own tools, settings and folders. */
const CURSOR =
	/\bCursor\b|\.cursor\b|\bagent-transcripts\b|\bplugins\/cache\b|\bAskQuestion\b|\bTask (?:tool|call|subagent)|`Task`|\bsubagent_type\b|\bgeneralPurpose\b|\brun_in_background\b|\bcloud_base_branch\b|\balwaysApply\b|\btodolist\b|\bGrok Bot\b/;

/** An agent that the agent starts: not each program has them. */
const SUBAGENTS = /\bsub-?agents?\b|\bspawn(?:s|ed|ing)?\b/i;

/** Programs that a code span or block can start with. */
const PROGRAMS = new Set(
	"bun bunx cargo column curl docker dot ffmpeg gh git grep java jq lake lean ls make node nproc npm npx perf pidstat pnpm printf py-spy python python3 rg strace tailscale tlc top uptime".split(
		" ",
	),
);

/** Words before "skill" or "playbook" that say which one is meant and are no name. */
const NO_NAMES = new Set(
	"a an any calling each existing formal generated its leaf matched matching mode new next no old one other project project-local routed same that the this verification verify whole your".split(
		" ",
	),
);

/** Code spans that are an example in a sentence, and nothing that has to be there. */
const EXAMPLES = new Set(["state.json"]);

/**
 * What the text of the prompt `name` names. `names`: all prompts of the collection. `own`: the paths of its own files,
 * which go with it. Each list is sorted and has nothing twice.
 */
export function needsOf(name, text, names, own = []) {
	const prompts = names.filter((other) => other !== name && isNamed(other, text));
	const spans = [...text.matchAll(/`([^`\n]+)`/g)].map(([, span]) => span);
	const blocks = [...text.matchAll(/^```.*\n([\s\S]*?)^```/gm)].flatMap(([, block]) => block.split("\n"));
	const links = [...text.matchAll(/\]\(([^)\s]+)\)/g)].map(([, to]) => to);
	// What stands in a sentence without a mark: no code, no link, no address.
	const prose = text
		.replace(/^```.*\n[\s\S]*?^```/gm, "")
		.replace(/`[^`\n]+`/g, "")
		.replace(/\]\([^)\s]+\)/g, "]");
	const paths = [
		...prose.matchAll(/(?<![\w/.~:@<>-])(?:\.\/)?((?:\.\.\/)*(?:[\w-][\w.-]*\/)+[\w.-]*\w\.[a-z]\w{0,5})(?![\w/])/g),
	];
	const named = [
		...prose.matchAll(/\b(?:the|use|run|load|apply|follow|invoke|with) ([\w-]+) (skill|playbook)\b/gi),
		...prose.matchAll(/\b(?:the|use|run|follow) ([A-Z][\w-]*(?: [\w-]+){1,3}) (playbook)\b/g),
	].filter(([, one]) => !NO_NAMES.has(one));
	const programs = [...spans, ...blocks]
		.map((code) => code.trim().split(/\s+/)[0])
		.filter((word) => PROGRAMS.has(word));
	const skills = [
		...[...text.matchAll(/(?:\*\*|`)([a-z][\w-]*)(?:\*\*|`) (?:principle )?skill\b/g)].map(([, one]) => one),
		...[...text.matchAll(/(?<![\w/.~>*-])\/([a-z][a-z-]+)(?![\w/.*-])/g)].map(([, one]) => one),
		...[...text.matchAll(/(?:\*\*|`)([\w -]+)(?:\*\*|`) playbook\b/g)].map(([, one]) => `${one} playbook`),
		...named.map(([, one, kind]) => (kind === "playbook" ? `${one} playbook` : one)),
	].filter((one) => one !== name && !names.includes(one) && !names.includes(`principle-${one}`));
	const files = [...links, ...paths.map(([, path]) => path)].filter(
		(to) =>
			!/^[a-z]+:|^#/.test(to) &&
			!names.some((one) => to.endsWith(`/${one}/SKILL.md`)) &&
			!own.some((path) => path.startsWith(to)),
	);
	const cursor = CURSOR.test(text);
	const subagents = SUBAGENTS.test(text);
	const isKnown = [prompts, skills, files, programs].some((some) => some.length > 0) || cursor || subagents;
	const unknown = isKnown ? [] : spans.filter((span) => !EXAMPLES.has(span));
	return {
		prompts,
		skills: unique(skills),
		files: unique(files),
		programs: unique(programs),
		cursor,
		subagents,
		unknown: unique(unknown),
	};
}

/**
 * Whether a text names the prompt `other`. A name of more words is one wherever it stands, also as a title ("Laziness
 * Protocol") for a principle. A name of one word ("how") is a word of the language, so it counts only when it is marked.
 */
function isNamed(other, text) {
	const short = other.replace(/^principle-/, "");
	const marked = [
		`\\*\\*${short}\\*\\*`,
		`\`/?${short}\``,
		`(?<![\\w/.~-])/${short}(?![\\w/-])`,
		`/${other}/SKILL\\.md`,
	];
	const words = short.split("-");
	if (words.length === 1) return new RegExp([...marked, `\\b${short} skill\\b`].join("|")).test(text);
	if (new RegExp(`(?<![\\w-])(?:principle-)?${short}(?![\\w-])`).test(text)) return true;
	if (short === other) return false;
	const [first, ...rest] = words;
	const start = `${first[0].toUpperCase()}${first.slice(1)}`;
	const more = rest.map((word) => `[${word[0]}${word[0].toUpperCase()}]${word.slice(1)}`);
	return new RegExp(`\\b${[start, ...more].join("[ -]")}\\b`).test(text);
}

function unique(some) {
	return [...new Set(some)].sort();
}
