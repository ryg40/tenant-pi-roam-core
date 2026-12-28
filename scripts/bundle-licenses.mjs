// The license texts of the npm packages in a bundle, as comment lines for its head. The build.mjs scripts of the pages
// of servr in plugins-local/ use it: their licenses ask for the whole text in each copy, and a bundle goes into the
// repository, the core and an installed plugin as one file.

import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

/**
 * Returns the license text of each package from `nodeModules` with code in the outputs of esbuild's `metafile`, by name.
 * It throws for a package without a license file, and when it finds no package at all.
 */
export function bundleLicenses(metafile, nodeModules) {
	const names = new Set();
	for (const { inputs } of Object.values(metafile.outputs)) {
		for (const [path, { bytesInOutput }] of Object.entries(inputs)) {
			// `pkg:` is the namespace of travelr-ui/build.mjs for a path below node_modules.
			const name = /(?:^pkg:|.*\bnode_modules\/)((?:@[^/]+\/)?[^/]+)\//.exec(path)?.[1];
			if (name !== undefined && bytesInOutput > 0) names.add(name);
		}
	}
	if (names.size === 0) throw new Error("no npm package found in the bundle");
	return [...names]
		.sort()
		.map((name) => {
			const folder = join(nodeModules, name);
			const file = readdirSync(folder).find((entry) => /^licen[cs]e(\.(md|txt))?$/i.test(entry));
			if (file === undefined) throw new Error(`${name}: no license file`);
			const { version, license } = JSON.parse(readFileSync(join(folder, "package.json"), "utf8"));
			const text = readFileSync(join(folder, file), "utf8").trim();
			return [`${name} ${version}, license ${license}:`, "", ...text.split(/\r?\n/), ""]
				.map((line) => `// ${line}`.trimEnd())
				.join("\n");
		})
		.join("\n");
}
