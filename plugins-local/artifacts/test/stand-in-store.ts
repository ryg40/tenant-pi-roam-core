// A store of the test's own on "another computer": a servr with its marks, an ssh that runs its command here, and a log
// of every program that the plugin starts. Never the real store: all of it is in the test's folder, by XDG and PATH.

import { chmod, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";

/** The initial created timestamp and version of every seeded page in the stand-in store. */
export const VERSION = "2026-01-02T03:04:05Z";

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

/**
 * servr's module, as far as the plugin uses it. The store is one JSON file, a page's version matches its `meta.json`,
 * and a page counts as unopened when it is not in the marks and its slug has no dash.
 */
const SERVR = `
import json, os, pathlib, types
home = pathlib.Path(os.environ['HOME'])
print('a word of its log')

class Missing(Exception):
    pass

class Interrupted(Exception):
    pass

def read(name):
    return json.loads((home / name).read_text())

def write(name, value):
    (home / name).write_text(json.dumps(value))

def set_archived(store, slug, target, expected):
    items = read('items.json')
    meta = next((meta for meta in items if meta['slug'] == slug), None)
    if meta is None:
        raise Missing('missing')
    if expected != (meta['version'], meta['moveId']) or meta['archived'] == target:
        return None
    meta.update(archived=target, moveId=meta['moveId'] + 'm')
    write('items.json', items)
    return meta['moveId']

def read_thumbnail(store, slug, key):
    path = home / 'thumbs' / f'{slug}-{key}.jpg'
    return path.read_bytes() if path.exists() else None

def artifact_meta(store, slug):
    return next((meta for meta in read('items.json') if meta['slug'] == slug), None)

store_lib = types.SimpleNamespace(
    store_dir=lambda: home / 'data/tenant-artifactr/store', state_dir=lambda: home, set_archived=set_archived,
    read_thumbnail=read_thumbnail, artifacts=lambda store: read('items.json'), artifact_meta=artifact_meta,
    ReplacementInterrupted=Interrupted, NotAnArtifact=Missing)

def unseen(items, rollout, seen):
    return [meta['slug'] for meta in items if rollout == 'then' and not meta['archived']
            and meta['slug'] not in seen and '-' not in meta['slug']]

class SeenMarks:
    def __init__(self, path):
        self._in_mark = False
    def _read(self):
        fail = home / 'fail-marks-load'
        if self._in_mark and fail.exists():
            fail.unlink()
            return None
        try:
            data = read('marks.json')
        except (OSError, ValueError):
            return None
        return 'then', {user: set(slugs) for user, slugs in data.items()}
    def _load(self):
        found = self._read()
        if found is None:
            write('marks.json', {})
            return 'now', {}
        return found
    def mark(self, user, slug, items, store=None):
        self._in_mark = True
        try:
            rollout, users = self._load()
        finally:
            self._in_mark = False
        if slug not in unseen(items, rollout, users.get(user, set())):
            return
        users.setdefault(user, set()).add(slug)
        write('marks.json', {name: sorted(slugs) for name, slugs in users.items()})

band_counts = types.SimpleNamespace(SEEN_FILE='marks.json', SeenMarks=SeenMarks, unseen=unseen)
login_lib = types.SimpleNamespace(USER='admin')

def told(code=None):
    body = {} if code is None else {'error': {'code': code}}
    return types.SimpleNamespace(status=200 if code is None else 409, body=json.dumps(body))

def seen_write(handler, slug, expected):
    meta = next((meta for meta in read('items.json') if meta['slug'] == slug), None)
    if meta is None:
        return told('NOT_FOUND')
    if meta['archived']:
        return told('ARCHIVED')
    if expected is not None and expected != (meta['version'], meta['moveId']):
        return told('CHANGED')
    # The server of servr wrote its older marks over this one.
    lost = home / 'lose-one'
    if lost.exists():
        lost.unlink()
        return told()
    try:
        handler.server.seen.mark(handler.tailnet[1], slug, [meta])
    except OSError:
        return told('STORE_ERROR')
    return told()

def delete_write(handler, slug, expected):
    items = read('items.json')
    meta = next((meta for meta in items if meta['slug'] == slug), None)
    if meta is None:
        return told('NOT_FOUND')
    if not meta['archived']:
        return told('NOT_ARCHIVED')
    if expected is not None and expected != (meta['version'], meta['moveId']):
        return told('CHANGED')
    write('items.json', [entry for entry in items if entry['slug'] != slug])
    return told()

def listing(server, fresh):
    return read('items.json'), 'Retention: none', 'state'

def artifactr_item(meta):
    return meta
`;

const item = (slug: string, thumbnail: string | null = null) => ({
	slug,
	title: slug,
	file: "page.html",
	repo: "",
	type: "HTML",
	created: VERSION,
	updated: null,
	version: VERSION,
	moveId: "",
	revision: 0,
	size: 9,
	archived: false,
	thumbnail,
});

/** The marks of a servr with two sign-in names, where no page was opened. */
export const NO_MARKS = { ann: [], bob: [] };

/** Makes the store in `folder` and puts its programs first in this process's `PATH`. */
export async function standInStore(
	folder: string,
	pictures: Readonly<Record<string, { readonly key: string; readonly bytes: string }>> = {},
) {
	const bin = join(folder, "bin");
	const log = join(folder, "log");
	await mkdir(bin, { recursive: true });
	await mkdir(join(folder, "config/tenant-servr"), { recursive: true });
	await writeFile(join(folder, "config/tenant-servr/config.json"), JSON.stringify({ remote: "store.invalid" }));
	const slugs = [...new Set([HTML.slug, DASHED, ...Object.keys(pictures)])];
	await writeFile(
		join(folder, "items.json"),
		JSON.stringify(slugs.map((slug) => item(slug, pictures[slug]?.key ?? null))),
	);
	await writeFile(join(folder, "marks.json"), JSON.stringify(NO_MARKS));
	if (Object.keys(pictures).length > 0) {
		await mkdir(join(folder, "thumbs"), { recursive: true });
		for (const [slug, { key, bytes }] of Object.entries(pictures))
			await writeFile(join(folder, "thumbs", `${slug}-${key}.jpg`), bytes);
	}
	for (const slug of slugs) {
		const dir = join(folder, "data/tenant-artifactr/store", slug);
		await mkdir(dir, { recursive: true });
		await writeFile(join(dir, "source"), HTML.text);
		await writeFile(join(dir, "meta.json"), JSON.stringify({ slug, createdAt: VERSION, revision: 0 }));
	}
	const servr = join(folder, "packages/servr");
	for (const part of ["server", "bin"]) await mkdir(join(servr, part), { recursive: true });
	await writeFile(join(servr, "server/servr_server.py"), SERVR);
	await writeFile(join(servr, "bin/servr"), "");
	// As on a computer where a small program starts servr's own.
	await writeFile(join(bin, "servr"), `#!/bin/sh\nexec "${join(servr, "bin/servr")}" "$@"\n`);
	// Its last argument is the remote command line. The log gets it with the plugin's own word in plain text.
	// When `fail-next-reply` exists for a `changes` call, run the command (so the write lands) and then drop its reply.
	await writeFile(
		join(bin, "ssh"),
		`#!/bin/sh
for last; do :; done
word=\${last##* }
decoded="$(printf %s "$word" | tr '_-' '/+' | base64 -d 2>/dev/null || echo "$word")"
printf '%s %s\\n' "\${last% *}" "$decoded" >> '${log}'
if [ -f '${join(folder, "fail-next-list")}' ] && printf %s "$decoded" | grep -q '"list"'; then
	rm -f '${join(folder, "fail-next-list")}'
	exit 255
fi
if [ -f '${join(folder, "fail-next-pictures")}' ] && printf %s "$decoded" | grep -q '"pictures"'; then
	rm -f '${join(folder, "fail-next-pictures")}'
	exit 255
fi
if [ -f '${join(folder, "fail-next-reply")}' ] && printf %s "$decoded" | grep -q '"changes"'; then
	rm -f '${join(folder, "fail-next-reply")}'
	sh -c "$last" >/dev/null 2>&1 || true
	exit 255
fi
exec sh -c "$last"
`,
	);
	await chmod(join(bin, "ssh"), 0o755);
	const before = { ...process.env };
	Object.assign(process.env, {
		HOME: folder,
		PATH: `${bin}:${before.PATH}`,
		XDG_CONFIG_HOME: join(folder, "config"),
		XDG_DATA_HOME: join(folder, "data"),
	});
	return {
		/** The slugs that servr's file of marks holds for each sign-in name. */
		marks: async (): Promise<unknown> => JSON.parse(await readFile(join(folder, "marks.json"), "utf8")),
		/** The exact raw bytes of `marks.json` on disk. */
		rawMarks: () => readFile(join(folder, "marks.json"), "utf8"),
		/** The slugs of the pages that the store has, and whether each is archived. */
		pages: async (): Promise<Record<string, boolean>> => {
			const items: ReturnType<typeof item>[] = JSON.parse(await readFile(join(folder, "items.json"), "utf8"));
			return Object.fromEntries(items.map(({ slug, archived }) => [slug, archived]));
		},
		/** The next mark gets lost, as by a write of servr's server at the same moment. */
		loseOne: () => writeFile(join(folder, "lose-one"), ""),
		/** Removes servr's marks file to test that a missing marks file refuses seen and keeps NEW. */
		dropMarks: () => rm(join(folder, "marks.json"), { force: true }),
		/** Makes the next `_load` inside `mark()` return None, simulating a transient failure at mark load. */
		failMarksLoad: () => writeFile(join(folder, "fail-marks-load"), ""),
		/** Replaces a page on disk and in `items.json` after the server already read the list. */
		replaceOnDisk: async (slug: string, text: string) => {
			const dir = join(folder, "data/tenant-artifactr/store", slug);
			await writeFile(join(dir, "source"), text);
			await writeFile(join(dir, "meta.json"), JSON.stringify({ slug, createdAt: VERSION, revision: 1 }));
			const items: ReturnType<typeof item>[] = JSON.parse(await readFile(join(folder, "items.json"), "utf8"));
			await writeFile(
				join(folder, "items.json"),
				JSON.stringify(
					items.map((entry) =>
						entry.slug === slug ? { ...entry, version: `${VERSION} r1`, revision: 1 } : entry,
					),
				),
			);
		},
		/** Removes `meta.json` from a page directory while leaving `source` in place. */
		dropMeta: (slug: string) => rm(join(folder, "data/tenant-artifactr/store", slug, "meta.json"), { force: true }),
		/** Makes the next `changes` call apply on the store and then lose its SSH reply (exit 255). */
		failNextReply: () => writeFile(join(folder, "fail-next-reply"), ""),
		/** Makes the next `list` call fail with SSH exit 255. */
		failNextList: () => writeFile(join(folder, "fail-next-list"), ""),
		/** Makes the next `pictures` call fail with SSH exit 255. */
		failNextPictures: () => writeFile(join(folder, "fail-next-pictures"), ""),
		/** Adds a new page to the store as newest first. */
		addPage: async (slug: string, title: string, repo = "", archived = false) => {
			const dir = join(folder, "data/tenant-artifactr/store", slug);
			await mkdir(dir, { recursive: true });
			await writeFile(join(dir, "source"), HTML.text);
			await writeFile(join(dir, "meta.json"), JSON.stringify({ slug, createdAt: VERSION, revision: 0 }));
			const items: ReturnType<typeof item>[] = JSON.parse(await readFile(join(folder, "items.json"), "utf8"));
			await writeFile(
				join(folder, "items.json"),
				JSON.stringify([{ ...item(slug), title, repo, archived }, ...items]),
			);
		},
		/** Temporarily removes `slug` from `items.json` and returns its entry so a later read can restore it. */
		omitPage: async (slug: string) => {
			const items: ReturnType<typeof item>[] = JSON.parse(await readFile(join(folder, "items.json"), "utf8"));
			const removed = items.find((entry) => entry.slug === slug);
			await writeFile(join(folder, "items.json"), JSON.stringify(items.filter((entry) => entry.slug !== slug)));
			return removed;
		},
		/** Restores a previously omitted item into `items.json`. */
		restoreOmitted: async (entry: ReturnType<typeof item>) => {
			const items: ReturnType<typeof item>[] = JSON.parse(await readFile(join(folder, "items.json"), "utf8"));
			await writeFile(join(folder, "items.json"), JSON.stringify([...items, entry]));
		},
		/** The programs that ran since the last call, but for the plain list. */
		ran: async () => {
			const lines = (await readFile(log, "utf8")).split("\n");
			await writeFile(log, "");
			return lines.filter((line) => line !== "" && !line.includes('["list"'));
		},
		restore: () => {
			for (const name of ["HOME", "PATH", "XDG_CONFIG_HOME", "XDG_DATA_HOME"]) {
				if (before[name] === undefined) delete process.env[name];
				else process.env[name] = before[name];
			}
		},
	};
}
