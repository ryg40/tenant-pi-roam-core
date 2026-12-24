// A store of the test's own on "another computer": an artifactr that lists it, an ssh that runs its command here, and a
// log of every program that the plugin starts. Never the real store: all of it is in the test's folder, by XDG and PATH.

import { chmod, mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";

/** A listed HTML page, and the text in it, with elements that connect to another computer without a script. */
export const HTML = {
	slug: "htmlhtmlhtmlhtmlhtmlhtmlhtmlhtml",
	text: `<!doctype html><LINK\frel=preconnect href="https://far.invalid"><base href="https://far.invalid"><p>stored</p>
		<svg><metadata>m</metadata><rect/></svg><i title="a <name">i</i>
		<svg><foreignObject><link/rel=preconnect href="https://far.invalid"></foreignObject></svg>
		<iframe src="https://far.invalid"></iframe><object data="https://far.invalid"></object>
		<iframe title="a" srcdoc="<b>in</b>&lt;link rel=preconnect href=https://far.invalid&gt;"></iframe>
		<a href="https://far.invalid/">web</a> <a href="#end">end</a>
		<a title=">" href="/?app=near">relative</a>
		<a title="<iframe srcdoc='">' " href="/?app=near">behind a frame</a>`,
};

/** A listed page whose slug reads as an option: an old artifactr could make one. */
export const DASHED = "-dashdashdashdashdashdashdashdas";

const entry = (slug: string) => ({
	slug,
	title: slug,
	expires: "never",
	repo: null,
	created: "2026-01-02T03:04:05Z",
	fileName: "page.html",
	archived: false,
});

/** Makes the store in `folder` and puts its programs first in this process's `PATH`. */
export async function standInStore(folder: string) {
	const bin = join(folder, "bin");
	const log = join(folder, "log");
	const program = async (name: string, script: string) => {
		await writeFile(join(bin, name), `#!/bin/sh\necho "${name} $*" >> '${log}'\n${script}\n`);
		await chmod(join(bin, name), 0o755);
	};
	await mkdir(bin, { recursive: true });
	await mkdir(join(folder, "config/tenant-servr"), { recursive: true });
	await writeFile(join(folder, "config/tenant-servr/config.json"), JSON.stringify({ remote: "store.invalid" }));
	await writeFile(join(folder, "list.json"), JSON.stringify([entry(HTML.slug), entry(DASHED)]));
	for (const slug of [HTML.slug, DASHED]) {
		await mkdir(join(folder, "data/tenant-artifactr/store", slug), { recursive: true });
		await writeFile(join(folder, "data/tenant-artifactr/store", slug, "source"), HTML.text);
	}
	await program("artifactr", `[ "$2" = list ] && exec cat '${join(folder, "list.json")}'\nexit 2`);
	// Its last argument is the remote command line.
	await program("ssh", 'for last; do :; done; exec sh -c "$last"');
	const before = { ...process.env };
	Object.assign(process.env, {
		HOME: folder,
		PATH: `${bin}:${before.PATH}`,
		XDG_CONFIG_HOME: join(folder, "config"),
		XDG_DATA_HOME: join(folder, "data"),
	});
	return {
		/** The programs that ran since the last call, but for the plain list. */
		ran: async () => {
			const lines = (await readFile(log, "utf8")).split("\n");
			await writeFile(log, "");
			return lines.filter((line) => line !== "" && line !== "artifactr --json list");
		},
		restore: () => {
			for (const name of ["HOME", "PATH", "XDG_CONFIG_HOME", "XDG_DATA_HOME"]) {
				if (before[name] === undefined) delete process.env[name];
				else process.env[name] = before[name];
			}
		},
	};
}
