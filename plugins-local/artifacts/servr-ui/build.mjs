// Builds `artifactr-ui.js` from servr's own Artifactr page: its Svelte components, its list logic and its styles.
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
import { dirname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { build, transform } from "esbuild";
import { bundleLicenses } from "../../../scripts/bundle-licenses.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const [servr, mode] = process.argv.slice(2);
if (servr === undefined || (mode !== undefined && mode !== "--check")) {
	console.error("usage: node servr-ui/build.mjs <packages/servr> [--check]");
	process.exit(2);
}
const app = resolve(servr, "app");
const lib = join(app, "src/lib");
const require = createRequire(join(app, "package.json"));
const { compile, VERSION } = require("svelte/compiler");

/** The files of servr that went into the build, with their text. */
const used = new Map();
const read = (path) => {
	const text = readFileSync(path, "utf8");
	used.set(relative(resolve(servr), path), text);
	return text;
};

/** `text` with each `[from, to]`; `from` has to be in it exactly once. */
const changed = (name, text, changes) =>
	changes.reduce((now, [from, to]) => {
		const parts = now.split(from);
		if (parts.length !== 2) throw new Error(`${name}: ${parts.length - 1} places instead of 1 for:\n${from}`);
		return parts.join(to);
	}, text);

/** The only window/document touches allowed in servr's patched source files: tab visibility checks. */
const ALLOWED_GLOBAL = [
	"document.hidden",
	"document.addEventListener('visibilitychange',",
	"document.removeEventListener('visibilitychange',",
];

/** Stops the build if a patched servr file still reaches for root links, location, fetch, modals, window or document. */
function checkSource(name, source) {
	// Strip line, block and HTML comments so prose comments never trigger false alarms while all code/markup is checked.
	const stripped = source
		.replaceAll(/<!--[\s\S]*?-->/g, "")
		.replaceAll(/\/\*[\s\S]*?\*\//g, "")
		.replaceAll(/(^|[^:])\/\/.*$/gm, "$1");
	const pattern = /href=["']\/|src=["']\/|\blocation\b|\bfetch\(|document\.|window\.|showModal\(/g;
	for (const match of stripped.matchAll(pattern)) {
		const tail = stripped.slice(match.index);
		if (ALLOWED_GLOBAL.some((allowed) => tail.startsWith(allowed))) continue;
		const line = stripped.slice(0, match.index).split("\n").length;
		throw new Error(`${name}:${line}: unexpected host/window access left after patching: ${match[0]}`);
	}
}

/** What the page does with the window, done with its own part of the Pi's page. */
const INDEX_CHANGES = [
	// The plugin keeps what the reader looks for: the address is the Pi's.
	[
		"import { replaceState } from '$app/navigation';",
		"import { addressOf, beginAction, download, endAction, frameMiddle, keepQuery, keptQuery, listAddress, openDialog, pictureFailed, pictureOf, RESULT_CONTEXT, retryPictures, walkrAddress, type ResultContext } from 'roam:page';\nimport ResultToast from 'roam:ResultToast.svelte';",
	],
	[
		"import { writeArtifact, type ArtifactrAction, type ArtifactrItem, type ArtifactrPage } from '../client/artifactr.ts';",
		"import { writeArtifacts, type ArtifactrAction, type ArtifactrItem, type ArtifactrPage } from '../client/artifactr.ts';",
	],
	[
		"const actions = createActions(writeArtifact, actionState);",
		"const actions = createActions(writeArtifacts, actionState);",
	],
	["fromFragment(location.hash || location.search, archived)", "fromFragment(keptQuery(archived), archived)"],
	["replaceState(location.pathname + '?' + toFragment(view), {});", "keepQuery(archived, toFragment(view));"],
	// Do not tick the relative expiry clock while the tab is hidden.
	[
		"const clock = setInterval(() => (now = Date.now()), 60_000);",
		"const clock = setInterval(() => { if (!document.hidden) now = Date.now(); }, 60_000);",
	],
	// Host-scoped result state drives `locked` and the bottom-left `ResultToast`.
	[
		"const locked = $derived(busy || switching || !!snap.error);",
		"const resultCtx = getContext<ResultContext>(RESULT_CONTEXT);\n\tlet dockHeight = $state(0);\n\tconst dockOffset = $derived(checked.size || note ? dockHeight : 0);\n\tconst locked = $derived(busy || resultCtx.current.running !== null || switching || !!snap.error);",
	],
	// Queries live in a page slot, never in the Pi window's hash: remove servr's window hashchange listener.
	[
		`		const onHash = () => {
			cancel();
			clear();
			view = readView();
			change(view.page);
		};
		window.addEventListener('hashchange', onHash);
		return () => {
			epoch++;
			cancel();
			clearTimeout(debounce);
			clearInterval(clock);
			window.removeEventListener('hashchange', onHash);
			stop();
		};`,
		`		return () => {
			epoch++;
			cancel();
			clearTimeout(debounce);
			clearInterval(clock);
			stop();
		};`,
	],
	// Remove servr's empty `<svelte:head>` completely so the component never touches `document.head`.
	[
		`<svelte:head>
	<title>{archived ? 'Archive - ' : ''}Artifactr - servr</title>
</svelte:head>`,
		"",
	],
	// Keep dialogs inside `.frame` and capture root before awaiting so teardown during a write never leaks busy state.
	[
		`		if (!read.ok || read.value.size !== slugs.size ||
			known.some((item) => !sameTarget(item, read.value.get(item.slug)))) {
			note = 'The new list could not be verified. Refresh and select again.';
			band?.refresh();
			return;
		}`,
		`		if (!read.ok || read.value.size !== slugs.size ||
			!fresh || fresh.size !== slugs.size || [...slugs].some((slug) => !fresh.has(slug)) ||
			known.some((item) => !sameTarget(item, read.value.get(item.slug)))) {
			clear();
			note = 'The new list could not be verified. Refresh and select again.';
			band?.refresh();
			return;
		}`,
	],
	[
		"<button onclick={() => void live.reload()}>Load again</button>",
		"<button onclick={() => { retryPictures('failed'); void live.reload(); }}>Load again</button>",
	],
	["if (dialog && !dialog.open) dialog.showModal();", "if (dialog && !dialog.open) openDialog(dialog);"],
	["top = (event?.clientY ?? 0) > window.innerHeight / 2;", "top = (event?.clientY ?? 0) > frameMiddle(details);"],
	[
		`	async function finish(task: Promise<Outcome>) {
		busy = true;
		await task;
		await live.written();
		busy = false;
	}`,
		`	async function finish(task: Promise<Outcome>) {
		const root = details?.getRootNode();
		const mount = beginAction(root);
		busy = true;
		try {
			await task;
			await live.written();
		} finally {
			busy = false;
			endAction(root, mount);
		}
	}`,
	],
	// Other parts of the window have an Escape key too.
	[
		"if (event.key === 'Escape' && ",
		"if (event.composedPath().includes(details.getRootNode()) && event.key === 'Escape' && ",
	],
	["document.getElementById('artifact-list')", "details.getRootNode().getElementById('artifact-list')"],
	// Keep the details dialog inside `.frame` instead of covering the whole Pi window.
	["details.showModal();", "openDialog(details);"],
	// Dock holds only selection/notes; results stand in their own bottom-left `ResultToast`.
	[
		`<section class="artifactr" class:selecting class:docked={checked.size || busy || note || result}>`,
		`<section class="artifactr" class:selecting class:docked={checked.size || note} class:has-toast={Boolean(resultCtx.current.outcomes.length || resultCtx.current.running)}>`,
	],
	[
		`	{#if checked.size || busy || note || result}
		<div class="dock">
			<div role="status">
				{#if busy}Working…{/if}
				{#if note}<p>{note}</p>{/if}
				{#if result && !busy}
					{@const outcome = result}
					<div class="line" class:guarded={actionState.guarded}>
						<strong>{outcome.success.length} of {outcome.success.length + outcome.failed.length} {past[outcome.action]}</strong>
						{#if outcome.failed.length}
							{@const again = retryable(outcome).length}
							<span class="fail">{outcome.failed.length} failed</span>
							{#if again}<button disabled={locked} onclick={(event) => retry(outcome, event)}>Retry {again} failed</button>{/if}
						{/if}
						{#if undo && outcome.success.length}
							{@const reverse = undo}
							<button disabled={locked} onclick={() => start(reverse, outcome.success)}>
								Undo ({reverse} {outcome.success.length})
							</button>
						{/if}
						<button class="push" onclick={() => { actionState.result = undefined; note = ''; }}>Dismiss</button>
					</div>
					{#if outcome.failed.length}
						<ul class="failures">
							{#each outcome.failed as { item, code } (item.slug)}
								<li>{item.title} ({item.repo || 'No repo'}) · <code>{item.slug}</code> · <strong class="fail">{code}</strong>
									{#if code === 'UNKNOWN'} · The reply was lost. Check the list before retrying.{/if}
									{#if code === REPAIR_CODE} · An earlier replacement did not end. Repair it in a shell:
										<code>artifactr upload FILE --replace {item.slug}</code>{/if}
								</li>
							{/each}
						</ul>
					{/if}
				{:else if note && !checked.size}
					<button onclick={() => (note = '')}>Dismiss</button>
				{/if}
			</div>`,
		`	{#if checked.size || note}
		<div class="dock" bind:offsetHeight={dockHeight}>
			<div role="status">
				{#if note}<p>{note}</p>{#if !checked.size}<button onclick={() => (note = '')}>Dismiss</button>{/if}{/if}
			</div>`,
	],
	[
		"\t{#if pending.length}",
		`\t<ResultToast {locked} guarded={Boolean(actionState.guarded)} {dockOffset} {start} reload={() => void live.reload()} />\n\n\t{#if pending.length}`,
	],
	// Put Pages / Walkr in the page's own first row when `tenant.servr` is absent, using servr's own tokens.
	[
		`<nav class="line" aria-label="Artifact lists">
			<a href={busy ? undefined : '/artifactr'} aria-disabled={busy} aria-current={!archived ? 'page' : undefined}>Live <span>{snap.counts.live}</span></a>
			<a href={busy ? undefined : '/artifactr/archive'} aria-disabled={busy} aria-current={archived ? 'page' : undefined}>Archived <span>{snap.counts.archived}</span></a>
		</nav>`,
		`<nav class="line" aria-label="Artifact lists">
			<a href={busy ? undefined : listAddress(false)} aria-disabled={busy} aria-current={!archived ? 'page' : undefined}>Live <span>{snap.counts.live}</span></a>
			<a href={busy ? undefined : listAddress(true)} aria-disabled={busy} aria-current={archived ? 'page' : undefined}>Archived <span>{snap.counts.archived}</span></a>
		</nav>
		{#if walkrAddress()}
			<nav class="line sections" aria-label="Sections">
				<a href={busy ? undefined : listAddress(false)} aria-disabled={busy} aria-current="page" data-artifacts-section="pages">Pages</a>
				<a href={busy ? undefined : walkrAddress()} aria-disabled={busy} data-artifacts-section="walkr">Walkr</a>
			</nav>
		{/if}`,
	],
	['<a class="primary" href="/v/{encodeURIComponent(item.slug)}"', '<a class="primary" href={addressOf(item.slug)}'],
	[
		'<a class="line open" href="/v/{encodeURIComponent(item.slug)}"',
		'<a class="line open" href={addressOf(item.slug)}',
	],
	// Show the thumbnails of the current page once the server answers them.
	[
		`{#if item.thumbnail}
			{#key item.thumbnail}
				<img loading="lazy" width="1280" height="800" alt=""
					src="/a/{encodeURIComponent(item.slug)}?thumb={encodeURIComponent(item.thumbnail)}"
					onerror={(event) => (event.currentTarget.hidden = true)} />
			{/key}
		{/if}`,
		`{#if item.thumbnail}
			{@const pic = pictureOf(item.slug, item.thumbnail)}
			{#if pic}
				{#key pic}
					<img loading="lazy" width="1280" height="800" alt=""
						src={pic}
						onerror={(event) => { event.currentTarget.hidden = true; pictureFailed(item.slug, item.thumbnail!, pic); }} />
				{/key}
			{/if}
		{/if}`,
	],
	[
		`<input type="search" aria-label="Filter the artifacts" autocomplete="off"
			placeholder="Search title, file, repo or type" value={view.words}`,
		`<input type="search" aria-label="Filter the artifacts" autocomplete="off" maxlength={500}
			placeholder="Search title, file, repo or type" value={view.words}`,
	],
	[
		'<a href="/d/{encodeURIComponent(item.slug)}" download data-sveltekit-reload>Download</a>',
		"<button disabled={locked} onclick={async () => { const err = await download(item.slug, item.version); if (err && details?.open) details.close(); note = err; }}>Download</button>",
	],
];

/** Batch bulk writes into one store call per chunk and track every write in the host's result state. */
const LIST_CHANGES = [
	[
		"import type { ApiError, Result } from '../client/http.ts';",
		"import type { ApiError, Result } from '../client/http.ts';\nimport { trackWrite } from 'roam:page';",
	],
	[
		"write: (action: ArtifactrAction, item: ArtifactrItem) => Promise<Result<ArtifactrWrite>>,",
		"write: (action: ArtifactrAction, items: readonly ArtifactrItem[]) => Promise<readonly Result<ArtifactrWrite>[]>,",
	],
	[
		`for (const item of targets) {
				const reply = await write(action, item);`,
		`const finishWrite = trackWrite(targets);
			const replies = await write(action, targets);
			for (const [index, item] of targets.entries()) {
				const reply = replies[index] ?? { ok: false, error: { kind: 'network', message: 'missing reply' } };`,
	],
	// `state.result` in servr's page stays empty now (`ResultToast` reads `ListResult`), so any new servr read of `result` will never show.
	["state.result = result;", "finishWrite(result);"],
];

/** Push list updates immediately from Chord, fetch thumbnails for shown pages only, and resolve bulk targets in one lookup. */
const LIVE_CHANGES = [
	[
		"import type { ApiError, Result } from '../client/http.ts';",
		"import type { ApiError, Result } from '../client/http.ts';\nimport { anyListVisible, onListChange, readTargets as readTargetsFromHost, retryPictures, showPictures, syncList } from 'roam:page';",
	],
	["export const POLL_MS = 3000;", "export const POLL_MS = 5000;"],
	[
		`if (snapshot.state !== result.value.state) band?.refresh();
			snapshot = { ...result.value, error: null };`,
		`if (snapshot.state !== result.value.state) band?.refresh();
			snapshot = { ...result.value, error: null };
			void showPictures(snapshot.items);`,
	],
	[
		`const timer = setInterval(poll, POLL_MS);
			const onVisible = () => {
				if (!document.hidden) void poll();
			};
			document.addEventListener('visibilitychange', onVisible);
			return () => {
				stopped = true;
				generation++;
				clearInterval(timer);
				document.removeEventListener('visibilitychange', onVisible);
			};`,
		`const unwatch = onListChange((force) => void (force ? reload() : poll()));
			const timer = setInterval(() => {
				if (!document.hidden) syncList('poll');
				void poll();
			}, POLL_MS);
			const onVisible = () => {
				if (!document.hidden) {
					syncList('open');
					if (anyListVisible()) retryPictures('return');
					void poll();
				}
			};
			document.addEventListener('visibilitychange', onVisible);
			return () => {
				stopped = true;
				generation++;
				unwatch();
				clearInterval(timer);
				document.removeEventListener('visibilitychange', onVisible);
			};`,
	],
	[
		`export async function readTargets(list: ArtifactrList, slugs: ReadonlySet<string>, newOnly = false) {
	const found = new Map<string, ArtifactrItem>();
	let pages = 1;
	for (let page = 1; page <= pages && found.size < slugs.size; page++) {
		const result = await listArtifactrItems(list, (newOnly ? 'new=1&' : '') + 'page=' + page);
		if (!result.ok) return result;
		if (page === 1) pages = result.value.pages;
		for (const item of result.value.items) {
			if (slugs.has(item.slug) && !found.has(item.slug)) found.set(item.slug, item);
		}
	}
	return { ok: true, value: found } as const;
}`,
		"export const readTargets = readTargetsFromHost;",
	],
];

/** The modules that stand in for servr's: what they give comes from the plugin. */
const STAND_INS = new Map([
	["roam:page", "page.ts"],
	["roam:result-state", "../../result-state.ts"],
	["roam:ResultToast.svelte", "ResultToast.svelte"],
	[join(lib, "client/artifactr.ts"), "client-artifactr.ts"],
	[join(lib, "client/http.ts"), "client-http.ts"],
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

/** servr's tokens on the page's root, each with its light and its dark value: the Pi's page says which one counts. */
function tokens() {
	const rules = rulesOf(read(join(resolve(servr), "server/web/theme.css")));
	const [light, dark] = PALETTES.map((palette) => {
		const ours = rules.filter(
			({ selector }) =>
				/^:root(?!\S)|, *:root(?!\S)/.test(selector) || selector.includes(`[data-theme="${palette}"]`),
		);
		// The bare rule is Torch Light; one that names the palette comes after it and wins, as in servr.
		const [bare, named] = [true, false].map((is) => ours.filter((rule) => rule.selector.startsWith(":root,") === is));
		return new Map(
			[...bare, ...named].flatMap(({ values }) => [...values]).filter(([name]) => !name.startsWith("--chat-")),
		);
	});
	const lines = [...light].map(([name, value]) => {
		const other = dark.get(name) ?? value;
		return `${name}:${other === value ? value : `light-dark(${value},${other})`}`;
	});
	return `:host{${lines.join(";")}}`;
}

/** A style sheet of servr for a part of a page: its window is the frame of `mount.ts`. */
const inFrame = (css) =>
	css
		.replaceAll(/:root(?=\[)([^\s{,]*)/g, ":host($1)")
		.replaceAll(":root", ":host")
		.replaceAll(/^body \{/gm, ".scroll {")
		// `(pointer: coarse)` is of the device: a rule for it or for a narrow window becomes one for each.
		.replaceAll(
			/@media \(max-width: (\d+)px\), \(pointer: coarse\) (\{[\s\S]*?\n\})/g,
			"@container (max-width: $1px) $2\n@media (pointer: coarse) $2",
		)
		.replaceAll(/@media \(max-width: (\d+)px\)/g, "@container (max-width: $1px)")
		.replaceAll(/(\d)(?:[sld]?v)(h|w)\b/g, "$1cq$2");

/** The frame: a box that stands for the window, also for what servr fixes to its edges, and in it what scrolls. */
const FRAME = `
:host { display: block; block-size: 100%; min-block-size: 0; }
.frame { block-size: 100%; contain: strict; container-type: size; }
.scroll { block-size: 100%; overflow: auto; }
`;

/** Dialogs stay above the list and its dock, inside `.frame`, and bottom-left result toasts match servr's `cfm-toast` + `toasts` motion. */
const EXTRA = `
@keyframes cfm-toast-ttl { from { opacity: 0; } to { opacity: 0.001; } }
.artifactr .sections { padding-left: 9px; border-left: 1px solid var(--hair); }
.artifactr.has-toast:not(.docked) { padding-bottom: 72px; }
.artifactr .cfm-toast { position: fixed; bottom: var(--toast-bottom, 14px); left: 14px; z-index: 8; display: flex; flex-direction: column; align-items: stretch; gap: 8px; max-width: min(36rem, calc(100cqw - 28px)); max-height: calc(100cqh - 28px); overflow-y: auto; padding: 8px 12px; border: 1px solid var(--strong-border); border-radius: 9px; background: var(--card); color: var(--txt); box-shadow: 0 10px 24px -8px var(--shadow); overflow-wrap: anywhere; transform: translate3d(0, 0, 0); opacity: 1; transition: transform 400ms ease, opacity 400ms ease; will-change: transform, opacity; }
@starting-style { .artifactr .cfm-toast { transform: translate3d(0, 14px, 0); opacity: 0; } }
.artifactr .cfm-toast.cfm-ok { border-color: var(--green); }
.artifactr .cfm-toast.cfm-error { border-color: var(--danger); }
.artifactr .cfm-toast-entry { display: flex; flex-direction: column; gap: 6px; }
.artifactr .cfm-toast-entry + .cfm-toast-entry { padding-top: 8px; border-top: 1px solid var(--hair); }
.artifactr .cfm-toast-row { display: flex; flex-wrap: wrap; align-items: center; gap: 6px 10px; }
.artifactr .cfm-toast-actions { display: flex; align-items: center; gap: 6px; margin-left: auto; }
.artifactr .cfm-toast-foot { display: flex; align-items: center; gap: 8px; }
.artifactr .cfm-toast-foot button { margin-left: auto; }
.artifactr .cfm-toast .failures { margin: 0; padding-left: 18px; max-height: 14cqh; overflow-y: auto; font-size: var(--fs-11-5); }
.artifactr .cfm-toast .result-note { margin: 0; font-size: var(--fs-11-5); color: var(--mute); }
.artifactr .cfm-toast-ttl { position: absolute; width: 0; height: 0; pointer-events: none; animation-name: cfm-toast-ttl; animation-timing-function: linear; animation-fill-mode: forwards; }
.artifactr .cfm-toast:is(:hover, :focus-within) .cfm-toast-ttl { animation-play-state: paused; }
@media (prefers-reduced-motion: reduce) {
	.artifactr .cfm-toast { transition: opacity 200ms ease; }
	@starting-style { .artifactr .cfm-toast { transform: translate3d(0, 0, 0); opacity: 0; } }
}
.scrim { display: none; position: fixed; inset: 0; z-index: 9; background: rgb(0 0 0 / 55%); }
.frame:has(dialog[open]) .scrim { display: block; }
.artifactr dialog[open] { position: fixed; inset: 0; z-index: 10; margin: auto; block-size: fit-content; max-width: calc(100cqw - 24px); max-height: calc(100cqh - 24px); overflow-y: auto; }
.artifactr dialog:focus, .artifactr #artifact-list:focus { outline: none; }
.artifactr dialog.confirm[open] { margin-block: auto 8px; }
.artifactr dialog.confirm.top[open] { margin-block: 8px auto; }
`;

const styles = () => {
	const css = [
		tokens(),
		FRAME,
		...["app.css", "artifactr/artifactr.css"].map((name) => inFrame(read(join(lib, name)))),
		EXTRA,
	].join("\n");
	const left = /@media[^{]*max-width|\d[sld]?v[hw]\b|:root|\bbody\b/.exec(css.replaceAll(/\/\*[\s\S]*?\*\//g, ""));
	if (left !== null) throw new Error(`the styles still name the window: ${left[0]}`);
	return css;
};

const result = await build({
	entryPoints: [join(here, "src/mount.ts")],
	bundle: true,
	write: false,
	metafile: true,
	format: "iife",
	globalName: "__servr",
	target: "es2023",
	// Keep strings on single lines so Svelte's multiline whitespace literals never fail `git diff --check`.
	supported: { "template-literal": false },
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
				const orStandIn = (path) => ({ path: STAND_INS.has(path) ? join(here, "src", STAND_INS.get(path)) : path });
				onResolve({ filter: /^roam:/ }, ({ path }) => orStandIn(path));
				onResolve({ filter: /^servr:/ }, ({ path }) => orStandIn(join(lib, path.slice("servr:".length))));
				// The window's width is the frame's, only for the page: Svelte's own module stays for the rest.
				onResolve({ filter: /^svelte\/reactivity$/ }, ({ importer }) =>
					importer.startsWith(lib) ? { path: join(here, "src/frame-width.ts") } : undefined,
				);
				onResolve({ filter: /^\.{1,2}\/.*\.ts$/ }, ({ path, resolveDir }) =>
					resolveDir.startsWith(lib) ? orStandIn(join(resolveDir, path)) : undefined,
				);
				onLoad({ filter: /\.ts$/ }, ({ path }) => {
					if (!path.startsWith(lib)) return undefined;
					const rel = relative(resolve(servr), path).replaceAll("\\", "/");
					let contents = read(path);
					if (path.endsWith("/artifactr/list.ts")) contents = changed("list.ts", contents, LIST_CHANGES);
					else if (path.endsWith("/artifactr/live.ts")) contents = changed("live.ts", contents, LIVE_CHANGES);
					checkSource(rel, contents);
					return { contents, loader: "ts" };
				});
				onLoad({ filter: /\.svelte$/ }, ({ path }) => {
					const fromServr = path.startsWith(lib);
					const rel = (fromServr ? relative(resolve(servr), path) : relative(here, path)).replaceAll("\\", "/");
					const text = fromServr ? read(path) : readFileSync(path, "utf8");
					const source = path.endsWith("/ArtifactrIndex.svelte")
						? changed("ArtifactrIndex.svelte", text, INDEX_CHANGES)
						: text;
					if (fromServr) checkSource(rel, source);
					// Pass a path relative to servr so `--check` gives identical output from any folder.
					const { js } = compile(source, { filename: rel, generate: "client", css: "external", dev: false });
					return { contents: js.code, loader: "js", resolveDir: dirname(path) };
				});
			},
		},
	],
});
const [output] = result.outputFiles;
// Pin servr's route loaders by shape and source digest: `mount.ts` mirrors their initial query -> list call.
for (const [file, args, list] of [
	["+page.ts", "", "live"],
	["archive/+page.ts", ", true", "archived"],
]) {
	changed(`routes/artifactr/${file}`, read(join(app, "src/routes/artifactr", file)), [
		[
			`const view = fromFragment(location.pathname === url.pathname && location.hash || url.search${args});\n\treturn { first: await listArtifactrItems('${list}', toFragment(view)) };`,
			"",
		],
	]);
}
const digest = createHash("sha256");
for (const [name, text] of [...used].sort(([a], [b]) => (a < b ? -1 : 1))) digest.update(`${name}\0${text}\0`);
const head = `// Generated by servr-ui/build.mjs. Do not edit.
// From servr's Artifactr page (tenant-pi, packages/servr), sources sha256 ${digest.digest("hex").slice(0, 16)}, with Svelte ${VERSION}.
//
${bundleLicenses(result.metafile, join(app, "node_modules"))}
// biome-ignore-all lint: generated
// biome-ignore-all assist: generated
// biome-ignore format: generated
export const { mountArtifactr, fromFragment } = (() => {
`;
const foot = "return __servr;\n})();\n";
const target = join(here, "artifactr-ui.js");
const text = `${head}${output.text}${foot}`;
if (mode === "--check") {
	if (readFileSync(target, "utf8") !== text) {
		console.error("artifactr-ui.js is not what this servr gives: run servr-ui/build.mjs without --check");
		process.exit(1);
	}
} else writeFileSync(target, text);
console.log(`artifactr-ui.js: ${text.length} bytes from ${used.size} files of servr`);
