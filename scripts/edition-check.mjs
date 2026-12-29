// Checks a tree of the core edition (docs/branches.md, "Editions"). It reads Git objects, never the working tree.
//
//   node scripts/edition-check.mjs <tree>                    the tree holds no path of its own list
//   node scripts/edition-check.mjs <tree> --source <commit>  the full check, against the commit that the tree came from
//
// The list is scripts/editions/core.txt of <commit>, or of <tree> when no commit is given: the core has it only up
// to its mark for the full edition. A line is a path that leaves, or a swap "<path> <- <core path>": in
// the core, <path> has the content of <core path>, and <core path> leaves. Findings that fail:
//   edition-mark     the tree does not say in scripts/editions/edition that it is the core;
//   listed-path      a listed path of core.txt or local-only.txt, or the right side of a swap, is in the tree;
//   list-no-match    an entry of the list, or a side of a swap, matches no file of the source;
//   swap             a side of a swap stands in a second line, the sides are in two folders, the left file of the
//                    tree does not have the content of the right one, or a file of the tree, under any name, has the
//                    content that the left one has in the source;
//   js-import        a string in a kept code file starts with ./, ../ or plugins-local/ and names a removed file, or a
//                    folder with only removed files: an import, or a path for join, new URL, pluginFile and others.
//                    The right side of a swap is named by no file of the source either, and does not name the left one;
//   plugin-requires  a kept plugin names a removed plugin in "requires" of its plugin.json;
//   plugin-table     the table "Local plugins" of docs/branches.md names a removed plugin, or a plugin of the tree has
//                    no row there with the edition "core";
//   removed-name     a file of the tree names a removed plugin: its folder plugins-local/<folder>, its name, its
//                    configuration file, its title of two or more words, or a pattern of core-names.txt of the source.
//                    In local-only.txt a line passes that is exactly a path entry of the same list in the source, without
//                    a blank: the push guard needs it in each snapshot. A comment and each other line there are read;
//   workflow         a file of .github/workflows/ has no name core-*.yml: it is one of upstream, for its keys and runners;
//   tracker-reference, machine-path, host-record
//                    a line of this fork names an entry of a private tracker, a folder of one computer, or the date of
//                    a piece of work there (READER_RULES). Lines of upstream are not read. The finding ends with the
//                    code of the line for core-allow.txt;
//   secret-form      a file of the tree, also one of upstream, holds text with the form of a secret (SECRET_FORMS). The
//                    finding never shows the text. core-allow.txt has no exception for it: change the text;
//   default-off      the manifest of a plugin of core-off.txt does not say "default": "off";
//   stale-allow      an entry of core-allow.txt matches no finding.
// Reported only:
//   own-path         a kept file of a plugin names a removed file of its own folder without ./ (a part that is offered
//                    only when its file is there);
//   names-harness    a kept file of plugins-local/ or of this fork holds a pattern of core-words.txt. One finding for
//                    each file and pattern, at its first line that core-allow.txt does not allow, with the code of that
//                    line. Files of upstream are never read for it.
//
// Exit: 0 no finding that fails, 1 a finding, 2 usage or Git error.
// Needs Node 22.19 or newer.

import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { posix } from "node:path";
import { printShown, printUncaught } from "../apps/roam/src/terminal-text.ts";

const EDITIONS = "scripts/editions/";
const LIST = `${EDITIONS}core.txt`;
const LOCAL_ONLY = `${EDITIONS}local-only.txt`;
const MARK = `${EDITIONS}edition`;
const TABLE = "docs/branches.md";
const CODE = /\.(?:[cm]?[jt]s|[jt]sx|css)$/;
const SUFFIXES = ["", ".ts", ".tsx", ".mts", ".cts", ".js", ".jsx", ".mjs", ".cjs", ".json", ".css"];
const WORKFLOWS = ".github/workflows/";
/**
 * What a reader outside of this project must not get, by the name of the finding. Write the lasting fact in place of
 * such a line, or a reviewed exception into core-allow.txt. No expression matches its own line here.
 */
const READER_RULES = {
	// The word for an issue or a ticket and a number, a pull request with a number, a word that closes an issue and its
	// number, a planning map with a number, a decision with a letter code, or a repository name with # and a number.
	"tracker-reference":
		/\b(?:(?:issue|ticket)s?[ \t:#-]+\d+|(?:pr[ \t]+|pull request[ \t]+#)#?\d+|(?:fix(?:es|ed)?|close[sd]?|resolve[sd]?)[ \t:]+#\d+|map[ \t]+\d{1,3}\b(?![.,]?\d)|decision[ \t]+[A-Z]\d+)\b|(?<![\w.:/-])(?:[A-Z][\w.-]*\/)?[A-Z][\w-]+#\d+\b/i,
	// The home folder of the administrator or of a person, or the folder of the stacks of one host. The names after
	// "home" are samples.
	"machine-path":
		/(?<![\w.~-])\/(?:root|(?:opt|srv)\/stacks|(?:home|Users)\/(?!(?:ada|alice|bob|me|name|own|person|plugin|runner|someone|test|user|you)\b)\w[\w.-]*)(?:\/|\b)/,
	// The name for one reference machine, or a date beside a word for a record or for one host.
	"host-record":
		/\b(?:reference[ \t]+host\b|(?:observ(?:ed|ation)|verified|seen|decision|decided|approved|accepted|checked|tested|measured)\b.{0,60}?\b20\d\d-\d\d-\d\d\b|20\d\d-\d\d-\d\d\b.{0,80}?\b(?:this|live|lab|test)[ \t]+(?:host|vm)\b|(?:this|live|lab|test)[ \t]+(?:host|vm)\b.{0,80}?\b20\d\d-\d\d-\d\d\b)/i,
};
/**
 * What push protection of GitHub refuses, also when it is a made-up value of a test. Put such a value together at run
 * time. No expression matches its own line here.
 */
const SECRET_FORMS = {
	"Google key": /AIza[\w-]{35}/g,
	// A body can follow in the next line, also of a comment, after \n, \\n, a quote or a \ at the end of a line in a
	// string, after a line break of HTML, or after header lines such as "Proc-Type: 4". A \ before n, r or t always
	// takes that letter, so each text is read in one way.
	"private key with a body":
		/-----BEGIN (?:[A-Z0-9]+ )*PRIVATE KEY(?: BLOCK)?-----(?:\\(?:[nrt]|(?![nrt]))|<[bB][rR] ?\/?>|&#(?:1[03]|x0?[aAdD]);|[\s"'`+,>|*#/]|[\w-]+: [^\n\\]*(?:\n|\\+n))*[A-Za-z0-9+/=]{16,}/g,
	// With a digit or "=", so that a text such as "basic events/telemetry" passes. A value with neither is missed.
	"HTTP Basic value": /\bbasic[ \t]+(?=[A-Za-z+/]*[0-9=])[A-Za-z0-9+/]{14,}[A-Za-z0-9+/=]{2}/gi,
};
/** An issue or a pull request of upstream, which each reader can open. */
const UPSTREAM_REFERENCE = /\bearendil-works\/pi(?:#|\/(?:issues|pull)\/)\d+\b/g;
/** A string that starts with a path. */
const PATH_STRING = /["'`]((?:\.{1,2}|plugins-local)\/[^"'`\n]*)/g;

class UsageError extends Error {}

function git(args, input) {
	try {
		return execFileSync("git", args, { input, maxBuffer: 2 ** 30, stdio: ["pipe", "pipe", "pipe"] });
	} catch (error) {
		throw new UsageError(`git ${args.join(" ")}: ${String(error.stderr ?? error.message).trim()}`);
	}
}

/** The paths of the files of `tree`. */
function filesOf(tree) {
	const out = git(["ls-tree", "-r", "-z", "--name-only", "--full-tree", `${tree}^{tree}`]);
	return out.toString().split("\0").filter(Boolean);
}

/** The paths of the files of `tree` whose blob is `wanted`. */
function filesWith(tree, wanted) {
	const out = git(["ls-tree", "-r", "-z", "--full-tree", `${tree}^{tree}`]);
	return out
		.toString()
		.split("\0")
		.map((entry) => entry.split("\t"))
		.filter(([about]) => about.split(" ")[2] === wanted)
		.map(([, path]) => path);
}

/** The contents of `paths` in `tree`, by path. A file with a NUL byte is left out. */
function textsOf(tree, paths) {
	const texts = new Map();
	if (paths.length === 0) return texts;
	const out = git(["cat-file", "--batch"], paths.map((path) => `${tree}:${path}\n`).join(""));
	let at = 0;
	for (const path of paths) {
		const end = out.indexOf(10, at);
		const size = Number(/ blob (\d+)$/.exec(out.toString("utf8", at, end))?.[1]);
		if (!Number.isInteger(size)) throw new UsageError(`cannot read ${path} of ${tree}`);
		const content = out.subarray(end + 1, end + 1 + size);
		if (!content.includes(0)) texts.set(path, content.toString("utf8"));
		at = end + size + 2;
	}
	return texts;
}

/** The lines of an edition file that are neither blank nor a comment. */
function entriesOf(tree, name) {
	const text = textsOf(tree, [`${EDITIONS}${name}`]).get(`${EDITIONS}${name}`) ?? "";
	return text
		.split("\n")
		.map((line) => line.trim())
		.filter((line) => line !== "" && !line.startsWith("#"));
}

/** The list as the paths that leave the core and the swaps. */
function listOf(tree) {
	const lines = entriesOf(tree, "core.txt");
	const swaps = lines.flatMap((line) => {
		const [, left, right] = /^(.*?) <- (.*)$/.exec(line) ?? [];
		return left === undefined ? [] : [{ left, right }];
	});
	return { swaps, leaving: [...lines.filter((line) => !line.includes(" <- ")), ...swaps.map(({ right }) => right)] };
}

/** The plugin folder of a file, with `/` at its end; `undefined` outside of the plugins. */
const pluginFolder = (file) => /^plugins-local\/[^/]+\//.exec(file)?.[0];

const matches = (entry, path) =>
	entry.endsWith("/") ? path.startsWith(entry) || path === entry.slice(0, -1) : path === entry;

/** `paths` and each folder above them, with `/` at its end. */
function withFolders(paths) {
	const all = new Set(paths);
	for (const path of paths)
		for (let at = path.indexOf("/"); at !== -1; at = path.indexOf("/", at + 1)) all.add(path.slice(0, at + 1));
	return all;
}

/** The removed file or folder that the string `name` in `file` names; `undefined` when a kept one or none fits. */
function removedPath(file, name, kept, removed) {
	for (const base of [posix.dirname(file), pluginFolder(file) ?? "", ""]) {
		const path = posix.join(base, name.replace(/[?#].*$/, "").replaceAll("%20", " ")).replace(/\/$/, "");
		const candidates = [
			...SUFFIXES.map((suffix) => path + suffix),
			path.replace(/\.([cm]?)js$/, ".$1ts"),
			path.replace(/\.js$/, ".tsx"),
			...SUFFIXES.slice(1).map((suffix) => `${path}/index${suffix}`),
			`${path}/`,
		];
		if (candidates.some((one) => kept.has(one))) return undefined;
		const target = candidates.find((one) => removed.has(one));
		if (target !== undefined) return target;
	}
	return undefined;
}

/** The strings of the code files among `files` that name a path of `removed`. */
function* pathStrings(tree, files, kept, removed) {
	for (const [file, text] of textsOf(
		tree,
		files.filter((path) => CODE.test(path)),
	))
		for (const [, literal] of text.matchAll(PATH_STRING)) {
			const [name] = literal.split("${"); // a template counts up to its first value
			const target = removedPath(file, name, kept, removed);
			if (target !== undefined) yield { file, name, target };
		}
}

/** The kept code files of a plugin that name a removed file of their own folder without `./`, as lines to report. */
function ownPathsOf(tree, paths, gone) {
	const partly = new Set(gone.map(pluginFolder));
	const files = paths.filter((path) => CODE.test(path) && pluginFolder(path) !== undefined && partly.has(pluginFolder(path)));
	return [...textsOf(tree, files)].flatMap(([file, text]) =>
		gone
			.filter((path) => pluginFolder(path) === pluginFolder(file))
			.filter((path) => {
				const name = path.slice(pluginFolder(path).length);
				return ['"', "'", "`"].some((quote) => text.includes(quote + name + quote));
			})
			.map((path) => `${file} names ${path}`),
	);
}

/** What is wrong with the swaps of the list; a missing side is a `list-no-match` already. */
function swapFailures(tree, source, { swaps, leaving, kept, sourcePaths }) {
	if (swaps.length === 0) return [];
	const failures = [];
	const lefts = new Set(swaps.map(({ left }) => left));
	const rights = new Set(swaps.map(({ right }) => right));
	const entries = [...leaving, ...swaps.map(({ left }) => left)];
	const blob = (from, path) => git(["rev-parse", `${from}:${path}`]).toString().trim();
	for (const { left, right } of swaps) {
		for (const side of [left, right])
			if (entries.filter((entry) => matches(entry, side)).length > 1)
				failures.push(`swap: ${side} stands in more than one line of the list`);
		if (posix.dirname(left) !== posix.dirname(right))
			failures.push(`swap: ${left} and ${right} are in two folders, so their relative imports differ`);
		if (kept.has(left) && sourcePaths.includes(right) && blob(tree, left) !== blob(source, right))
			failures.push(`swap: ${left} does not have the content of ${right}`);
		if (sourcePaths.includes(left))
			for (const path of filesWith(tree, blob(source, left)))
				failures.push(`swap: ${path} has the content that ${left} has in the full edition`);
	}
	// The files that only the full edition has. The check of the tree does not read them.
	const fullOnly = sourcePaths.filter((path) => !rights.has(path) && (!kept.has(path) || lefts.has(path)));
	const others = new Set(sourcePaths.filter((path) => !rights.has(path)));
	for (const { file, target } of pathStrings(source, fullOnly, others, rights))
		failures.push(`js-import: ${file} of the full edition names ${target}, the right side of a swap`);
	// In the core the right file stands at the place of the left one, and would import itself.
	const notLeft = new Set(sourcePaths.filter((path) => !lefts.has(path)));
	const present = sourcePaths.filter((path) => rights.has(path));
	for (const { file, target } of pathStrings(source, present, notLeft, lefts))
		failures.push(`js-import: ${file} names ${target}, the left side of a swap`);
	return failures;
}

/** The editions that the table "Local plugins" of `tree` gives to `plugin`: the second cell of each of its rows. */
function rowsOf(tree, plugin) {
	const text = git(["cat-file", "blob", `${tree}:${TABLE}`]).toString();
	const section = /^## Local plugins$([\s\S]*?)(?=^## |(?![\s\S]))/m.exec(text)?.[1] ?? "";
	return [...section.matchAll(/^\| *`([^`|]+)` *\|([^|\n]*)/gm)]
		.filter(([, name]) => name === plugin)
		.map(([, , edition]) => edition.trim());
}

/** The folders of the plugins among `paths`. */
function pluginsOf(paths) {
	return paths.flatMap((path) => /^plugins-local\/([^/]+)\/plugin\.json$/.exec(path)?.[1] ?? []);
}

/** The upstream base and its paths; `undefined` when it is not in this repository. */
function upstreamOf(tree) {
	const base = /^tag\t[^\t]+\t([0-9a-f]{40})$/m.exec(
		textsOf(tree, ["scripts/upstream-base"]).get("scripts/upstream-base") ?? "",
	)?.[1];
	try {
		return { base, paths: new Set(filesOf(base)) };
	} catch {
		console.log("edition-check: the upstream base is not in this repository; own lines read in plugins-local/ only");
		return undefined;
	}
}

/** The lines of this fork that a rule for the reader finds. In a file of upstream these are the lines that it lacks. */
function readerFailures(tree, paths, upstream, isAllowed) {
	let own = paths.filter((path) => path.startsWith("plugins-local/"));
	if (upstream !== undefined) {
		const changed = git(["diff-tree", "-r", "-z", "--name-only", "--no-renames", upstream.base, `${tree}^{tree}`]);
		const present = new Set(paths);
		own = changed
			.toString()
			.split("\0")
			.filter((path) => present.has(path));
	}
	const before = textsOf(
		upstream?.base,
		own.filter((path) => upstream?.paths.has(path)),
	);
	return [...textsOf(tree, own)].flatMap(([path, text]) => {
		const known = new Set(before.get(path)?.split("\n"));
		return text.split("\n").flatMap((line, index) => {
			if (known.has(line)) return [];
			const own = line.replace(UPSTREAM_REFERENCE, "upstream");
			const code = codeOf(line);
			return Object.entries(READER_RULES)
				.filter(([name, rule]) => rule.test(own) && !isAllowed(path, name, code))
				.map(([name]) => `${name}: ${path}:${index + 1} ${code}`);
		});
	});
}

/** The places in the tree with the form of a secret. It reads each file, also those of upstream. */
function secretFailures(tree, paths) {
	return [...textsOf(tree, paths)].flatMap(([path, text]) =>
		Object.entries(SECRET_FORMS).flatMap(([form, rule]) =>
			[...text.matchAll(rule)].map(
				({ index }) => `secret-form: ${path}:${text.slice(0, index).split("\n").length} ${form}`,
			),
		),
	);
}

/** The code of a line for core-allow.txt: a changed line has another one. */
const codeOf = (line) => createHash("sha256").update(line.trim()).digest("hex").slice(0, 16);

/** The entries of core-allow.txt, and a test for a finding that marks the entry which allows it as used. */
function exceptionsOf(tree) {
	const kinds = ["js-import", "names-harness", ...Object.keys(READER_RULES)];
	const allowed = entriesOf(tree, "core-allow.txt").map((line) => {
		const [file, kind, target, ...rest] = line.replace(/\s+#\s.*$/, "").split(/\s+/);
		if (!kinds.includes(kind) || target === undefined || rest.length > 0 || !/\s#\s+\S/.test(line))
			throw new UsageError(`core-allow.txt: not "<file> <kind> <target> # <reason>": ${line}`);
		return { file, kind, target, line, used: false };
	});
	const isAllowed = (file, kind, target) => {
		const entry = allowed.find((one) => one.file === file && one.kind === kind && one.target === target);
		if (entry !== undefined) entry.used = true;
		return entry !== undefined;
	};
	return { allowed, isAllowed };
}

function check(tree, source) {
	const failures = [];
	const paths = filesOf(tree);
	if (!paths.includes(LIST)) return { failures: [`listed-path: ${LIST} is not in the tree`], words: new Map() };
	if (source !== undefined && !paths.includes(LOCAL_ONLY))
		return { failures: [`listed-path: ${LOCAL_ONLY} is not in the tree`], words: new Map() };
	if (textsOf(tree, paths.includes(MARK) ? [MARK] : []).get(MARK) !== "core\n")
		failures.push(`edition-mark: ${MARK} does not say core`);
	const { swaps, leaving } = listOf(source ?? tree);
	const localOnly =
		source !== undefined || paths.includes(LOCAL_ONLY) ? entriesOf(source ?? tree, "local-only.txt") : [];
	for (const path of paths)
		if (leaving.some((entry) => matches(entry, path)) || localOnly.some((entry) => matches(entry, path)))
			failures.push(`listed-path: ${path} is in the tree`);
	for (const path of paths)
		if (path.startsWith(WORKFLOWS) && !/^core-[^/]*\.yml$/.test(path.slice(WORKFLOWS.length)))
			failures.push(`workflow: ${path} is not one of the core (core-*.yml); add it to ${LIST}`);
	const upstream = upstreamOf(tree);
	const { allowed, isAllowed } = exceptionsOf(tree);
	failures.push(...readerFailures(tree, paths, upstream, isAllowed), ...secretFailures(tree, paths));
	const off = entriesOf(tree, "core-off.txt").map((folder) => `${folder}plugin.json`);
	const manifests = textsOf(
		tree,
		off.filter((path) => paths.includes(path)),
	);
	for (const path of off)
		if (JSON.parse(manifests.get(path) ?? "{}").default !== "off")
			failures.push(`default-off: ${path} does not switch its plugin off`);
	// The rows of the source, since the tree has lost each row that says "full".
	for (const plugin of pluginsOf(paths)) {
		const editions = rowsOf(source ?? tree, plugin);
		if (editions.length === 0 || editions.some((edition) => edition !== "core"))
			failures.push(
				`plugin-table: ${plugin} is in the core, but ${TABLE} has no row for it that says "core"; add the row, or its folder to ${LIST}`,
			);
	}
	if (source === undefined) return { failures, words: new Map() };

	const kept = withFolders(paths);
	const sourcePaths = filesOf(source);
	const gone = sourcePaths.filter((path) => !kept.has(path));
	const removed = withFolders(gone);
	const sides = swaps.flatMap(({ left, right }) => [left, right]);
	for (const entry of new Set([...leaving, ...sides]))
		// A side of a swap is one file, never a folder.
		if (!sourcePaths.some((path) => matches(entry, path)) || (sides.includes(entry) && entry.endsWith("/")))
			failures.push(`list-no-match: ${entry} matches no file of the source`);

	failures.push(...swapFailures(tree, source, { swaps, leaving, kept, sourcePaths }));
	if (gone.length > 0)
		for (const { file, name, target } of pathStrings(tree, paths, kept, removed))
			// A target of core-allow.txt holds no blank.
			if (!isAllowed(file, "js-import", name.replaceAll(" ", "%20")))
				failures.push(`js-import: ${file} names ${target}`);
	const ownPaths = ownPathsOf(tree, paths, gone);

	const removedPlugins = pluginsOf(gone);
	const manifest = (from, folders) => {
		const texts = textsOf(
			from,
			folders.map((folder) => `plugins-local/${folder}/plugin.json`),
		);
		return [...texts].map(([path, text]) => ({ path, ...JSON.parse(text) }));
	};
	const removedManifests = manifest(source, removedPlugins);
	failures.push(...removedNameFailures(tree, paths, source, removedManifests, localOnly));
	const removedNames = new Set(removedManifests.map(({ name }) => name));
	for (const { path, requires = [] } of manifest(tree, pluginsOf(paths)))
		for (const name of requires)
			if (removedNames.has(name)) failures.push(`plugin-requires: ${path} requires ${name}`);

	for (const plugin of removedPlugins)
		if (rowsOf(tree, plugin).length > 0)
			failures.push(`plugin-table: ${TABLE} names ${plugin}, which leaves the core; its row must say "full"`);
	const words = harnessWords(tree, paths, upstream, isAllowed);
	for (const { kind, line, used } of allowed)
		if (!used && kind !== "names-harness") failures.push(`stale-allow: ${line}`);
	return { failures, words, ownPaths, stale: allowed.filter(({ kind, used }) => !used && kind === "names-harness") };
}

/**
 * The lines and paths of the tree that name a removed plugin. It reads each file, also those of upstream. `localOnly`
 * has the entries of local-only.txt in the source.
 */
function removedNameFailures(tree, paths, source, manifests, localOnly) {
	const literal = (text) => text.replace(/[\\^$.*+?()[\]{}|/-]/g, "\\$&");
	const whole = (text, flags = "i") => new RegExp(`(?<![\\w-])${literal(text)}(?![\\w-])`, flags);
	const patterns = manifests.flatMap(({ path, name, title = "" }) => {
		const folder = pluginFolder(path).slice(0, -1);
		const config = `tenant.${posix.basename(folder)}.json`;
		// A title is often a common phrase in lower case.
		return [whole(folder), whole(name), whole(config), ...(title.includes(" ") ? [whole(title, "")] : [])];
	});
	patterns.push(...entriesOf(source, "core-names.txt").map((pattern) => new RegExp(pattern, "i")));
	const named = (text) => patterns.some((pattern) => pattern.test(text));
	// The push guard needs these lines in each snapshot. An entry with a blank can be a sentence without its #.
	const needed = new Set(localOnly.filter((entry) => !/\s/.test(entry)));
	return [
		...paths.filter(named).map((path) => `removed-name: the path ${path}`),
		...[...textsOf(tree, paths)].flatMap(([path, text]) =>
			named(text)
				? text
						.split("\n")
						.flatMap((line, index) =>
							named(line) && !(path === LOCAL_ONLY && needed.has(line)) ? [`removed-name: ${path}:${index + 1}`] : [],
						)
				: [],
		),
	];
}

/** The findings of `core-words.txt` by plugin; "the fork" for the files outside of `plugins-local/`. */
function harnessWords(tree, paths, upstream, isAllowed) {
	const patterns = entriesOf(tree, "core-words.txt").map((source) => ({
		source,
		expression: new RegExp(source, /[A-Z]/.test(source.replace(/\\./g, "")) ? "" : "i"),
	}));
	const files = paths.filter(
		(path) =>
			!path.startsWith(EDITIONS) &&
			(upstream === undefined ? path.startsWith("plugins-local/") : !upstream.paths.has(path)),
	);
	const found = new Map();
	for (const [file, text] of textsOf(tree, files))
		for (const { source, expression } of patterns) {
			// Each line is asked for, so that its entry counts as used.
			const lines = text
				.split("\n")
				.map((one, index) => ({ line: index + 1, one }))
				.filter(({ one }) => expression.test(one));
			if (lines.length === 0 || isAllowed(file, "names-harness", source)) continue;
			const [first] = lines
				.map(({ line, one }) => ({ line, code: codeOf(one) }))
				.filter(({ code }) => !isAllowed(file, "names-harness", code));
			if (first === undefined) continue;
			const owner = /^plugins-local\/[^/]+(?=\/)/.exec(file)?.[0] ?? "the fork";
			found.set(owner, [...(found.get(owner) ?? []), `${file}:${first.line} ${source} ${first.code}`]);
		}
	return found;
}

function main(args) {
	const [tree, option, source] = args;
	if (
		tree === undefined ||
		tree.startsWith("-") ||
		![1, 3].includes(args.length) ||
		(option ?? "--source") !== "--source"
	)
		throw new UsageError("usage: node scripts/edition-check.mjs <tree> [--source <commit>]");
	const { failures, words, ownPaths = [], stale = [] } = check(tree, source);
	for (const [owner, found] of words) {
		console.log(`report: names-harness in ${owner}: ${found.length}`);
		for (const one of found) console.log(`  ${one}`);
	}
	for (const one of ownPaths) console.log(`report: own-path: ${one}`);
	for (const { line } of stale) console.log(`report: stale-allow: ${line}`);
	for (const failure of failures) console.log(`FAIL  ${failure}`);
	const reported = [...words.values()].reduce((sum, found) => sum + found.length, 0);
	const names = source === undefined ? "names not read" : `${reported} harness name(s) reported`;
	console.log(`edition-check: ${failures.length} finding(s), ${names}`);
	return failures.length === 0 ? 0 : 1;
}

// A finding names files and holds text of them.
printShown();
printUncaught();
try {
	process.exitCode = main(process.argv.slice(2));
} catch (error) {
	if (!(error instanceof UsageError)) throw error;
	console.error(`edition-check: error: ${error.message}`);
	process.exitCode = 2;
}
