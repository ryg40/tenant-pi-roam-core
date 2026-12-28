// Dependency graph of the page base bundle's eager vs lazy outputs (matching Chord's `buildBase`), for tests checking
// that `TextEditor`'s view, commands and Markdown grammar stay out of eager code and identifying their served chunk
// URLs from build metadata rather than hardcoded file names or counts.

import { dirname, parse, relative, resolve, sep } from "node:path";
import { esbuildBuild } from "@earendil-works/chord/plugins";
import { WEB_PREFIX } from "@earendil-works/chord/surfaces";
import type { Metafile } from "esbuild";

/** Packages deferred until `TextEditor` opens: view, commands and Markdown grammar (not `@codemirror/state`). */
export const DEFERRED_EDITOR_PACKAGES = [
	"@codemirror/view",
	"@codemirror/commands",
	"@codemirror/lang-markdown",
	"@lezer/markdown",
] as const;

/** Asset extensions matching `packages/chord/src/node/surfaces/served.ts`. */
const ASSET_EXTENSIONS = ["svg", "png", "jpg", "jpeg", "gif", "webp", "woff", "woff2", "ttf", "wasm"] as const;

/** Eager vs lazy input sets and deferred editor chunk URLs of a page base build. */
export type EditorGraph = {
	/** Normalized input paths in outputs reachable statically (`import-statement`) from the base entry. */
	readonly eagerInputs: readonly string[];
	/** Normalized input paths in outputs reachable only lazily (not in the eager graph). */
	readonly lazyInputs: readonly string[];
	/** Served URLs (`/_chord/web/lazy/...`) of lazy JS chunks holding any deferred editor package input. */
	readonly editorChunks: readonly string[];
};

/** Builds `entry` with Chord's browser base-bundle options and returns its eager vs lazy editor graph. */
export async function pageEditorGraph(entry: string, conditions: readonly string[]): Promise<EditorGraph> {
	const resolved = resolve(entry);
	const outdir = parse(resolved).root;
	// Use Chord's counted `esbuildBuild` so its idle `stop()` timer never lands on a build under way.
	const result = await esbuildBuild({
		stdin: { contents: 'import "chord:base-entry";', resolveDir: dirname(resolved), loader: "js" },
		outdir,
		entryNames: "base",
		assetNames: "assets/[name]-[hash]",
		publicPath: WEB_PREFIX,
		write: false,
		bundle: true,
		metafile: true,
		format: "esm",
		splitting: true,
		chunkNames: "lazy/[name].[hash]",
		logOverride: { "unsupported-dynamic-import": "error", "ignored-dynamic-import": "error" },
		platform: "browser",
		target: "es2022",
		minify: true,
		legalComments: "none",
		tsconfigRaw: "{}",
		jsx: "automatic",
		define: { "process.env.NODE_ENV": '"production"' },
		conditions: [...conditions, "module"],
		loader: Object.fromEntries(ASSET_EXTENSIONS.map((ext) => [`.${ext}`, "file" as const])),
		plugins: [
			{
				name: "chord-base-entry",
				setup(builder) {
					builder.onResolve({ filter: /^chord:base-entry$/ }, async ({ kind, resolveDir }) => {
						const { errors, path, namespace } = await builder.resolve(resolved, { kind, resolveDir });
						return errors.length > 0 ? { errors } : { path, namespace, sideEffects: true };
					});
				},
			},
		],
		logLevel: "silent",
	});
	return analyzeGraph(result.metafile, outdir);
}

/** Splits `metafile`'s outputs into the static closure from `base.js` and the remaining lazy chunks. */
function analyzeGraph(metafile: Metafile, outdir: string): EditorGraph {
	const keyOf = (path: string) => relative(outdir, resolve(path)).split(sep).join("/");
	const byKey = new Map(Object.entries(metafile.outputs).map(([path, output]) => [keyOf(path), output]));
	const eagerOutputs = new Set<string>();
	const visitEager = (key: string) => {
		if (eagerOutputs.has(key)) return;
		eagerOutputs.add(key);
		for (const imp of byKey.get(key)?.imports ?? []) {
			if (imp.kind === "import-statement") visitEager(keyOf(imp.path));
		}
	};
	visitEager("base.js");

	const lazyOutputs = new Set<string>();
	const visitLazy = (key: string) => {
		if (eagerOutputs.has(key) || lazyOutputs.has(key)) return;
		lazyOutputs.add(key);
		for (const imp of byKey.get(key)?.imports ?? []) {
			if (imp.kind === "import-statement" || imp.kind === "dynamic-import") visitLazy(keyOf(imp.path));
		}
	};
	for (const key of eagerOutputs) {
		for (const imp of byKey.get(key)?.imports ?? []) {
			if (imp.kind === "dynamic-import") visitLazy(keyOf(imp.path));
		}
	}

	const eagerInputs = new Set<string>();
	const lazyInputs = new Set<string>();
	const editorChunks: string[] = [];
	const normalize = (path: string) => resolve(path).split(sep).join("/");
	for (const key of eagerOutputs) {
		for (const input of Object.keys(byKey.get(key)?.inputs ?? {})) eagerInputs.add(normalize(input));
	}
	for (const key of lazyOutputs) {
		const inputs = Object.keys(byKey.get(key)?.inputs ?? {}).map(normalize);
		for (const input of inputs) lazyInputs.add(input);
		if (
			key.endsWith(".js") &&
			DEFERRED_EDITOR_PACKAGES.some((pkg) => inputs.some((input) => input.includes(`/node_modules/${pkg}/`)))
		) {
			editorChunks.push(`${WEB_PREFIX}${key}`);
		}
	}
	return { eagerInputs: [...eagerInputs], lazyInputs: [...lazyInputs], editorChunks };
}
