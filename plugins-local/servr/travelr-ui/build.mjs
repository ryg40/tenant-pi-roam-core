// biome-ignore-all lint/suspicious/noTemplateCurlyInString: exact Svelte template snippets matched verbatim
// Builds `travelr-ui.js` from servr's own Travelr pages: Svelte routes, components, logic and styles.
//
//   node travelr-ui/build.mjs <folder packages/servr of tenant-pi> [--check]
//
// It needs `npm ci` in <packages/servr>/app (Svelte) and at the root of this repository (esbuild). `--check` writes
// nothing and fails when the file is not the one that this servr gives.
//
// servr's page is alone in its window and talks to its server. Here it is a part of Pi Roam's page and talks to the
// plugin. So each place where it reaches for the window, document, SvelteKit, or its server is changed below, by its
// exact text: a servr that changed one of them stops the build, and nobody ships a page that is half changed.

import { createHash } from "node:crypto";
import { readFileSync, realpathSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join, posix, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { build, transform } from "esbuild";
import { bundleLicenses } from "../../../scripts/bundle-licenses.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const [servr, mode] = process.argv.slice(2);
if (servr === undefined || (mode !== undefined && mode !== "--check")) {
	console.error("usage: node travelr-ui/build.mjs <packages/servr> [--check]");
	process.exit(2);
}
const app = resolve(servr, "app");
const src = join(app, "src");
const lib = join(src, "lib");
const nodeModules = realpathSync(join(app, "node_modules"));
const require = createRequire(join(app, "package.json"));
const { compile, VERSION } = require("svelte/compiler");

const toPosix = (value) => value.replaceAll("\\", "/");

/** The files of servr that went into the build, with their text. */
const used = new Map();
const read = (path) => {
	const text = readFileSync(path, "utf8");
	used.set(toPosix(relative(resolve(servr), path)), text);
	return text;
};

/** `text` with each `[from, to]`; `from` has to be in it exactly once. */
const changed = (name, text, changes) =>
	changes.reduce((now, [from, to]) => {
		const parts = now.split(from);
		if (parts.length !== 2) throw new Error(`${name}: ${parts.length - 1} places instead of 1 for:\n${from}`);
		return parts.join(to);
	}, text);

/** Exact expected text of servr's four `+page.ts` loaders, mirrored by `src/mount.ts`. */
const PAGE_LOADERS = new Map([
	[
		"routes/travelr/+page.ts",
		"import { getTravelrSummary } from '../../lib/client/travelr.ts';\n\nexport async function load() {\n\treturn { summary: await getTravelrSummary() };\n}\n",
	],
	[
		"routes/travelr/repos/+page.ts",
		"import { getTravelrSummary } from '../../../lib/client/travelr.ts';\n\nexport async function load() {\n\treturn { summary: await getTravelrSummary() };\n}\n",
	],
	[
		"routes/travelr/repos/[name]/+page.ts",
		"import { getTravelrRepo, listTravelrProposals } from '../../../../lib/client/travelr.ts';\n\nexport async function load({ params }: { params: { name: string } }) {\n\tconst [card, proposals] = await Promise.all([getTravelrRepo(params.name), listTravelrProposals()]);\n\treturn { name: params.name, card, proposals };\n}\n",
	],
	[
		"routes/travelr/initiatives/[id]/+page.ts",
		"import { getTravelrInitiative } from '../../../../lib/client/travelr.ts';\n\nexport async function load({ params }: { params: { id: string } }) {\n\treturn { id: params.id, tree: await getTravelrInitiative(params.id) };\n}\n",
	],
]);

for (const [rel, expected] of PAGE_LOADERS) {
	if (read(join(src, rel)) !== expected) {
		throw new Error(`${rel}: loader changed; update mount.ts and build.mjs`);
	}
}

const PAGE_IMPORT = "import { PAGE_KEY, type PageHost } from 'roam:page';\n\timport { getContext } from 'svelte';";
const HREF_CTX = "const { travelrHref } = getContext<PageHost>(PAGE_KEY);";
const withHref = (imp, anchor) => [
	[imp, `${PAGE_IMPORT}\n\t${imp}`],
	[anchor, `${HREF_CTX}\n\t${anchor}`],
];

/** Exact patches per servr Svelte file. */
const SVELTE_CHANGES = new Map([
	[
		"routes/travelr/+page.svelte",
		[
			[
				"import { refreshAll } from '$app/navigation';\n\timport { tick, type Component } from 'svelte';",
				"import { createRepoCards, createSessionsLoader, sessionRowKeys } from 'roam:live';\n\timport { PAGE_KEY, type PageHost } from 'roam:page';\n\timport { getContext, onDestroy, tick, untrack, type Component } from 'svelte';\n\timport VirtualSessions from '../../lib/travelr/components/VirtualSessions.svelte';",
			],
			[
				`\timport {
\t\tgetTravelrRepo,
\t\tlistTravelrProposals,
\t\tlistTravelrSessions,
\t\tlistTravelrStaleIssues,
\t\ttype TravelrInitiative,`,
				`\timport {
\t\ttype TravelrInitiative,`,
			],
			[
				"\tlet { data } = $props();",
				"\tlet { data } = $props();\n\tconst { source, retry: retrySignal, byId, refreshAll, travelrHref, keepFocus } = getContext<PageHost>(PAGE_KEY);\n\tconst listTravelrStaleIssues = () => source.staleIssues();\n\tconst listTravelrProposals = () => source.proposals();",
			],
			["document.getElementById('sec-initiatives')", "byId('sec-initiatives')"],
			[
				`\tasync function openRepo(name: string, open: boolean) {
\t\tconst slot = repoCards[name];
\t\tif (!open || (slot && slot.state !== 'error')) return;
\t\trepoCards = { ...repoCards, [name]: { state: 'loading' } };
\t\tconst result = await getTravelrRepo(name);
\t\trepoCards = {
\t\t\t...repoCards,
\t\t\t[name]: result.ok ? { state: 'ok', value: result.value } : { state: 'error', error: result.error }
\t\t};
\t}

\tasync function loadMoreSessions() {
\t\tif (!nextCursor || sessionsLoading) return;
\t\tsessionsLoading = true;
\t\tsessionsError = null;
\t\ttry {
\t\t\tconst [mod, result] = await Promise.all([
\t\t\t\tVirtualSessionsComp ? Promise.resolve(null) : import('../../lib/travelr/components/VirtualSessions.svelte'),
\t\t\t\tlistTravelrSessions(nextCursor)
\t\t\t]);
\t\t\tif (mod) VirtualSessionsComp = mod.default;
\t\t\tif (result.ok) {
\t\t\t\textraSessions = [...extraSessions, ...result.value.items];
\t\t\t\tsessionsCursor = result.value.next;
\t\t\t} else {
\t\t\t\tsessionsError = result.error;
\t\t\t}
\t\t} catch (error) {
\t\t\tsessionsError = {
\t\t\t\tkind: 'network',
\t\t\t\tmessage: error instanceof Error && error.message ? error.message : 'Failed to load sessions view.'
\t\t\t};
\t\t} finally {
\t\t\tsessionsLoading = false;
\t\t}
\t}`,
				`\tVirtualSessionsComp = VirtualSessions;
\tconst headKeys = $derived(summary ? sessionRowKeys(summary.sessions) : []);
\tconst cards = createRepoCards(source, (next) => { repoCards = next; keepFocus(); });
\tconst sessions = createSessionsLoader(source, (next) => {
\t\tconst itemsChanged = next.items !== extraSessions;
\t\textraSessions = next.items; sessionsCursor = next.cursor; sessionsLoading = next.loading; sessionsError = next.error;
\t\tif (itemsChanged) keepFocus();
\t});
\tconst openRepo = (name: string, open: boolean) => cards.open(name, open);
\tconst loadMoreSessions = () => sessions.loadMore();
\tlet lastSummary = untrack(() => summary);
\tlet lastRetry = untrack(() => retrySignal.value);
\t$effect(() => {
\t\tconst snap = summary, n = retrySignal.value;
\t\tuntrack(() => {
\t\t\tif (snap !== lastSummary) { lastSummary = snap; cards.onSnapshot(snap); sessions.onSnapshot(snap); }
\t\t\tif (n !== lastRetry) { lastRetry = n; cards.retry(); sessions.retry(); }
\t\t});
\t});
\tonDestroy(() => { cards.destroy(); sessions.destroy(); });`,
			],
			[
				"{#each summary.sessions as session, i (session.sessionKey + session.endedAt)}",
				"{#each summary.sessions as session, i (headKeys[i])}",
			],
			[
				`<details class="sessions-more" ontoggle={(event) => {
\t\t\t\t\t\t\tif (event.currentTarget.open && !extraSessions.length) void loadMoreSessions();
\t\t\t\t\t\t}}>`,
				`<details class="sessions-more" ontoggle={(event) => sessions.toggle(event.currentTarget.open)}>`,
			],
			["<svelte:head>\n\t<title>Travelr - servr</title>\n</svelte:head>\n\n", ""],
			['<a href="/login?next=/travelr" data-sveltekit-reload>Log in</a>', "Log in"],
			[
				'<a href="/travelr/repos">All repositories</a>\n\t\t</div>',
				"<a href={travelrHref('/travelr/repos')}>All repositories</a>\n\t\t</div>",
			],
			[
				'<a class="repo-pill" href="/travelr/repos/{encodeURIComponent(repo.name)}">{repo.name}</a>',
				'<a class="repo-pill" href={travelrHref(`/travelr/repos/${encodeURIComponent(repo.name)}`)}>{repo.name}</a>',
			],
			[
				'<h2 id="repos-heading">Repositories and stage tracks</h2>\n\t\t\t<a href="/travelr/repos">All repositories</a>',
				"<h2 id=\"repos-heading\">Repositories and stage tracks</h2>\n\t\t\t<a href={travelrHref('/travelr/repos')}>All repositories</a>",
			],
			[
				'<a href="/travelr/repos/{encodeURIComponent(repo.name)}">{repo.name}</a>',
				"<a href={travelrHref(`/travelr/repos/${encodeURIComponent(repo.name)}`)}>{repo.name}</a>",
			],
		],
	],
	[
		"routes/travelr/initiatives/[id]/+page.svelte",
		[
			["import { privateTitle } from '../../../../lib/client/session-guard.ts';", PAGE_IMPORT],
			["let { data } = $props();", `let { data } = $props();\n\t${HREF_CTX}`],
			[
				"<svelte:head>\n\t<title>{privateTitle(`${data.tree.ok ? data.tree.value.initiative.name : data.id} - Travelr - servr`)}</title>\n</svelte:head>\n\n",
				"",
			],
			['<a class="back-link" href="/travelr">', "<a class=\"back-link\" href={travelrHref('/travelr')}>"],
		],
	],
	[
		"routes/travelr/repos/+page.svelte",
		[
			[
				"import type { ApiError } from '../../../lib/client/http.ts';\n\timport { getTravelrRepo, type TravelrRepoCard } from '../../../lib/client/travelr.ts';",
				"import { createRepoCards } from 'roam:live';\n\timport { PAGE_KEY, type PageHost } from 'roam:page';\n\timport { getContext, onDestroy, untrack } from 'svelte';\n\timport type { ApiError } from '../../../lib/client/http.ts';\n\timport type { TravelrRepoCard } from '../../../lib/client/travelr.ts';",
			],
			[
				`\tasync function openRepo(name: string, open: boolean) {
\t\tconst slot = cards[name];
\t\tif (!open || (slot && slot.state !== 'error')) return;
\t\tcards = { ...cards, [name]: { state: 'loading' } };
\t\tconst result = await getTravelrRepo(name);
\t\tcards = {
\t\t\t...cards,
\t\t\t[name]: result.ok ? { state: 'ok', value: result.value } : { state: 'error', error: result.error }
\t\t};
\t}`,
				`\tconst summary = $derived(data.summary.ok ? data.summary.value : null);
\tconst { source, retry: retrySignal, travelrHref, keepFocus } = getContext<PageHost>(PAGE_KEY);
\tconst liveCards = createRepoCards(source, (next) => { cards = next; keepFocus(); });
\tconst openRepo = (name: string, open: boolean) => liveCards.open(name, open);
\tlet lastSummary = untrack(() => summary);
\tlet lastRetry = untrack(() => retrySignal.value);
\t$effect(() => {
\t\tconst snap = summary, n = retrySignal.value;
\t\tuntrack(() => {
\t\t\tif (snap !== lastSummary) { lastSummary = snap; liveCards.onSnapshot(snap); }
\t\t\tif (n !== lastRetry) { lastRetry = n; liveCards.retry(); }
\t\t});
\t});
\tonDestroy(() => liveCards.destroy());`,
			],
			["<svelte:head>\n\t<title>Repositories - Travelr - servr</title>\n</svelte:head>\n\n", ""],
			['<a class="back-link" href="/travelr">', "<a class=\"back-link\" href={travelrHref('/travelr')}>"],
			[
				'<a href="/travelr/repos/{encodeURIComponent(repo.name)}">{repo.name}</a>',
				"<a href={travelrHref(`/travelr/repos/${encodeURIComponent(repo.name)}`)}>{repo.name}</a>",
			],
		],
	],
	[
		"routes/travelr/repos/[name]/+page.svelte",
		[
			[
				"import { refreshAll } from '$app/navigation';\n\timport { privateTitle } from '../../../../lib/client/session-guard.ts';\n\timport { listTravelrProposals, type TravelrIssue, type TravelrWorkstream } from '../../../../lib/client/travelr.ts';",
				`${PAGE_IMPORT}\n\timport type { TravelrIssue, TravelrWorkstream } from '../../../../lib/client/travelr.ts';`,
			],
			[
				"let { data } = $props();",
				"let { data } = $props();\n\tconst { source, refreshAll, travelrHref } = getContext<PageHost>(PAGE_KEY);\n\tconst listTravelrProposals = () => source.proposals();",
			],
			["<svelte:head>\n\t<title>{privateTitle(`${data.name} - Travelr - servr`)}</title>\n</svelte:head>\n\n", ""],
			[
				'<a class="back-link" href="/travelr/repos">',
				"<a class=\"back-link\" href={travelrHref('/travelr/repos')}>",
			],
			[
				'<header class="travelr-head">\n\t\t<a href="/travelr/repos">',
				"<header class=\"travelr-head\">\n\t\t<a href={travelrHref('/travelr/repos')}>",
			],
		],
	],
	[
		"lib/travelr/components/InitiativeInspector.svelte",
		[
			[
				"import { getTravelrInitiative, type TravelrInitiative } from '../../client/travelr.ts';",
				"import { createTreeLoader } from 'roam:live';\n\timport { PAGE_KEY, type PageHost } from 'roam:page';\n\timport { getContext, onDestroy, untrack } from 'svelte';\n\timport type { TravelrInitiative } from '../../client/travelr.ts';",
			],
			[
				"let tree = $derived(lead ? getTravelrInitiative(lead.id) : null);",
				`const { source, retry: retrySignal, travelrHref } = getContext<PageHost>(PAGE_KEY);
\tlet tree = $state<ReturnType<typeof source.initiative> | null>(null);
\tconst trees = createTreeLoader(source, (next) => { tree = next; });
\tlet lastInitiatives = untrack(() => initiatives);
\tlet lastLeadId = untrack(() => lead?.id ?? null);
\tlet lastRetry = untrack(() => retrySignal.value);
\ttrees.load(lastLeadId, false);
\t$effect(() => {
\t\tconst list = initiatives, id = lead?.id ?? null, n = retrySignal.value;
\t\tuntrack(() => {
\t\t\tif (list !== lastInitiatives || id !== lastLeadId) { lastInitiatives = list; lastLeadId = id; trees.load(id, true); }
\t\t\tif (n !== lastRetry) { lastRetry = n; trees.retry(id); }
\t\t});
\t});
\tonDestroy(() => trees.destroy());`,
			],
			["onclick={() => tree = getTravelrInitiative(init.id)}", "onclick={() => trees.load(init.id, false)}"],
			[
				'<a href="/travelr/initiatives/{encodeURIComponent(init.id)}">{init.name}</a>',
				"<a href={travelrHref(`/travelr/initiatives/${encodeURIComponent(init.id)}`)}>{init.name}</a>",
			],
		],
	],
	[
		"lib/travelr/components/InitiativeTree.svelte",
		[
			...withHref(
				"import type { TravelrInitiativeTree, TravelrIssue, TravelrWorkstream } from '../../client/travelr.ts';",
				"const init = $derived(tree.initiative);",
			),
			[
				'<a class="tree-repo-tag" class:is-cross={multi} href="/travelr/repos/{encodeURIComponent(repo)}">{repo}</a>',
				'<a class="tree-repo-tag" class:is-cross={multi} href={travelrHref(`/travelr/repos/${encodeURIComponent(repo)}`)}>{repo}</a>',
			],
			[
				'<a class="tree-ws-name" href="/travelr/repos/{encodeURIComponent(ws.primaryRepo)}">{ws.title}</a>',
				'<a class="tree-ws-name" href={travelrHref(`/travelr/repos/${encodeURIComponent(ws.primaryRepo)}`)}>{ws.title}</a>',
			],
		],
	],
	[
		"lib/travelr/components/RepoMatrix.svelte",
		[
			...withHref(
				"import type { TravelrIssue, TravelrProposal, TravelrRepoCard, TravelrWorkstream } from '../../client/travelr.ts';",
				"const available = $derived(hasIssueSnapshot(read));",
			),
			[
				'<a class="mini-repo-tag" href="/travelr/initiatives/{encodeURIComponent(ws.initiative)}">{ws.initiativeName}</a>',
				'<a class="mini-repo-tag" href={travelrHref(`/travelr/initiatives/${encodeURIComponent(ws.initiative)}`)}>{ws.initiativeName}</a>',
			],
			[
				'<a class="tree-repo-tag is-cross" href="/travelr/repos/{encodeURIComponent(other)}">Also in {other}</a>',
				'<a class="tree-repo-tag is-cross" href={travelrHref(`/travelr/repos/${encodeURIComponent(other)}`)}>Also in {other}</a>',
			],
		],
	],
	[
		"lib/travelr/components/SessionRow.svelte",
		[
			...withHref(
				"import type { TravelrInitiative, TravelrSession } from '../../client/travelr.ts';",
				"const day = $derived(formatDateShort(session.endedAt));",
			),
			[
				'<a class="repo-pill" href="/travelr/repos/{encodeURIComponent(session.repo)}">{session.repo}</a>',
				'<a class="repo-pill" href={travelrHref(`/travelr/repos/${encodeURIComponent(session.repo)}`)}>{session.repo}</a>',
			],
		],
	],
	[
		"lib/travelr/components/VirtualSessions.svelte",
		[
			[
				"\timport { untrack } from 'svelte';\n\timport { get } from 'svelte/store';\n\timport { createVirtualizer } from '@tanstack/svelte-virtual';\n",
				"\timport { sessionRowKeys } from 'roam:live';\n",
			],
			[
				`\tlet scrollEl: HTMLDivElement | undefined = $state();

\tconst virtualizer = createVirtualizer<HTMLDivElement, HTMLLIElement>({
\t\tcount: 0,
\t\tgetScrollElement: () => scrollEl ?? null,
\t\testimateSize: () => 84,
\t\toverscan: 6
\t});

\tconst measureRow = (node: HTMLLIElement | null) => {
\t\tget(virtualizer).measureElement(node);
\t};

\t$effect(() => {
\t\tconst count = items.length;
\t\tconst el = scrollEl ?? null;
\t\tuntrack(() => {
\t\t\tget(virtualizer).setOptions({
\t\t\t\tcount,
\t\t\t\tgetScrollElement: () => el
\t\t\t});
\t\t});
\t});
`,
				"\tconst rowKeys = $derived(sessionRowKeys(items));\n",
			],
			[
				"{#each items as session, i (session.sessionKey + session.endedAt)}",
				"{#each items as session, i (rowKeys[i])}",
			],
			[
				`\t{@const rows = $virtualizer.getVirtualItems()}
\t<div class="virtual-scroll" bind:this={scrollEl}>
\t\t<!-- Keep the measured range in normal flow. SVG spacers need no inline styles. -->
\t\t<svg width="1" height={rows[0]?.start ?? 0} aria-hidden="true"></svg>
\t\t<ol class="session-list" start={(rows[0]?.index ?? 0) + 1}>
\t\t\t{#each rows as row (row.key)}
\t\t\t\t<SessionRow
\t\t\t\t\tsession={items[row.index]} previous={items[row.index - 1] ?? previous}
\t\t\t\t\tinitiative={initiativeFor(items[row.index])} {inspect}
\t\t\t\t\tvirtualIndex={row.index} measure={measureRow}
\t\t\t\t/>
\t\t\t{/each}
\t\t</ol>
\t\t<svg width="1" height={Math.max(0, $virtualizer.getTotalSize() - (rows.at(-1)?.end ?? 0))} aria-hidden="true"></svg>
\t</div>`,
				`\t<div class="virtual-scroll">
\t\t<ol class="session-list">
\t\t\t{#each items as session, i (rowKeys[i])}
\t\t\t\t<SessionRow {session} previous={items[i - 1] ?? previous} initiative={initiativeFor(session)} {inspect} />
\t\t\t{/each}
\t\t</ol>
\t</div>`,
			],
		],
	],
]);

/** Exact patches per servr TypeScript file: wire default `nowMs` of age formatters to the fine-grained live clock. */
const TS_CHANGES = new Map([
	[
		"lib/travelr/format.ts",
		[
			[
				"import type { TravelrInitiativeState, TravelrStage } from '../client/travelr.ts';",
				"import { currentNow } from 'roam:state';\nimport type { TravelrInitiativeState, TravelrStage } from '../client/travelr.ts';",
			],
			[
				"export function formatAge(value: string | null | undefined, nowMs = Date.now()): string {",
				"export function formatAge(value: string | null | undefined, nowMs = currentNow()): string {",
			],
			[
				"export function formatCompactAge(value: string | null | undefined, nowMs = Date.now()): string {",
				"export function formatCompactAge(value: string | null | undefined, nowMs = currentNow()): string {",
			],
		],
	],
]);

/** The modules that stand in for servr's and SvelteKit's. */
const STAND_INS = new Map([
	["roam:live", "live.ts"],
	["roam:page", "page.ts"],
	["roam:state", "state.ts"],
]);

/**
 * Scans servr `.ts` and `.svelte` files for unpatched `document`, `window`, `location`, `session-guard`,
 * `<svelte:head>`, or root-relative link references. `document`, `window`, and `location` are checked only inside
 * `<script>` blocks and `{...}` template expressions (never in visible text, quoted string literals, `a.location`,
 * or `const/let/var location =`). False positives: template literals containing those names (left intact so `${...}`
 * stays scanned) and spaced property access (`a . location.href`). Without a full parser, this guard does not see
 * computed `href` expressions (`href={base + '/x'}`), bracket access (`window['open']`), `<form action="/x">`,
 * `history.`, `localStorage.`, `globalThis.`, bare references (`f(document)`, `const { hash } = window`),
 * `<svelte:window>`/`<svelte:document>`, regex literals with quotes, or later assignments to a shadowed `location`.
 */
const stripJs = (code, blankQuotes) =>
	code.replace(/\/\*[\s\S]*?\*\/|\/\/[^\n]*|"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|`(?:\\.|[^`\\])*`/g, (match) => {
		if (match.startsWith("/*") || match.startsWith("//")) return " ";
		if (blankQuotes && (match[0] === '"' || match[0] === "'")) return '""';
		return match;
	});

const BAD_GLOBAL =
	/(?<!(?<!\.\.)\.)\b(?:document|window|location)\s*\??\.|(?<!\.|\b(?:const|let|var)\s+)\blocation\s*=(?!=)/;
const BAD_SVELTE_MARKUP = /\bhref\s*=\s*(?:["']\/|\{[\s([]*["'`]\/)|<svelte:head\b|session-guard/;

/** Extracts top-level `{...}` expressions from Svelte markup and strips JS comments inside them. */
function svelteExpressions(markup) {
	const exprs = [];
	let out = "";
	for (let i = 0; i < markup.length; i += 1) {
		if (markup[i] !== "{") {
			out += markup[i];
			continue;
		}
		const start = i + 1;
		let depth = 1;
		for (i = start; i < markup.length && depth > 0; i += 1) {
			const ch = markup[i];
			if (ch === "/" && markup[i + 1] === "/") {
				while (i < markup.length && markup[i] !== "\n") i += 1;
			} else if (ch === "/" && markup[i + 1] === "*") {
				i += 2;
				while (i < markup.length && !(markup[i] === "*" && markup[i + 1] === "/")) i += 1;
				i += 1;
			} else if (ch === "'" || ch === '"' || ch === "`") {
				i += 1;
				while (i < markup.length && markup[i] !== ch) {
					if (markup[i] === "\\") i += 1;
					i += 1;
				}
			} else if (ch === "{") depth += 1;
			else if (ch === "}") depth -= 1;
		}
		const inner = stripJs(markup.slice(start, i - (depth === 0 ? 1 : 0)), false);
		exprs.push(inner);
		out += `{${inner}}`;
		i -= 1;
	}
	return { exprs, markup: out };
}

function unpatchedTs(source) {
	return /session-guard/.exec(stripJs(source, false))?.[0] ?? BAD_GLOBAL.exec(stripJs(source, true))?.[0] ?? null;
}

function unpatchedSvelte(source) {
	const scripts = [];
	const noScripts = source
		.replaceAll(/<!--[\s\S]*?-->/g, " ")
		.replace(/<script\b[^>]*>([\s\S]*?)<\/script\b[^>]*>/gi, (_match, body) => {
			scripts.push(body);
			return "";
		});
	const { exprs, markup } = svelteExpressions(noScripts);
	return (
		BAD_SVELTE_MARKUP.exec(markup)?.[0] ??
		scripts.map(unpatchedTs).find(Boolean) ??
		exprs.map((code) => BAD_GLOBAL.exec(stripJs(code, true))?.[0]).find(Boolean) ??
		null
	);
}

/** The two palettes of servr that go together, light and dark. */
const PALETTES = ["torch-light", "torch-dark"];

/** The rules `selector { declarations }` of a style sheet without nested ones. */
const rulesOf = (css) =>
	[...css.replaceAll(/\/\*[\s\S]*?\*\//g, "").matchAll(/([^{}]+)\{([^{}]*)\}/g)].map(([, selector, body]) => ({
		selector: selector.trim(),
		values: new Map(
			body
				.split(";")
				.map((each) => each.trim())
				.filter((each) => each.startsWith("--"))
				.map((each) => [each.slice(0, each.indexOf(":")), each.slice(each.indexOf(":") + 1).trim()]),
		),
	}));

/** Converts a light/dark token pair map into `light-dark(...)` CSS declarations. */
const pairDecls = (light, dark) =>
	[...light].map(([name, value]) => {
		const other = dark.get(name) ?? value;
		return `${name}:${other === value ? value : `light-dark(${value},${other})`}`;
	});

/** servr's theme tokens and Travelr palette tokens on `:host`, switching with Pi Roam's `color-scheme`. */
function tokens() {
	const themeRules = rulesOf(read(join(resolve(servr), "server/web/theme.css")));
	const [themeLight, themeDark] = PALETTES.map((palette) => {
		const ours = themeRules.filter(
			({ selector }) =>
				/^:root(?!\S)|, *:root(?!\S)/.test(selector) || selector.includes(`[data-theme="${palette}"]`),
		);
		const [bare, named] = [true, false].map((is) => ours.filter((rule) => rule.selector.startsWith(":root,") === is));
		return new Map(
			[...bare, ...named].flatMap(({ values }) => [...values]).filter(([name]) => !name.startsWith("--chat-")),
		);
	});
	const travelrRules = rulesOf(read(join(lib, "travelr/travelr.css")));
	const tLight = new Map(
		travelrRules.filter(({ selector }) => selector === ":root").flatMap(({ values }) => [...values]),
	);
	const tDark = new Map(
		travelrRules.filter(({ selector }) => selector.includes("torch-dark")).flatMap(({ values }) => [...values]),
	);
	return `:host{${[...pairDecls(themeLight, themeDark), ...pairDecls(tLight, tDark)].join(";")}}`;
}

/** Removes servr's top-band, nav, theme picker, logout, session-guard, and root error rules from `app.css`. */
function stripServrShell(appCss) {
	const cutBetween = (text, startMarker, endMarker, label) => {
		const start = text.indexOf(startMarker);
		if (start === -1) throw new Error(`app.css: missing start marker for ${label}`);
		const end = text.indexOf(endMarker, start);
		if (end === -1) throw new Error(`app.css: missing end marker for ${label}`);
		return `${text.slice(0, start)}${text.slice(end)}`;
	};
	let out = cutBetween(appCss, "/* Keep the layout while the session check", ":focus-visible {", "session-check");
	out = cutBetween(out, ".band :focus-visible {", "a {", "band-focus-and-skip-link");
	out = cutBetween(out, "/* Wrapper in app.html;", ".shell-main {", "servr-band-and-nav");
	out = cutBetween(out, ".error-card {", ".mute {", "error-card");
	return changed("app.css", out, [
		["\n.fail {\n\tcolor: var(--danger);\n}\n", "\n"],
		["\t.band {\n\t\tpadding: 6px 10px;\n\t}\n", ""],
	]);
}

/** Removes the top-level `:root { ... }` and `:root:is(...torch-dark...) { ... }` blocks from `travelr.css`. */
function stripTravelrRoots(css) {
	const out = css.replace(/^:root\s*\{[\s\S]*?\n\}\s*/m, "").replace(/^:root:is\([\s\S]*?\n\}\s*/m, "");
	if (out.includes(":root")) throw new Error("travelr.css still contains :root after stripping token blocks");
	return out;
}

/** A style sheet of servr for a part of a page: its window is the frame of `mount.ts`. */
const inFrame = (css) =>
	css
		.replaceAll(/:root(?=\[)([^\s{,]*)/g, ":host($1)")
		.replaceAll(":root", ":host")
		.replaceAll(/^body \{/gm, ".scroll {")
		.replaceAll(/html\s*\{\s*scroll-behavior:\s*smooth;\s*\}/g, ".scroll { scroll-behavior: smooth; }")
		.replaceAll(".matrix-row:target", ".matrix-row[data-travelr-target]")
		.replaceAll(/@media \(max-width: (\d+)px\)/g, "@container (max-width: $1px)")
		.replaceAll(/(\d)(?:[sld]?v)(h|w)\b/g, "$1cq$2");

/** The frame: a box that stands for the window, what scrolls in it, and off-screen session row skipping. */
const FRAME = `
:host { display: block; block-size: 100%; min-block-size: 0; }
.frame { block-size: 100%; contain: strict; container-type: size; }
.scroll { block-size: 100%; overflow: auto; }
.virtual-scroll .session-row { margin-left: -24px; padding-left: 24px; content-visibility: auto; contain-intrinsic-size: auto 84px; }
`;

const styles = () => {
	const appCss = stripServrShell(read(join(lib, "app.css")));
	const travelrCss = stripTravelrRoots(readFileSync(join(lib, "travelr/travelr.css"), "utf8"));
	const css = [tokens(), FRAME, inFrame(appCss), inFrame(travelrCss)].join("\n");
	const left = /@media[^{]*(?:width|height)|\d[sld]?v[hw]\b|:root|(?<![-\w])body(?![-\w])/.exec(
		css.replaceAll(/\/\*[\s\S]*?\*\//g, ""),
	);
	if (left !== null) throw new Error(`the styles still name the window: ${left[0]}`);
	return css;
};

const ESM_ENV_VALUES = { BROWSER: "true", DEV: "false", NODE: "false" };

/** Replaces `esm-env` imports via esbuild's AST `define` so dead `if (DEV)` branches drop safely. */
async function foldSvelteEnv(code) {
	// Keep esbuild from rewriting `' \t\n...'` into a raw template literal with trailing whitespace (breaks `git diff --check`).
	const cleaned = code.replace(
		"const whitespace = [...' \\t\\n\\r\\f\\u00a0\\u000b\\ufeff'];",
		"const whitespace = [' ', '\\t', '\\n', '\\r', '\\f', '\\u00a0', '\\u000b', '\\ufeff'];",
	);
	const define = {};
	const stripped = cleaned.replace(/import\s*\{([^}]*)\}\s*from\s*['"]esm-env['"];?/g, (_match, names) => {
		for (const part of names.split(",")) {
			const [imported, local = imported] = part.trim().split(/\s+as\s+/);
			if (imported in ESM_ENV_VALUES) define[local] = ESM_ENV_VALUES[imported];
		}
		return "";
	});
	if (Object.keys(define).length === 0) return stripped;
	const { code: folded } = await transform(stripped, { loader: "js", define });
	return folded;
}

const result = await build({
	absWorkingDir: here,
	entryPoints: ["roam:mount.ts"],
	bundle: true,
	write: false,
	metafile: true,
	format: "iife",
	globalName: "__servrTravelr",
	target: "es2023",
	minify: true,
	legalComments: "inline",
	conditions: ["browser", "production"],
	nodePaths: [nodeModules],
	plugins: [
		{
			name: "servr-travelr",
			setup: ({ onResolve, onLoad, resolve: esResolve }) => {
				onResolve({ filter: /^roam:styles$/ }, () => ({ path: "styles", namespace: "styles" }));
				onLoad({ filter: /.*/, namespace: "styles" }, async () => {
					const { code } = await transform(styles(), { loader: "css", minify: true });
					return { contents: code, loader: "text" };
				});
				onLoad({ filter: /.*/, namespace: "empty-css" }, () => ({ contents: "", loader: "js" }));

				const standIn = (key) => ({ path: STAND_INS.get(key), namespace: "roam" });
				onResolve({ filter: /^roam:mount\.ts$/ }, () => ({ path: "mount.ts", namespace: "roam" }));
				onResolve({ filter: /^roam:/ }, ({ path }) => standIn(path));
				onResolve({ filter: /^\.{1,2}\//, namespace: "roam" }, ({ path, importer }) => ({
					path: posix.normalize(posix.join(posix.dirname(importer), path)),
					namespace: "roam",
				}));
				onLoad({ filter: /\.ts$/, namespace: "roam" }, ({ path: rel }) => ({
					contents: readFileSync(join(here, "src", rel), "utf8"),
					loader: "ts",
				}));
				onResolve({ filter: /^svelte\/reactivity$/ }, () => ({
					path: "svelte/src/reactivity/create-subscriber.js",
					namespace: "pkg",
				}));
				onResolve({ filter: /^servr-route:/ }, ({ path }) => ({
					path: `routes/${path.slice("servr-route:".length)}`,
					namespace: "servr",
				}));

				// Resolve relative imports inside servr's source tree using canonical POSIX paths (path-independent).
				onResolve({ filter: /^\.{1,2}\//, namespace: "servr" }, ({ path, importer }) => {
					const rel = posix.normalize(posix.join(posix.dirname(importer), path));
					if (rel.endsWith("travelr.css")) return { path: "empty-css", namespace: "empty-css" };
					if (rel === "lib/client/travelr.ts") {
						throw new Error(`${importer}: unpatched runtime import of ${rel}`);
					}
					return { path: rel, namespace: "servr" };
				});

				// Canonicalize every node_modules import under `pkg:` so bundle bytes never depend on `servr`'s folder.
				const resolvePkg = async (specifier, resolveDir, kind) => {
					const res = await esResolve(specifier, { resolveDir, kind, pluginData: { raw: true } });
					if (res.errors.length > 0) return { errors: res.errors };
					const rel = toPosix(relative(nodeModules, res.path));
					if (rel.startsWith("..")) return { path: res.path, sideEffects: res.sideEffects };
					return {
						path: rel,
						namespace: "pkg",
						sideEffects: rel.endsWith("/custom-element.js") ? false : res.sideEffects,
					};
				};
				onResolve({ filter: /^[^./]/ }, async (args) => {
					if (args.pluginData?.raw) return undefined;
					const resolveDir = args.namespace === "pkg" ? dirname(join(nodeModules, args.importer)) : app;
					return resolvePkg(args.path, resolveDir, args.kind);
				});
				onResolve({ filter: /^\.{1,2}\//, namespace: "pkg" }, (args) =>
					resolvePkg(args.path, dirname(join(nodeModules, args.importer)), args.kind),
				);

				onLoad({ filter: /.*/, namespace: "pkg" }, async ({ path }) => ({
					contents: await foldSvelteEnv(readFileSync(join(nodeModules, path), "utf8")),
					loader: "js",
				}));

				onLoad({ filter: /\.ts$/, namespace: "servr" }, ({ path: rel }) => {
					const text = read(join(src, rel));
					const patches = TS_CHANGES.get(rel);
					const source = patches === undefined ? text : changed(rel, text, patches);
					const bad = unpatchedTs(source);
					if (bad !== null) throw new Error(`${rel}: unpatched window/router reference: ${bad}`);
					return { contents: source, loader: "ts" };
				});

				onLoad({ filter: /\.svelte$/, namespace: "servr" }, ({ path: rel }) => {
					const text = read(join(src, rel));
					const patches = SVELTE_CHANGES.get(rel);
					const source = patches === undefined ? text : changed(rel, text, patches);
					const bad = unpatchedSvelte(source);
					if (bad !== null) throw new Error(`${rel}: unpatched window/router/link reference: ${bad}`);
					const { js, css } = compile(source, {
						filename: rel,
						generate: "client",
						css: "external",
						dev: false,
						runes: true,
					});
					if (css !== null && css.code.trim() !== "") {
						throw new Error(`${rel}: component brings its own CSS`);
					}
					return { contents: js.code, loader: "js" };
				});
			},
		},
	],
});
const [output] = result.outputFiles;
const digest = createHash("sha256");
for (const [name, text] of [...used].sort(([a], [b]) => (a < b ? -1 : 1))) digest.update(`${name}\0${text}\0`);
const head = `// Generated by travelr-ui/build.mjs. Do not edit.
// From servr's Travelr pages (tenant-pi, packages/servr), sources sha256 ${digest.digest("hex").slice(0, 16)}, with Svelte ${VERSION}.
//
${bundleLicenses(result.metafile, nodeModules)}
// biome-ignore-all lint: generated
// biome-ignore-all assist: generated
// biome-ignore format: generated
export const { mountTravelr } = (() => {
`;
const foot = "return __servrTravelr;\n})();\n";
const target = join(here, "travelr-ui.js");
const text = `${head}${output.text}${foot}`;
if (mode === "--check") {
	if (readFileSync(target, "utf8") !== text) {
		console.error("travelr-ui.js is not what this servr gives: run travelr-ui/build.mjs without --check");
		process.exit(1);
	}
} else writeFileSync(target, text);
console.log(`travelr-ui.js: ${text.length} bytes from ${used.size} files of servr`);
