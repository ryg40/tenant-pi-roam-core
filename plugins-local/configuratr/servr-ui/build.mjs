// Builds `configuratr-ui.js` from servr's own Configuratr page: its Svelte components, its matrix and draft logic,
// its safe Markdown explanation renderer (using Pi Roam's host `marked`) and its styles.
//
//   node servr-ui/build.mjs <folder packages/servr of tenant-pi> [--check]
//
// It needs `npm ci` in <packages/servr>/app (Svelte) and at the root of this repository (esbuild). `--check` writes
// nothing and fails when the file is not the one that this servr gives.
//
// servr's page is alone in its window and talks to its server. Here it is a part of the Pi's page and talks to the
// plugin. So each place where it reaches for the window or the server is changed below, by its exact text: a servr that
// changed one of them stops the build, and nobody ships a page that is half changed.

import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { build, transform } from "esbuild";
import { bundleLicenses } from "../../../scripts/bundle-licenses.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const [servr, mode] = process.argv.slice(2);
if (servr === undefined || (mode !== undefined && mode !== "--check")) {
	console.error("usage: node servr-ui/build.mjs <packages/servr> [--check]");
	process.exit(2);
}
const servrRoot = resolve(servr);
const app = resolve(servrRoot, "app");
const appNodeModules = join(app, "node_modules");
const lib = join(app, "src/lib");
const web = resolve(servrRoot, "server/web");
const require = createRequire(join(app, "package.json"));
const { compile, compileModule, VERSION } = require("svelte/compiler");

/** Every servr file allowed into this bundle; any new servr file stops the build with its name. */
const KNOWN_SERVR = new Set([
	"app/src/lib/app.css",
	"app/src/lib/client/configuratr.ts",
	"app/src/lib/client/http.ts",
	"app/src/lib/configuratr/Configuratr.svelte",
	"app/src/lib/configuratr/Control.svelte",
	"app/src/lib/configuratr/Explanation.svelte",
	"app/src/lib/configuratr/KnownValue.svelte",
	"app/src/lib/configuratr/Matrix.svelte",
	"app/src/lib/configuratr/SaveBox.svelte",
	"app/src/lib/configuratr/Sheet.svelte",
	"app/src/lib/configuratr/configuratr.css",
	"app/src/lib/configuratr/drafts.ts",
	"app/src/lib/configuratr/known.ts",
	"app/src/lib/configuratr/markdown.ts",
	"app/src/lib/configuratr/matrix.ts",
	"app/src/lib/configuratr/tools.ts",
	"app/src/lib/configuratr/types.ts",
	"server/web/chat-markdown.js",
	"server/web/theme.css",
]);

const isServrSource = (path) =>
	(path === servrRoot || path.startsWith(`${servrRoot}${sep}`)) &&
	path !== appNodeModules &&
	!path.startsWith(`${appNodeModules}${sep}`);

/** The files of servr that went into the build, with their text. */
const used = new Map();
const read = (path) => {
	const rel = relative(servrRoot, path).replaceAll("\\", "/");
	if (!KNOWN_SERVR.has(rel)) throw new Error(`${rel}: unknown servr file; review before bundling`);
	const text = readFileSync(path, "utf8");
	used.set(rel, text);
	return text;
};

/** Replaced servr files pinned by sha256 so an upstream check or outcome change stops the build. */
const PINNED_STAND_INS = [
	["app/src/lib/client/configuratr.ts", "70b3553771991245cbdd747de9d642e9a6291fa0ab22b35dd1c89eaf6e6ac3cc"],
	["app/src/lib/client/http.ts", "28816c789db8bd27f38d3b287dd667dc3d55db8893b3fa245ed970087d3eb67a"],
	["app/src/lib/configuratr/markdown.ts", "59ac21886c96b3a80e8efbd2ae71068de02c011c2bd713676b088c2bfdb62e51"],
];
for (const [rel, expected] of PINNED_STAND_INS) {
	const text = read(resolve(servrRoot, rel));
	const actual = createHash("sha256").update(text).digest("hex");
	if (actual !== expected) {
		throw new Error(`${rel}: sha256 ${actual} does not match pinned ${expected}; review stand-in before updating`);
	}
}

/** `text` with each `[from, to]`; `from` has to be in it exactly once. */
const changed = (name, text, changes) =>
	changes.reduce((now, [from, to]) => {
		const parts = now.split(from);
		if (parts.length !== 2) throw new Error(`${name}: ${parts.length - 1} places instead of 1 for:\n${from}`);
		return parts.join(to);
	}, text);

/** Stops the build if any servr source still reaches for the browser window, network, dynamic href, unguarded Svelte host tags, or snapshot upload. */
const FORBIDDEN_SERVR =
	/(?<!svelte:)(?<![.\w$])(?:document|window|location|history|localStorage|sessionStorage|globalThis)\b|\b(?:self|navigator)\s*(?:\?\.|\.|\[)|\b(?:fetch|sendBeacon|addEventListener|matchMedia)\s*\(|\b(?:XMLHttpRequest|WebSocket|EventSource)\b|(?<![.\w$])import\s*\(|href\s*=\s*(?:["']\/|\{)|<svelte:(?:document|head)\b|<svelte:window\b(?!\s+onpointerdown=\{pressed\}\s*\/>)|\bsnapshotButton\b|\btakeSnapshot\b|Save snapshot/;

function assertCleanServr(name, source) {
	const stripped = source
		.replaceAll(/<!--[\s\S]*?-->/g, "")
		.replaceAll(/\/\*[\s\S]*?\*\//g, "")
		.replaceAll(/^\s*\/\/.*$/gm, "");
	const hit = FORBIDDEN_SERVR.exec(stripped);
	if (hit !== null) throw new Error(`${name}: unexpected servr browser/network/snapshot reference: ${hit[0]}`);
}

/** Control kinds handled by `partialValueLock` in `matrix.ts`; a new servr kind stops the build. */
const KNOWN_CONTROL_KINDS = new Set(["switch", "choice", "number", "text", "tools", "list", "levels", "role"]);

function assertKnownControlKinds(source) {
	const match = /export type Control\s*=([\s\S]*?);(?=\r?\nexport\b)/.exec(source);
	if (match === null) throw new Error("matrix.ts: could not locate export type Control");
	const kinds = [...match[1].matchAll(/\bkind:\s*['"]([^'"]+)['"]/g)].map((m) => m[1]);
	if (kinds.length === 0) throw new Error("matrix.ts: no Control kinds found");
	for (const kind of kinds) {
		if (!KNOWN_CONTROL_KINDS.has(kind)) throw new Error(`matrix.ts: unknown Control kind: ${kind}`);
	}
}

const CONFIGURATR_CHANGES = [
	[
		"import { onMount, tick, untrack } from 'svelte';",
		"import { getContext, onMount, tick, untrack } from 'svelte';\nimport { withExtras } from 'roam:extras';\nimport { FRAME } from 'roam:frame';\nimport { MatrixState } from 'roam:matrix-state';\nimport { byId, cellChanged, focusTarget, MOUNT, type MountState, registerMount, restoreNotice } from 'roam:page';\nimport type { ExtraData } from 'roam:types';",
	],
	[
		`	import {
		getConfiguratrExplanation,
		getConfiguratrInventory,
		getConfiguratrKnown,
		takeSnapshot,
		type SaveKind,
		type ConfiguratrInventory
	} from '../client/configuratr.ts';`,
		`	import {
		getConfiguratrExplanation,
		getConfiguratrInventory,
		getConfiguratrKnown,
		type SaveKind,
		type ConfiguratrInventory
	} from '../client/configuratr.ts';`,
	],
	[
		"sendDraft, shownGroups, startRead, startSave, type CellRecords, type Draft, type DraftValue",
		"sendDraft, shownGroups, startRead, startSave, type CellRecord, type CellRecords, type Draft, type DraftValue",
	],
	[
		"let { first }: { first: ConfiguratrInventory } = $props();",
		"let { first, extra = null }: { first: ConfiguratrInventory; extra?: ExtraData | null } = $props();\n\tconst frame = getContext<HTMLElement>(FRAME);\n\tconst mountState = getContext<MountState>(MOUNT);\n\tconst ms = new MatrixState();",
	],
	[
		"let data = $state.raw<ConfiguratrInventory>(untrack(() => first));\n\tlet records = $state.raw<CellRecords>({});\n\tconst groups = $derived(shownGroups(data, records));",
		`let data = $state.raw<ConfiguratrInventory>(untrack(() => first));
	let extras = $state.raw<ExtraData | null>(untrack(() => extra));
	let records = $state.raw<CellRecords>({});
	// Only confirmed entries affect shownGroups; draft/preview edits keep the same reference so zero rows rebuild.
	let prevConfirmed: CellRecords = {};
	const confirmed = $derived.by(() => {
		let same = true;
		let count = 0;
		for (const id of Object.keys(records)) {
			const c = records[id]?.confirmed ?? null;
			if (c !== null) {
				count += 1;
				if (prevConfirmed[id]?.confirmed !== c) same = false;
			}
		}
		if (same && count === Object.keys(prevConfirmed).length) return prevConfirmed;
		const next: Record<string, CellRecord> = {};
		for (const id of Object.keys(records)) {
			if (records[id]?.confirmed) next[id] = records[id]!;
		}
		prevConfirmed = next;
		return prevConfirmed;
	});
	const baseGroups = $derived(shownGroups(data, confirmed));
	const groups = $derived(withExtras(baseGroups, extras));`,
	],
	[
		`	async function explain(id: string) {
		const known = untrack(() => explained[id]);
		if (known && known.kind !== 'error') return;
		explained[id] = { kind: 'loading' };
		const answer = await getConfiguratrExplanation(id);`,
		`	let disposed = false;
	let explainGen = $state(0);

	async function explain(id: string) {
		const known = untrack(() => explained[id]);
		if (known && known.kind !== 'error') return;
		const mine = explainGen;
		explained[id] = { kind: 'loading' };
		const answer = await getConfiguratrExplanation(id, { source: mountState.source });
		if (disposed || mine !== explainGen) return;`,
	],
	[
		"\t\texplained[id] = { kind: 'ok', value: answer.value, html };",
		"\t\tif (disposed || mine !== explainGen) return;\n\t\texplained[id] = { kind: 'ok', value: answer.value, html };",
	],
	[
		"\tif (tab === 'guide' && row) for (const id of row.explain) void explain(id);",
		"\tvoid explainGen;\n\t\tif (tab === 'guide' && row) for (const id of row.explain) void explain(id);",
	],
	[
		// biome-ignore lint/suspicious/noTemplateCurlyInString: exact source snippet from servr
		"void tick().then(() => document.getElementById(`row:${id}`)?.focus());",
		// biome-ignore lint/suspicious/noTemplateCurlyInString: replacement source snippet for servr
		"void tick().then(() => { if (!disposed) byId(frame, `row:${id}`)?.focus(); });",
	],
	[
		`async function reveal() {
		let id: string;
		try {
			id = decodeURIComponent(location.hash.slice(1));
		} catch {
			return;
		}
		const found = rows.find((one) => one.id === \`module:\${id.slice(2)}\`) ?? rows.find((one) => one.explain[0] === id);
		if (id.startsWith('x-') && found) {
			select(found);
			tab = 'guide';
		}
		await tick();
		document.getElementById(id.startsWith('x-') ? \`row:\${found?.id}\` : id)?.scrollIntoView({ block: 'start' });
	}`,
		`async function reveal(id: string, moveFocus = true) {
		if (disposed || !id) return;
		const found = rows.find((one) => one.id === \`module:\${id.slice(2)}\`) ?? rows.find((one) => one.explain[0] === id);
		if (id.startsWith('x-') && found) {
			select(found);
			tab = 'guide';
		}
		await tick();
		if (disposed) return;
		const target = byId(frame, id.startsWith('x-') ? \`row:\${found?.id}\` : id);
		target?.scrollIntoView({ block: 'start' });
		if (moveFocus) focusTarget(id.startsWith('x-') && found ? (byId(frame, 'cfm-sheet-title') ?? target) : target);
	}`,
	],
	[
		`onMount(() => {
		if (!narrow.current && rows[0]) select(rows[0]);
		void readKnown();
		if (location.hash) void reveal();
	});`,
		`onMount(() => {
		const stop = registerMount(
			mountState,
			frame,
			(nextData, nextExtras, goodRead = true) => {
				if (disposed) return;
				const prevData = data;
				data = nextData;
				extras = nextExtras;
				if (!goodRead || Object.keys(records).length === 0) return;
				// A confirmed value ends on the first good read after it (also with the same data) and never on a failed read.
				// Drafts, their bases, failures and running saves stay unless their underlying cell changed. Another list of
				// known values is no change of a cell.
				let prevRaw: ReturnType<typeof shownGroups> | null = null;
				let nextRaw: ReturnType<typeof shownGroups> | null = null;
				const subset: Record<string, CellRecord> = {};
				const kept: Record<string, CellRecord> = {};
				let settled = false;
				for (const [id, record] of Object.entries(records)) {
					const keep =
						record.pending?.kind === 'save' ||
						((isChanged(record.draft) || record.failure !== null) &&
							!cellChanged(
								findCell((prevRaw ??= shownGroups({ ...prevData, known: undefined }, {})), id),
								findCell((nextRaw ??= shownGroups({ ...nextData, known: undefined }, {})), id)
							));
					if (keep) {
						if (record.confirmed !== null) settled = true;
						kept[id] = record.confirmed !== null ? { ...record, confirmed: null } : record;
					} else subset[id] = record;
				}
				if (Object.keys(subset).length === 0) {
					if (settled) records = kept;
					return;
				}
				const done = finishRead(subset, subset, nextData);
				const matches = done.matches.map((id) => records[id].name);
				records = { ...kept, ...done.records };
				if (openId !== null && done.matches.includes(openId)) openId = null;
				for (const draft of done.recheck) void check(draft);
				if (matches.length) readBack = \`\${matches.join(', ')}: The file now holds your value.\`;
				if (done.removed.length) gone = [...gone, ...done.removed.map(draftText)];
			},
			(id) => void reveal(id, true),
			escaped
		);
		if (!narrow.current && rows[0]) select(rows[0]);
		const start = mountState.initialSection;
		if (start) void reveal(start, false);
		return () => {
			disposed = true;
			for (const timer of timers.values()) clearTimeout(timer);
			timers.clear();
			stop();
		};
	});`,
	],
	[
		"let notice = $state.raw<{ id: string; kind: SaveKind; note: string } | null>(null);",
		"let notice = $state.raw<{ id: string; kind: SaveKind; note: string; reload?: boolean } | null>(null);\n\tconst restoreAlert = () => notice?.id === '' && notice.kind === 'partial';",
	],
	[
		"\t\trecords = next;\n\t\tdismiss();",
		"\t\trecords = next;\n\t\treadBack = '';\n\t\tif (!restoreAlert()) notice = null;",
	],
	[
		`	async function check(draft: Draft) {
		clearTimeout(timers.get(draft.cell.id));
		const view = await previewDraft(draft, data.skillsVersion ?? '');
		records = previewed(records, draft, view);
	}`,
		`	async function check(draft: Draft) {
		clearTimeout(timers.get(draft.cell.id));
		timers.delete(draft.cell.id);
		if (disposed) return;
		const view = await previewDraft(draft, data.skillsVersion ?? '', { source: mountState.source });
		if (disposed) return;
		records = previewed(records, draft, view);
	}`,
	],
	[
		`	function cancel(id: string) {
		if (records[id]?.pending?.kind === 'save') return;
		if (openId === id) openId = null;
		clearTimeout(timers.get(id));
		records = cancelDraft(records, id);
	}`,
		`	function cancel(id: string) {
		if (records[id]?.pending?.kind === 'save') return;
		if (openId === id) openId = null;
		clearTimeout(timers.get(id));
		timers.delete(id);
		records = cancelDraft(records, id);
	}`,
	],
	[
		`		const result = await sendDraft(draft);
		records = finishSave(records, id, result);`,
		`		const result = await sendDraft(draft, { source: mountState.source });
		if (disposed) return;
		records = finishSave(records, id, result);`,
	],
	[
		"\t\tif (mine === saveGeneration) notice = { id, kind: result.kind, note: result.note };\n\t\tawait reload();\n\t}",
		`\t\tif (mine === saveGeneration && !restoreAlert()) notice = { id, kind: result.kind, note: result.note };
		await reload(true);
	}

	async function restore(fileLabel: string, id: string) {
		const mine = ++saveGeneration;
		if (restoreAlert()) notice = null;
		const answer = await mountState.source.saveBack(id);
		if (disposed) return answer;
		const next = restoreNotice(fileLabel, answer);
		if (next.kind === 'partial' || (mine === saveGeneration && !restoreAlert())) notice = { id: '', ...next };
		if (next.kind !== 'partial') await reload(true);
		return answer;
	}`,
	],
	["async function reload() {", "async function reload(afterSave = false) {\n\t\tconst noticeAtStart = notice;"],
	[
		`		const next = await getConfiguratrInventory();
		if (mine !== reloadGeneration) return;`,
		`		const next = await getConfiguratrInventory({ source: mountState.source, afterSave });
		if (disposed || mine !== reloadGeneration) return;`,
	],
	[
		"\t\treadError = null;\n",
		"\t\treadError = null;\n\t\tif (!afterSave && notice === noticeAtStart && notice?.reload) notice = null;\n",
	],
	[
		"data = fresh;\n\t\trecords = done.records;",
		"data = fresh;\n\t\textras = mountState.source.extras();\n\t\texplainGen += 1;\n\t\texplained = {};\n\t\trecords = done.records;",
	],
	[
		`	// A resize can turn the docked sheet into a modal while a popover is open.
	$effect(() => {
		if (narrow.current && row) openId = null;
	});`,
		`	// Keep per-cell and per-row O(1) signals synced before DOM updates flush.
	$effect.pre(() => {
		ms.syncRecords(records);
		ms.syncOpen(openId);
		ms.syncSaved(notice?.kind === 'saved' ? notice.id : null);
		ms.syncSelected(selected);
	});

	// A resize can turn the docked sheet into a modal while a popover is open.
	$effect(() => {
		if (narrow.current && row) openId = null;
	});`,
	],
	[
		`function pressed(event: PointerEvent) {
		if (openId === null || !(event.target instanceof Element)) return;
		if (event.target.closest('.cfm-pop, .cfm-cell')) return;
		if (event.target.closest('.cfm-sheet') || !isChanged(records[openId]?.draft)) openId = null;
	}`,
		`function pressed(event: PointerEvent) {
		if (openId === null) return;
		const target = event.composedPath()[0];
		if (!(target instanceof Element) || !frame.contains(target)) return;
		if (target.closest('.cfm-pop, .cfm-cell')) return;
		if (target.closest('.cfm-sheet') || !isChanged(records[openId]?.draft)) openId = null;
	}`,
	],
	[
		`function escaped(event: KeyboardEvent) {
		if (event.key !== 'Escape' || event.defaultPrevented || openId === null || (narrow.current && row)) return;
		if (event.target instanceof Element && event.target.closest('.cfm-pop')) cancel(openId);
		else openId = null;
	}`,
		`function escaped(event: KeyboardEvent) {
		if (event.key !== 'Escape' || event.defaultPrevented || openId === null || (narrow.current && row)) return;
		if (!event.composedPath().includes(frame)) return;
		event.preventDefault();
		event.stopPropagation();
		const target = event.composedPath()[0];
		if (target instanceof Element && target.closest('.cfm-pop')) cancel(openId);
		else openId = null;
	}`,
	],
	[
		`	// ---------------------------------------------------------------------------
	// The snapshot button of the local page
	// ---------------------------------------------------------------------------
	let snapBusy = $state(false);
	let snapText = $state<string | null>(null);

	async function snapshot() {
		snapBusy = true;
		snapText = 'Uploading the snapshot...';
		try {
			snapText = await takeSnapshot();
		} finally {
			snapBusy = false;
		}
	}

	const utc = (time: string) => time.replace('T', ' ').replace('Z', ' UTC');
	// The state line of the snapshot button (snapshot_html of configuratr_page.py).
	const snapState = $derived.by(() => {
		const button = data.snapshotButton;
		if (!button) return '';
		const last = button.last ? \`Last snapshot \${utc(button.last)}.\` : 'No snapshot yet.';
		const failed = button.error ? \` The last upload failed: \${button.error}\` : '';
		return \`\${last}\${failed} \${
			button.slug
				? \`It replaces the artifact \${button.slug}; each save of this page makes one too.\`
				: 'No snapshot slug is set: the button makes a new artifact, and a save makes none.'
		}\`;
	});`,
		"",
	],
	[
		"<svelte:window onpointerdown={pressed} onkeydown={escaped} onhashchange={() => void reveal()} />",
		"<svelte:window onpointerdown={pressed} />",
	],
	[
		`			<span>Inventory read {data.time}</span>
			{#each data.hosts as host (host.name)}
				{#if 'url' in host}
					<span>Other host <a href={host.url} rel="noopener noreferrer" data-sveltekit-reload>{host.name}</a></span>
				{:else if host.state !== 'ok'}
					<span>Other host {host.name}: no snapshot ({host.state === 'archived' ? 'archived' : 'not in this store'})</span>
				{:else}
					<span
						>Other host <a href="/v/{host.slug}" data-sveltekit-reload>{host.name}</a>, snapshot {host.time ? utc(host.time) : 'time unknown'}</span
					>
				{/if}
			{/each}
		</p>
		{#if data.edit && data.snapshotButton}
			<button type="button" class="cfm-btn" title={snapState} disabled={snapBusy} onclick={snapshot}>Save snapshot</button>
		{/if}
	</header>
	{#if snapText !== null}<p class="cfm-note" role="status">{snapText}</p>{/if}`,
		`			<span>Inventory read {data.time}</span>
		</p>
		<button type="button" class="cfm-btn" disabled={reading} onclick={editing.recheck}>Reload</button>
	</header>`,
	],
	[
		"<Matrix {groups} harnesses={data.harnesses} labels={data.harnessLabels} {selected} {editing} onOpen={openCell} onClose={() => (openId = null)} onSelect={select} />",
		"<Matrix {groups} harnesses={data.harnesses} labels={data.harnessLabels} {ms} {editing} onOpen={openCell} onClose={() => (openId = null)} onSelect={select} />",
	],
	[
		"\t\t\t\t{explained}\n\t\t\t\tonTab={(next) => (tab = next)}",
		"\t\t\t\t{explained}\n\t\t\t\textra={extras}\n\t\t\t\tonRestore={restore}\n\t\t\t\tonReload={() => void reload()}\n\t\t\t\tonTab={(next) => (tab = next)}",
	],
	[
		"{#if data.edit && data.snapshotButton}<li>{snapState}</li>{/if}",
		"{#if extras}<li>Last saves lists up to 10 readable copies of each settings file and the Herdr role table and takes one back after a preview.</li>{/if}",
	],
	[
		`<button type="button" class="cfm-btn" onclick={dismiss}>Close</button>`,
		`{#if notice?.reload}<button type="button" class="cfm-btn" disabled={reading} onclick={editing.recheck}>Reload</button>{/if}<button type="button" class="cfm-btn" onclick={dismiss}>Close</button>`,
	],
];

const MATRIX_CHANGES = [
	[
		"import { tick } from 'svelte';\n\timport Control from './Control.svelte';\n\timport { cellBusy, draftValue, isChanged, openDraft, type CellRecord } from './drafts.ts';\n\timport type { ConfiguratrHarness } from '../client/configuratr.ts';\n\timport { cellsOf, isReadOnly, matchesCell, notKnown, type Cell, type Group, type Harness, type Row } from './matrix.ts';",
		"import { tick } from 'svelte';\n\timport type { MatrixState } from 'roam:matrix-state';\n\timport { isFocusedInOrBody } from 'roam:page';\n\timport Control from './Control.svelte';\n\timport { draftValue, openDraft } from './drafts.ts';\n\timport type { ConfiguratrHarness } from '../client/configuratr.ts';\n\timport { cellsOf, isReadOnly, notKnown, type Cell, type Group, type Harness, type Row } from './matrix.ts';",
	],
	["\t\tlabels,\n\t\tselected,\n\t\tediting,", "\t\tlabels,\n\t\tms,\n\t\tediting,"],
	["\t\tselected: string | null;", "\t\tms: MatrixState;"],
	[
		`	// The records of a cell: its own, and the ones of its entries (modelThinkingLevels).
	const some = (cell: Cell, test: (record: CellRecord) => boolean) =>
		Object.values(editing.records).some((record) => record.at === cell.id && test(record));
	const hasDraft = (cell: Cell) => some(cell, ({ draft }) => isChanged(draft));
	const isUnknown = (cell: Cell) => some(cell, ({ failure }) => failure?.kind === 'unknown');
	const failureOf = (cell: Cell) =>
		Object.values(editing.records).find(({ at, failure }) => at === cell.id && failure && failure.kind !== 'unknown')?.failure?.note;
	const isSaved = (cell: Cell) => matchesCell(cell, editing.saved?.id);`,
		`	// Per-cell reactive state: only the changed cell's box updates, never the rest of the matrix.
	const hasDraft = (cell: Cell) => ms.cell(cell.id).hasDraft;
	const isUnknown = (cell: Cell) => ms.cell(cell.id).unknown;
	const failureOf = (cell: Cell) => ms.cell(cell.id).failure;
	const isSaved = (cell: Cell) => ms.cell(cell.id).saved;`,
	],
	[
		"if (isReadOnly(row)) return { sign: 'RO', words: 'Read-only', tone: '' };",
		"if (row.section === 'saves') return { sign: '↺', words: 'Last saves', tone: '' };\n\t\tif (isReadOnly(row)) return { sign: 'RO', words: 'Read-only', tone: '' };",
	],
	[
		`	function clicked(row: Row, cell: Cell) {
		if (inSheet(cell) || some(cell, ({ id, failure }) => id !== cell.id && !!failure)) onSelect(row);
		else if (editing.openId === cell.id) onClose();
		else onOpen(row, cell);
	}`,
		`	function clicked(row: Row, cell: Cell) {
		const cs = ms.cell(cell.id);
		if (row.section === 'saves' || inSheet(cell) || cs.childFailure) onSelect(row);
		else if (cs.open) onClose();
		else onOpen(row, cell);
	}`,
	],
	[
		"if (node.contains(document.activeElement) || document.activeElement === document.body) button?.focus();",
		"if (isFocusedInOrBody(node)) button?.focus();",
	],
	[
		`{#snippet chip(row: Row, cell: Cell)}
	{@const draft = hasDraft(cell)}
	{@const own = editing.records[cell.id]?.draft}
	{@const unknown = isUnknown(cell)}
	{@const status = unknown ? 'Save result unknown' : full(cell)}
	{@const failure = failureOf(cell)}
	{@const locked = cell.access.kind === 'lock'}
	{@const odd = draft || unknown ? '' : notKnown(cell)}
	{@const now = own && isChanged(own) ? draftValue(own) : cell}`,
		`{#snippet chip(row: Row, cell: Cell)}
	{@const cs = ms.cell(cell.id)}
	{@const draft = cs.hasDraft}
	{@const own = cs.ownDraft}
	{@const unknown = cs.unknown}
	{@const status = unknown ? 'Save result unknown' : full(cell)}
	{@const failure = cs.failure}
	{@const locked = cell.access.kind === 'lock'}
	{@const odd = draft || unknown ? '' : notKnown(cell)}
	{@const now = own && draft ? draftValue(own) : cell}`,
	],
	[
		"class:cfm-just={isSaved(cell) && !draft && !failure && !unknown}",
		"class:cfm-just={cs.saved && !draft && !failure && !unknown}",
	],
	["aria-expanded={editing.openId === cell.id}", "aria-expanded={cs.open}"],
	["{#if editing.openId === cell.id}", "{#if cs.open}"],
	["{#if failure && editing.records[cell.id]?.failure?.kind === 'partial'}", "{#if failure && cs.partialFailure}"],
	["disabled={cellBusy(editing.records[cell.id])}", "disabled={cs.busy}"],
	[
		`			{#each group.rows as row (row.id)}
				{@const state = stateOf(row)}
				<tr class="cfm-row" class:cfm-differs={row.differs} class:cfm-selected={selected === row.id}>
					<th scope="row">
						<button type="button" class="cfm-name" id="row:{row.id}" aria-pressed={selected === row.id} title={row.path || row.label} onclick={() => onSelect(row)}`,
		`			{#each group.rows as row (row.id)}
				{@const state = stateOf(row)}
				{@const rs = ms.row(row.id)}
				<tr class="cfm-row" class:cfm-differs={row.differs} class:cfm-selected={rs.selected}>
					<th scope="row">
						<button type="button" class="cfm-name" id="row:{row.id}" aria-pressed={rs.selected} title={row.path || row.label} onclick={() => onSelect(row)}`,
	],
];

const SHEET_CHANGES = [
	[
		"import Control from './Control.svelte';",
		"import { tick } from 'svelte';\n\timport CopiesPanel from 'roam:copies';\n\timport { writableFilesOf } from 'roam:extras';\n\timport { openDialog } from 'roam:page';\n\timport type { BackSaveResult, ExtraData } from 'roam:types';\n\timport Control from './Control.svelte';",
	],
	[
		"\t\texplained,\n\t\tonTab,\n\t\tonClose\n\t}: {",
		"\t\texplained,\n\t\textra = null,\n\t\tonRestore,\n\t\tonReload = () => {},\n\t\tonTab,\n\t\tonClose\n\t}: {",
	],
	[
		"\t\texplained: Readonly<Record<string, ExplanationState>>;\n\t\tonTab: (tab: Tab) => void;",
		"\t\texplained: Readonly<Record<string, ExplanationState>>;\n\t\textra?: ExtraData | null;\n\t\tonRestore: (fileLabel: string, id: string) => Promise<BackSaveResult>;\n\t\tonReload?: () => void;\n\t\tonTab: (tab: Tab) => void;",
	],
	[
		"const KINDS = { settings: 'Setting', skills: 'Skill', models: 'Herdr model', modules: 'Module' } as const;",
		"const KINDS = { settings: 'Setting', skills: 'Skill', models: 'Herdr model', modules: 'Module', hooks: 'Hook', accounts: 'Account', saves: 'Last saves' } as const;",
	],
	[
		"let model = $state('');\n\tlet level = $state('');",
		`let model = $state('');
	let level = $state('');
	const writable = $derived(writableFilesOf(row, harnesses, extra));
	let pickedCopy = $state<{ rowId: string; file: string } | null>(null);
	const activeCopy = $derived(
		row.section === 'saves'
			? (writable[0]?.state === 'ok' ? writable[0] : null)
			: pickedCopy?.rowId === row.id
				? (writable.find((entry) => entry.file === pickedCopy.file) ?? null)
				: null
	);
	function leaveCopies() {
		const file = pickedCopy?.file;
		pickedCopy = null;
		const selector = file ? '.cfm-copies-bar button[data-copy-file="' + file + '"]' : '.cfm-copies-bar button';
		void tick().then(() => node?.querySelector<HTMLElement>(selector)?.focus({ preventScroll: true }));
	}`,
	],
	[
		`		if (modal && !node.matches(':modal')) {
			const sheet = node;
			const open = () => {
				sheet.close();
				sheet.showModal();
			};
			// While a session check hides the page, a new modal dialog goes above its notice and makes it inert.
			// The sheet turns modal when the page shows again (session-guard.ts).
			if (!document.documentElement.hidden) return open();
			const shown = new MutationObserver(() => {
				if (document.documentElement.hidden) return;
				shown.disconnect();
				open();
			});
			shown.observe(document.documentElement, { attributeFilter: ['hidden'] });
			return () => shown.disconnect();
		} else if (!modal) {
			if (node.matches(':modal')) node.close();
			node.setAttribute('open', '');
		}`,
		`		if (modal && !(node.classList.contains('cfm-modal') && node.open)) {
			openDialog(node);
		} else if (!modal) {
			node.classList.remove('cfm-modal');
			if (node.open) node.close();
			node.setAttribute('open', '');
		}`,
	],
	[
		`<p class="cfm-kicker">{KINDS[row.section]} · {isReadOnly(row) ? 'read-only' : 'editable'}</p>`,
		`<p class="cfm-kicker">{KINDS[row.section]} · {row.section === 'saves' ? (writable[0]?.state === 'ok' ? 'restore' : 'read-only') : isReadOnly(row) ? 'read-only' : 'editable'}</p>`,
	],
	[
		`{#if row.description}<p class="cfm-about">{row.description}</p>{/if}`,
		`{#if row.description && !activeCopy}<p class="cfm-about">{row.description}</p>{/if}`,
	],
	[
		`	<div class="cfm-tabs" role="group" aria-label="Views of {row.label}">`,
		`	{#if activeCopy}
		<CopiesPanel
			file={activeCopy.file}
			label={activeCopy.label}
			path={activeCopy.path}
			copiesGen={extra?.copiesGen ?? 0}
			onBack={row.section === 'saves' ? undefined : leaveCopies}
			{onRestore}
			{onReload}
		/>
	{:else if row.section === 'saves'}
		<p class="cfm-small">{row.description}</p>
	{:else}
	<div class="cfm-tabs" role="group" aria-label="Views of {row.label}">`,
	],
	[
		`								<li class:cfm-differs={isChanged(editing.records[entry.id]?.draft)}>
									<div class="cfm-line">
										<code>{name}</code>
										<div class="cfm-control">
											{@render control(entry)}
											<button type="button" class="cfm-remove" aria-label="Remove {name}" disabled={cellBusy(editing.records[entry.id])} onclick={() => editing.change(entry, null)}>✕</button>
										</div>
									</div>
									{@render box(entry)}
								</li>`,
		`								<li class:cfm-differs={isChanged(editing.records[entry.id]?.draft)}>
									<div class="cfm-line">
										<code>{name}</code>
										{#if entry.access.kind === 'lock'}
											<span class="cfm-value cfm-{entry.look} cfm-locked">{entry.text}</span>
										{:else}
											<div class="cfm-control">
												{@render control(entry)}
												<button type="button" class="cfm-remove" aria-label="Remove {name}" disabled={cellBusy(editing.records[entry.id])} onclick={() => editing.change(entry, null)}>✕</button>
											</div>
										{/if}
									</div>
									{#if entry.access.kind === 'lock'}
										<p class="cfm-small">Locked: {entry.access.reason}</p>
									{:else}
										{@render box(entry)}
									{/if}
								</li>`,
	],
	[
		`		{#if row.facts.length}
			<dl class="cfm-facts">
				{#each row.facts as [name, value] (name)}<dt>{name}</dt><dd>{value}</dd>{/each}
			</dl>
		{/if}
	{:else if tab === 'raw'}`,
		`		{#if row.facts.length}
			<dl class="cfm-facts">
				{#each row.facts as [name, value] (name)}<dt>{name}</dt><dd>{value}</dd>{/each}
			</dl>
		{/if}
		{#if writable.length > 0 && row.section !== 'saves'}
			<div class="cfm-copies-bar">
				<span class="cfm-small">Last saves</span>
				{#each writable as entry (entry.file)}
					<button type="button" class="cfm-btn" data-copy-file={entry.file} onclick={() => (pickedCopy = { rowId: row.id, file: entry.file })}>{entry.label}</button>
				{/each}
			</div>
		{/if}
	{:else if tab === 'raw'}`,
	],
	[
		`		{:else}
			<p class="cfm-small">No explanation for this row.</p>
		{/each}
	{/if}
</dialog>`,
		`		{:else}
			<p class="cfm-small">No explanation for this row.</p>
		{/each}
	{/if}
	{/if}
</dialog>`,
	],
];

const MATRIX_TS_CHANGES = [
	[
		"export type Section = 'settings' | 'skills' | 'models' | 'modules';",
		"export type Section = 'settings' | 'skills' | 'models' | 'modules' | 'hooks' | 'accounts' | 'saves';",
	],
	[
		`	noState: 'The server gave no state for this cell.'
} as const;`,
		`	noState: 'The server gave no state for this cell.',
	hidden: 'This value holds something that can be a secret, so it does not show and cannot change here.',
	mixedList: 'This list holds items that are not plain text, so this page does not edit it.',
	wrongForm: 'This value has a form that this page does not edit.'
} as const;
const hasHiddenText = (value: unknown): boolean => {
	if (typeof value === 'string') return value.includes('[hidden]') || value.includes('***@');
	if (Array.isArray(value)) return value.some(hasHiddenText);
	if (value !== null && typeof value === 'object') {
		return Object.entries(value).some(([k, v]) => hasHiddenText(k) || hasHiddenText(v));
	}
	return false;
};
const partialValueLock = (control: Control, value: unknown): string | null => {
	if (value === null || value === undefined) return null;
	switch (control.kind) {
		case 'switch':
			return typeof value === 'boolean' ? null : LOCKS.wrongForm;
		case 'choice':
		case 'text':
			return typeof value === 'string' ? null : LOCKS.wrongForm;
		case 'number':
			return typeof value === 'number' || value === 'auto' ? null : LOCKS.wrongForm;
		case 'list':
		case 'tools':
			if (!Array.isArray(value)) return LOCKS.wrongForm;
			return value.every((item) => typeof item === 'string') ? null : LOCKS.mixedList;
		case 'levels':
			return typeof value === 'object' && !Array.isArray(value) ? null : LOCKS.wrongForm;
		case 'role':
			return null;
		default:
			return LOCKS.wrongForm;
	}
};`,
	],
	[
		`	const found = control ? controlOf(control, value, data.choices?.levels ?? [], knownValues(data, file, key)) : null;
	if (!control || !found) return lock(CODE_KEYS.includes(key) ? LOCKS.code : LOCKS.noControl);`,
		`	const found = control ? controlOf(control, value, data.choices?.levels ?? [], knownValues(data, file, key)) : null;
	if (!control || !found) return lock(CODE_KEYS.includes(key) ? LOCKS.code : LOCKS.noControl);
	const partial = partialValueLock(found, value);
	if (partial !== null) return lock(partial);
	if (found.kind !== 'levels' && hasHiddenText(value)) return lock(LOCKS.hidden);`,
	],
	[
		`function skillRow(data: ConfiguratrInventory, skill: ConfiguratrSkill, waiting: readonly string[]): Row {
	const id = (harness: Harness) => \`skill:\${skill.path}:\${harness}\`;
	const links = eachHarness(data, (harness) => (waiting.includes(id(harness)) ? null : (skill.links[harness] ?? false)));
	const cell = (harness: Harness): Cell => {
		const value = links[harness];
		return {
			id: id(harness),
			who: data.harnessLabels[harness],
			name: \`\${skill.name} for \${data.harnessLabels[harness]}\`,
			where: value === null ? '' : skill.hints?.[harness] ?? '',
			value,
			...shortValue('', value ?? 'pending'),
			access: value === null ? lock('Reload the inventory before you edit this skill again.') : skillAccess(data, skill, harness)
		};
	};`,
		`function skillRow(data: ConfiguratrInventory, skill: ConfiguratrSkill, waiting: readonly string[]): Row {
	const id = (harness: Harness) => \`skill:\${skill.path}:\${harness}\`;
	const piFile = data.settings.find((file) => file.harness === 'pi');
	const piUnread = piFile?.state === 'not valid';
	const links = eachHarness(data, (harness) =>
		waiting.includes(id(harness)) || skill.links[harness] === null || (harness === 'pi' && piUnread)
			? null
			: (skill.links[harness] ?? false)
	);
	const cell = (harness: Harness): Cell => {
		const value = links[harness];
		const unread = skill.links[harness] === null || (harness === 'pi' && piUnread);
		return {
			id: id(harness),
			who: data.harnessLabels[harness],
			name: \`\${skill.name} for \${data.harnessLabels[harness]}\`,
			where: value === null ? '' : skill.hints?.[harness] ?? '',
			value,
			...(unread ? { text: '?', unit: '', look: 'none' as const } : shortValue('', value ?? 'pending')),
			access: unread
				? lock(\`The Pi settings file \${piFile?.path ?? ''} cannot be read.\`)
				: value === null
					? lock('Reload the inventory before you edit this skill again.')
					: skillAccess(data, skill, harness)
		};
	};`,
	],
	[
		`				: !known
						? lock('This page writes only the roles and the harnesses of the Herdr skill.')`,
		`				: (held?.model && hasHiddenText(held.model)) || (held?.thinking && hasHiddenText(held.thinking))
						? lock(LOCKS.hidden)
						: !known
							? lock('This page writes only the roles and the harnesses of the Herdr skill.')`,
	],
	[
		`			// Pi filters out non-string tools. A present but malformed key selects none, not the defaults.
			const value = key === 'defaultTools' && held ? texts(held.value) : (held?.value ?? null);
			const about = held?.explain ?? control?.explain;
			if (about && !explain.includes(about)) explain.push(about);
			if (held) raw[\`\${file.path}: \${key}\`] = held.value;
			return {
				id: \`setting:\${harness}:\${key}\`,
				who: file.label,
				name: \`\${key} for \${file.label}\`,
				where: \`\${file.path}: \${key}\`,
				value,
				...shortValue(key, value),
				access: settingAccess(data, file, key, control, value)
			};`,
		`			// Check the raw value before filtering tools so non-string entries lock instead of silently dropping on save,
			// while still counting malformed defaultTools as servr/Pi do (present non-array selects none, not defaults).
			const rawValue = held?.value ?? null;
			const access = settingAccess(data, file, key, control, rawValue);
			const shown = key === 'defaultTools' && held ? texts(held.value) : rawValue;
			const value = access.kind === 'edit' ? shown : rawValue;
			const about = held?.explain ?? control?.explain;
			if (about && !explain.includes(about)) explain.push(about);
			if (held) raw[\`\${file.path}: \${key}\`] = held.value;
			const unreadable = file.state === 'not valid';
			return {
				id: \`setting:\${harness}:\${key}\`,
				who: file.label,
				name: \`\${key} for \${file.label}\`,
				where: \`\${file.path}: \${key}\`,
				value,
				...(unreadable ? { text: '?', unit: '', look: 'none' as const } : shortValue(key, shown)),
				access
			};`,
	],
	[
		`		access:
			access.kind === 'edit' && access.control.kind === 'levels' && access.write.to === 'entry'
				? { kind: 'edit', control: { kind: 'choice', options: access.control.options }, write: { ...access.write, entry } }
				: access`,
		`		access:
			access.kind === 'edit' && access.control.kind === 'levels' && access.write.to === 'entry'
				? hasHiddenText(entry) || hasHiddenText(value)
					? lock(LOCKS.hidden)
					: value !== null && typeof value !== 'string'
						? lock(LOCKS.wrongForm)
						: { kind: 'edit', control: { kind: 'choice', options: access.control.options }, write: { ...access.write, entry } }
				: access`,
	],
	[
		`			value: held ? { harness: slot ? (held.harness ?? '') : fixed, model: held.model ?? '', thinking: held.thinking ?? '' } : null,
			text: held ? [label, held.model ?? 'no model'].filter(Boolean).join(': ') : 'unset',
			unit: held?.thinking ?? '',`,
		`			value: held ? { harness: slot ? (held.harness ?? '') : fixed, model: held.model ?? '', thinking: held.thinking ?? '' } : null,
			text: file.state === 'not valid' ? '?' : held ? [label, held.model ?? 'no model'].filter(Boolean).join(': ') : 'unset',
			unit: file.state === 'not valid' ? '' : (held?.thinking ?? ''),`,
	],
];

/** Selectors of servr's outer shell (`app.css`) unused inside Pi Roam's shadow root. */
const UNUSED_APP_SELECTOR =
	/(?:^|[\s,+>~])(?:html\[hidden\]|\.(?:session-check|band|band-end|skip-link|app-root|app-nav|login-state|theme-control|logout|error-card|mute|fail)\b|#svelte-announcer\b|time\b)/;

/** Drops unused outer-shell rules from `app.css` by selector; stops the build on any `@`-rule other than `@media`. */
function stripAppCss(css) {
	const text = css.replaceAll(/\/\*[\s\S]*?\*\//g, "");
	let i = 0;
	const walk = () => {
		let out = "";
		while (i < text.length) {
			while (i < text.length && /\s/.test(text[i])) i += 1;
			if (i >= text.length || text[i] === "}") {
				if (text[i] === "}") i += 1;
				break;
			}
			const start = i;
			if (text[i] === "@") {
				while (i < text.length && text[i] !== "{" && text[i] !== ";" && text[i] !== "}") i += 1;
				const prelude = text.slice(start, i).trim();
				if (!prelude.startsWith("@media") || text[i] !== "{") {
					throw new Error(`app.css: unsupported @-rule: ${prelude}`);
				}
				i += 1;
				const inner = walk().trim();
				if (inner !== "") out += `${prelude} {\n${inner}\n}\n`;
				continue;
			}
			while (i < text.length && text[i] !== "{" && text[i] !== "}") i += 1;
			if (i >= text.length || text[i] === "}") {
				if (text[i] === "}") i += 1;
				break;
			}
			const prelude = text.slice(start, i).trim();
			i += 1;
			const bodyStart = i;
			let depth = 1;
			while (i < text.length && depth > 0) {
				if (text[i] === "{") depth += 1;
				else if (text[i] === "}") depth -= 1;
				i += 1;
			}
			const body = text.slice(bodyStart, i - 1);
			const kept = prelude
				.split(",")
				.map((s) => s.trim())
				.filter((s) => s !== "" && !UNUSED_APP_SELECTOR.test(s));
			if (kept.length > 0) out += `${kept.join(", ")} {${body}}\n`;
		}
		return out;
	};
	return walk();
}

/** The modules that stand in for servr's: what they give comes from the plugin. */
const STAND_INS = new Map([
	["roam:page", "page.ts"],
	["roam:frame", "frame-width.svelte.ts"],
	["roam:matrix-state", "matrix-state.svelte.ts"],
	["roam:extras", "extras.ts"],
	["roam:copies", "CopiesPanel.svelte"],
	["roam:types", "types.ts"],
	[join(lib, "client/configuratr.ts"), "client-configuratr.ts"],
	[join(lib, "client/http.ts"), "client-http.ts"],
	[join(lib, "configuratr/markdown.ts"), "markdown.ts"],
]);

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

/** servr's tokens on the page's root, keeping only tokens referenced (directly or transitively) by `bodyCss`. */
function tokens(bodyCss) {
	const rules = rulesOf(read(join(web, "theme.css")));
	const [light, dark] = PALETTES.map((palette) => {
		const ownRule = new RegExp(`(?:^|,\\s*):root\\[data-theme="${palette}"\\]\\s*(?:,|$)`);
		const own = rules.filter(({ selector }) => ownRule.test(selector));
		if (own.length === 0 || own.every(({ values }) => values.size === 0)) {
			throw new Error(`theme.css: missing or empty palette [data-theme="${palette}"]`);
		}
		const ours = rules.filter(
			({ selector }) =>
				/^:root(?!\S)|, *:root(?!\S)/.test(selector) || selector.includes(`[data-theme="${palette}"]`),
		);
		const [bare, named] = [true, false].map((is) => ours.filter((rule) => rule.selector.startsWith(":root,") === is));
		return new Map([...bare, ...named].flatMap(({ values }) => [...values]));
	});
	const needed = new Set([...bodyCss.matchAll(/var\((--[\w-]+)/g)].map((m) => m[1]));
	const queue = [...needed];
	while (queue.length > 0) {
		const name = queue.pop();
		for (const map of [light, dark]) {
			const val = map.get(name);
			if (val === undefined) continue;
			for (const [, ref] of val.matchAll(/var\((--[\w-]+)/g)) {
				if (!needed.has(ref)) {
					needed.add(ref);
					queue.push(ref);
				}
			}
		}
	}
	const lines = [...light]
		.filter(([name]) => needed.has(name))
		.map(([name, value]) => {
			const other = dark.get(name) ?? value;
			return `${name}:${other === value ? value : `light-dark(${value},${other})`}`;
		});
	if (lines.length === 0) throw new Error("theme.css: no tokens matched body CSS");
	return `:host{${lines.join(";")}}`;
}

/** A style sheet of servr for a part of a page: its window is the frame of `mount.ts`. */
const inFrame = (css) =>
	css
		.replaceAll("body:has(.cfm-sheet:modal) { overflow: hidden; }", "")
		.replaceAll(/:root(?=\[)([^\s{,]*)/g, ":host($1)")
		.replaceAll(":root", ":host")
		.replaceAll(/^body \{/gm, ".scroll {")
		.replaceAll(/html\s*\{([^}]*)\}/g, ".scroll {$1}")
		.replaceAll(/@media \(max-width: (\d+)px\)/g, "@container (max-width: $1px)")
		.replaceAll(/@media \(min-width: (\d+)px\)/g, "@container (min-width: $1px)")
		.replaceAll(/(\d)(?:[sld]?v)(h|w)\b/g, "$1cq$2");

/** The frame: a box that stands for the window, also for what servr fixes to its edges, and in it what scrolls. */
const FRAME = `
:host { display: block; block-size: 100%; min-block-size: 0; font: var(--fs-12-5)/1.45 var(--sans); color: var(--txt); }
.frame { position: relative; block-size: 100%; contain: strict; container-type: size; background: var(--stage); }
.scroll { block-size: 100%; overflow: auto; }
`;

/** Modal sheet dialogs stay inside `.frame` instead of covering the rest of the Pi window. */
const DIALOGS = `
.scrim { display: none; position: fixed; inset: 0; z-index: 9; background: var(--shadow); }
.frame:has(.cfm-sheet.cfm-modal[open]) .scrim { display: block; }
.frame:has(.cfm-sheet.cfm-modal[open]) .scroll { overflow: hidden; }
.cfm-sheet.cfm-modal[open] { z-index: 10; }
.cfm-sheet:focus:not(:focus-visible) { outline: none; }
`;

/** Styles for plugin extras (Last saves panel and button bar) using only servr tokens. */
const EXTRAS_CSS = `
.cfm-copies { display: grid; gap: 8px; min-width: 0; }
.cfm-copies-head { display: flex; align-items: flex-start; justify-content: space-between; gap: 8px; }
.cfm-copies-head > div { min-width: 0; }
.cfm-copies-head h3 { margin: 0; color: var(--strong-txt); font-size: var(--fs-13); }
.cfm-copy-list { display: grid; gap: 5px; margin: 0; padding: 0; list-style: none; }
.cfm-copy-item { display: grid; gap: 2px; width: 100%; padding: 7px 9px; border: 1px solid var(--card-border); border-radius: 7px;
  background: var(--card); color: var(--strong-txt); font: var(--fs-12)/1.4 var(--sans); text-align: left; cursor: pointer; }
.cfm-copy-item:hover:not(:disabled) { border-color: var(--accent); background: var(--soft); }
.cfm-copy-item strong { color: var(--strong-txt); }
.cfm-copies-bar { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; padding-top: 6px; border-top: 1px solid var(--hair); }
`;

const styles = () => {
	const body = [
		FRAME,
		inFrame(stripAppCss(read(join(lib, "app.css")))),
		inFrame(read(join(lib, "configuratr/configuratr.css"))),
		DIALOGS,
		EXTRAS_CSS,
	].join("\n");
	const css = `${tokens(body)}\n${body}`;
	const left =
		/@media[^{]*\b(?:(?:max|min)-)?(?:width|height)\b|\d[sld]?v[hw]\b|:root|\bbody\b|(?<![\w-])html(?![\w-])|:modal/.exec(
			css.replaceAll(/\/\*[\s\S]*?\*\//g, ""),
		);
	if (left !== null) throw new Error(`the styles still name the window: ${left[0]}`);
	return css;
};

/** Unused Svelte internals that have top-level `if (typeof HTMLElement ...)` checks preventing esbuild from tree-shaking them. */
const UNUSED_SVELTE = /(?:custom-element|legacy-client)\.js$/;

const result = await build({
	entryPoints: [join(here, "src/mount.ts")],
	bundle: true,
	write: false,
	metafile: true,
	format: "iife",
	globalName: "__servr",
	target: "es2023",
	minify: true,
	legalComments: "inline",
	conditions: ["browser", "production"],
	nodePaths: [join(app, "node_modules")],
	plugins: [
		{
			name: "servr",
			setup: ({ onResolve, onLoad }) => {
				onResolve({ filter: /^roam:styles$/ }, () => ({ path: "styles", namespace: "styles" }));
				onLoad({ filter: /.*/, namespace: "styles" }, async () => {
					const { code } = await transform(styles(), { loader: "css", minify: true });
					return { contents: code, loader: "text" };
				});
				onResolve({ filter: /^servr-web:chat-markdown$/ }, () => ({ path: join(web, "chat-markdown.js") }));
				const orStandIn = (path) => ({ path: STAND_INS.has(path) ? join(here, "src", STAND_INS.get(path)) : path });
				onResolve({ filter: /^roam:/ }, ({ path }) => orStandIn(path));
				onResolve({ filter: /^servr:/ }, ({ path }) => orStandIn(join(lib, path.slice("servr:".length))));
				onResolve({ filter: /^svelte\/reactivity$/ }, ({ importer }) =>
					importer.startsWith(lib) ? { path: join(here, "src/frame-width.svelte.ts") } : undefined,
				);
				onResolve({ filter: UNUSED_SVELTE }, ({ path, resolveDir }) =>
					resolveDir.includes("node_modules/svelte")
						? { path: resolve(resolveDir, path), sideEffects: false }
						: undefined,
				);
				onResolve({ filter: /^\.{1,2}\/.*\.ts$/ }, ({ path, resolveDir }) =>
					resolveDir.startsWith(lib) ? orStandIn(join(resolveDir, path)) : undefined,
				);
				onLoad({ filter: /\.js$/ }, ({ path }) => {
					if (isServrSource(path)) {
						const source = read(path);
						assertCleanServr(relative(servrRoot, path), source);
						return { contents: source, loader: "js", resolveDir: dirname(path) };
					}
					// Inline `esm-env` booleans inside Svelte so esbuild dead-code-eliminates all `if (DEV)` branches.
					if (path.includes("node_modules/svelte/src/")) {
						const src = readFileSync(path, "utf8");
						const envImport = /^import\s*\{([^}]+)\}\s*from\s*['"]esm-env['"];?/m.exec(src);
						if (envImport === null) return undefined;
						let folded = src.replace(envImport[0], "");
						for (const raw of envImport[1].split(",")) {
							const name = raw.trim();
							if (name === "DEV") folded = folded.replaceAll(/\bDEV\b/g, "false");
							else if (name === "BROWSER") folded = folded.replaceAll(/\bBROWSER\b/g, "true");
							else if (name === "NODE") folded = folded.replaceAll(/\bNODE\b/g, "false");
						}
						return { contents: folded, loader: "js", resolveDir: dirname(path) };
					}
					return undefined;
				});
				onLoad({ filter: /\.svelte\.ts$/ }, async ({ path }) => {
					const raw = isServrSource(path) ? read(path) : readFileSync(path, "utf8");
					if (isServrSource(path)) assertCleanServr(relative(servrRoot, path), raw);
					const { code } = await transform(raw, { loader: "ts" });
					const { js } = compileModule(code, { filename: path, generate: "client", dev: false });
					return { contents: js.code, loader: "js", resolveDir: dirname(path) };
				});
				onLoad({ filter: /\.ts$/ }, ({ path }) => {
					if (!isServrSource(path)) return undefined;
					const text = read(path);
					if (path.endsWith("/configuratr/matrix.ts")) assertKnownControlKinds(text);
					const source = path.endsWith("/configuratr/matrix.ts")
						? changed("matrix.ts", text, MATRIX_TS_CHANGES)
						: text;
					assertCleanServr(relative(servrRoot, path), source);
					return { contents: source, loader: "ts", resolveDir: dirname(path) };
				});
				onLoad({ filter: /\.svelte$/ }, ({ path }) => {
					const fromServr = isServrSource(path);
					const text = fromServr ? read(path) : readFileSync(path, "utf8");
					let source = text;
					if (path.endsWith("/Configuratr.svelte"))
						source = changed("Configuratr.svelte", text, CONFIGURATR_CHANGES);
					else if (path.endsWith("/Matrix.svelte")) source = changed("Matrix.svelte", text, MATRIX_CHANGES);
					else if (path.endsWith("/Sheet.svelte")) source = changed("Sheet.svelte", text, SHEET_CHANGES);
					if (fromServr) assertCleanServr(relative(servrRoot, path), source);
					const { js } = compile(source, { filename: path, generate: "client", css: "external", dev: false });
					return { contents: js.code, loader: "js", resolveDir: dirname(path) };
				});
				onLoad({ filter: /.*/ }, ({ path }) => {
					if (isServrSource(path)) read(path);
					return undefined;
				});
			},
		},
	],
});
const [output] = result.outputFiles;
const digest = createHash("sha256");
for (const [name, text] of [...used].sort(([a], [b]) => (a < b ? -1 : 1))) digest.update(`${name}\0${text}\0`);
const head = `// Generated by servr-ui/build.mjs. Do not edit.
// From servr's Configuratr page (tenant-pi, packages/servr), sources sha256 ${digest.digest("hex").slice(0, 16)}, with Svelte ${VERSION}.
//
${bundleLicenses(result.metafile, join(app, "node_modules"))}
// biome-ignore-all lint: generated
// biome-ignore-all assist: generated
// biome-ignore format: generated
export const { mountConfiguratr } = (() => {
`;
const foot = "return __servr;\n})();\n";
const target = join(here, "configuratr-ui.js");
const text = `${head}${output.text}${foot}`;
if (mode === "--check") {
	if (readFileSync(target, "utf8") !== text) {
		console.error("configuratr-ui.js is not what this servr gives: run servr-ui/build.mjs without --check");
		process.exit(1);
	}
} else writeFileSync(target, text);
console.log(`configuratr-ui.js: ${text.length} bytes from ${used.size} files of servr`);
