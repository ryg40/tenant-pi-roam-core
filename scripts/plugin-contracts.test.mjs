// A plugin of plugins-local/ cannot import from another one, so it writes down again what it takes from it. Pi Roam
// binds the two by name and shape, and refuses a copy that differs. This test finds each copy by itself and compares it
// with its original.
//
// It runs the .ts files that use a plugin's name, with a stand-in for every package, which only records what is
// declared: so it needs no install and no build. A copy is a declaration under the name of another plugin.
//
// Two whole files are copies too: the light colours of servr's pages, and the script for the links of an HTML page. The
// last tests compare them.
//
// It does not find or compare these. Look at them when you change the original:
//   - the props of a component: they are types only. The test skips such a copy by name, once it saw that the original exists;
//   - a contract of a plugin that is not in this folder, for example one of Pi Roam: it skips this copy too;
//   - an id that is only a string ("tenant.hc-start.start"), the pieces of an address, and a data-* mark in CSS.

import assert from "node:assert/strict";
import { existsSync, globSync, readFileSync } from "node:fs";
import { registerHooks } from "node:module";
import { join, sep } from "node:path";
import { test } from "node:test";
import { fileURLToPath, pathToFileURL } from "node:url";

const root = fileURLToPath(new URL("../plugins-local/", import.meta.url));
const paths = globSync("*/**/*.{ts,tsx}", { cwd: root, exclude: (path) => /(^|[\\/])(test|bench|node_modules)$/.test(path) });
const files = paths
	.map((path) => ({ path: path.split(sep).join("/"), text: readFileSync(join(root, path), "utf8") }))
	.filter(({ path }) => existsSync(join(root, path.split("/")[0], "plugin.json")));
const folderOf = (path) => path.split("/")[0];
/** The folder of each plugin, by the name of the plugin. */
const folders = new Map(
	files.map(({ path }) => [JSON.parse(readFileSync(join(root, folderOf(path), "plugin.json"), "utf8")).name, folderOf(path)]),
);

/** Every name that a plugin imports: the stand-in exports them all. */
const imported = new Set(
	files.flatMap(({ text }) =>
		[...text.matchAll(/^import (?!type )[^;]*?\{([^}]*)\}/gm)].flatMap(([, names]) =>
			names.split(",").flatMap((name) => /^\s*([A-Za-z]\w*)/.exec(name.replace(/^\s*type\s.*/, ""))?.[1] ?? []),
		),
	),
);

/** What a value of the stand-in is made of, as plain data. */
const madeOf = new WeakMap();
/** Every declaration: `{ path, plugin, method, id, shape }`. `shape` is `undefined` where only the text was read. */
const declared = [];

/** A value of a package: every use of it gives another one, which knows how it was made. */
function standIn(made) {
	const value = new Proxy(class {}, {
		get: (target, key) => {
			if (key === "prototype") return target.prototype;
			if (key === Symbol.toPrimitive) return () => JSON.stringify(made);
			if (key === Symbol.iterator) return () => [][Symbol.iterator]();
			return typeof key === "symbol" || key === "then" ? undefined : standIn({ of: made, key });
		},
		apply: (_target, _self, args) => standIn({ call: made, args: args.map(plain) }),
		construct: (_target, args) => standIn({ new: made, args: args.map(plain) }),
	});
	madeOf.set(value, made);
	return value;
}

/** `value` as data that can be compared: a function is its text. */
function plain(value) {
	if (madeOf.has(value)) return madeOf.get(value);
	if (typeof value === "function") return `${value}`;
	if (Array.isArray(value)) return value.map(plain);
	if (typeof value !== "object" || value === null || Object.getPrototypeOf(value) !== Object.prototype) return value;
	return Object.fromEntries(Object.entries(value).map(([key, each]) => [key, plain(each)]));
}

/** The stand-in for `plugin` in the file `path`: it records what is declared under the name. */
const pluginIn = (path) => (plugin) =>
	new Proxy(
		{},
		{
			get: (_target, method) => {
				if (method === "name") return plugin;
				return (id, shape) => {
					declared.push({ path, plugin, method, id, shape: plain(shape) ?? null });
					return standIn({ plugin, method, id });
				};
			},
		},
	);

globalThis.pluginContracts = (path, name) => (name === "plugin" ? pluginIn(path) : standIn(name));
const STAND_IN = "stand-in:";
const hooks = registerHooks({
	resolve: (specifier, context, next) => {
		const from = context.parentURL?.startsWith("file:") ? fileURLToPath(context.parentURL) : "";
		const own = /^\.\.?\/.*\.ts$/.test(specifier) || /^(node|file):/.test(specifier);
		if (own || !from.startsWith(root)) return next(specifier, context);
		return { url: STAND_IN + encodeURIComponent(from.slice(root.length).split(sep).join("/")), shortCircuit: true };
	},
	load: (url, context, next) => {
		if (!url.startsWith(STAND_IN)) return next(url, context);
		const path = JSON.stringify(decodeURIComponent(url.slice(STAND_IN.length)));
		const names = [...imported].map((name) => `export const ${name} = pluginContracts(${path}, "${name}");`);
		const source = [`export default pluginContracts(${path}, "default");`, ...names].join("\n");
		return { format: "module", source, shortCircuit: true };
	},
});
for (const { path, text } of files)
	if (path.endsWith(".ts") && /^import [^;]*plugin/im.test(text))
		await import(pathToFileURL(join(root, path)).href);
hooks.deregister();

// What does not run: a .tsx file, and a call inside a function.
const unread = [];
for (const { path, text } of files) {
	const own = [...folders].find(([, folder]) => folder === folderOf(path))[0];
	if (path.endsWith(".tsx"))
		for (const [, method, id] of text.matchAll(/lugin(?:\.name\))?\s*\.(\w+)(?:<[^()]*>)?\(\s*"([\w-]+)"/g))
			declared.push({ path, plugin: own, method, id });
	for (const [, plugin, method, id] of text.matchAll(
		/lugin\("([\w.-]+)"\)(?:\s*\.(\w+)(?:<[^()]*>)?\(\s*"([\w-]+)")?/g,
	)) {
		if (plugin === own) continue;
		if (declared.some((one) => one.path === path && one.plugin === plugin && one.id === id)) continue;
		if (method === "app") declared.push({ path, plugin, method, id, shape: null });
		else if (path.endsWith(".tsx") || method !== undefined)
			unread.push(`${path}: what it takes from ${plugin}`);
	}
}

test("each copy of another plugin's contract can be read: it stands at the top level of a .ts file", () => {
	assert.ok(declared.length > 0);
	assert.deepEqual(unread, []);
});

for (const { path, plugin, method, id, shape } of declared) {
	const folder = folders.get(plugin);
	if (folder === folderOf(path)) continue;
	test(`${path}: ${method} "${id}" of ${plugin} is as in that plugin`, (t) => {
		if (folder === undefined) return t.skip(`${plugin} is not in this folder`);
		const originals = declared.filter(
			(one) => folderOf(one.path) === folder && one.plugin === plugin && one.method === method && one.id === id,
		);
		assert.ok(originals.length > 0, `${folder} declares no ${method} "${id}"`);
		if (method === "component") return t.skip("its props are types only");
		const original = originals.find((one) => one.shape !== undefined);
		assert.ok(original !== undefined || method === "app", `${originals[0].path}: declare "${id}" in a .ts file`);
		if (method !== "app") assert.deepEqual(shape, original.shape, `${path} differs from ${folder}`);
	});
}

for (const file of [
	"light-page.module.css",
	"page-links.ts",
	"servr-here.ts",
	"page-entry.ts",
	"use-page-entry.ts",
])
	test(`${file} is the same in every plugin that has it: a repair of one copy alone leaves the fault in the others`, () => {
		const copies = globSync(`*/${file}`, { cwd: root }).map((path) => path.split(sep)[0]);
		assert.ok(copies.length > 1, `found ${copies.length}`);
		const [first, ...others] = copies.map((folder) => readFileSync(join(root, folder, file), "utf8"));
		for (const [at, other] of others.entries()) assert.equal(other, first, `${copies[at + 1]} differs from ${copies[0]}`);
	});
