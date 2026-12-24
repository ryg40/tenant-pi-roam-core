// A store of the test's own on "another computer": an artifactr that lists it, a servr that keeps marks, an ssh that runs
// its command here, and a log of every program that the plugin starts. Never the real store: all of it is in the test's folder, by XDG and PATH.

import { chmod, mkdir, readFile, symlink, writeFile } from "node:fs/promises";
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

/** `band_counts.py`, as far as the plugin uses it: a page counts when it is not in the marks and its slug has no dash. */
const COUNTS = `
import json
SEEN_FILE = 'marks.json'
def unseen(items, rollout, seen):
    return [meta['slug'] for meta in items if rollout == 'then' and meta['slug'] not in seen and '-' not in meta['slug']]
class SeenMarks:
    def __init__(self, path):
        self.path = path
    def _read(self):
        try:
            return 'then', {user: set(slugs) for user, slugs in json.loads(self.path.read_text()).items()}
        except FileNotFoundError:
            return None
    def mark(self, user, slug, items, store=None):
        users = self._read()[1]
        users[user].add(slug)
        self.path.write_text(json.dumps({name: sorted(slugs) for name, slugs in users.items()}))
`;

/** `artifactr_store.py`: the folder names of the store are its slugs. */
const STORE = `
import os, pathlib
def store_dir():
    return pathlib.Path(os.environ['XDG_DATA_HOME'], 'tenant-artifactr/store')
def state_dir():
    return pathlib.Path(os.environ['HOME'])
def artifacts(store):
    return [{'slug': name} for name in sorted(os.listdir(store))]
`;

const entry = (slug: string) => ({
	slug,
	title: slug,
	expires: "never",
	repo: null,
	created: "2026-01-02T03:04:05Z",
	fileName: "page.html",
	archived: false,
});

/** The marks of a servr with two sign-in names, where no page was opened. */
export const NO_MARKS = { ann: [], bob: [] };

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
	const servr = join(folder, "packages/servr");
	for (const part of ["server", "bin"]) await mkdir(join(servr, part), { recursive: true });
	for (const [name, text] of Object.entries({ band_counts: COUNTS, artifactr_store: STORE }))
		await writeFile(join(servr, "server", `${name}.py`), text);
	await writeFile(join(servr, "bin/servr"), "");
	await symlink(join(servr, "bin/servr"), join(bin, "servr"));
	const marks = join(folder, "marks.json");
	await writeFile(marks, JSON.stringify(NO_MARKS));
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
		/** The slugs that servr's file of marks holds for each sign-in name. */
		marks: async (): Promise<unknown> => JSON.parse(await readFile(marks, "utf8")),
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
