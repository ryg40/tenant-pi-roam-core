// A servr with a Walkr of the test's own on "another computer": the four modules that the plugin's program loads, an ssh
// that runs its command here, and a log of every request that reaches Walkr. Never the real ones: all of it is in the
// test's folder, by HOME, XDG and PATH.

import { chmod, mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";

/** The secret address of Walkr's page and its page token, before and after a restart of its server. */
export const SECRET = "5ec2e7".padEnd(64, "0");
export const TOKENS = ["token-of-the-first-run", "token-of-the-second-run"] as const;

/** An open session with an HTML option that wants to run, to load and to connect, also in pages inside of it. */
export const SESSION = "20260102T030405Z-0123456789ab";
export const HOSTILE =
	'<p>Hello</p><link rel="preconnect" href="http://foreign.invalid"><img src="http://foreign.invalid/a.png">' +
	'<iframe srcdoc="&lt;link rel=&quot;preconnect&quot; href=&quot;http://foreign.invalid&quot;&gt;"></iframe>' +
	'<svg><foreignObject><IFRAME\fsrcdoc="&#60;link rel=preconnect href=//foreign.invalid>"></foreignObject></svg>' +
	'<object data="data:text/html,<link rel=preconnect href=//foreign.invalid>"></object><embed src="data:text/html,a">' +
	'<base href="//foreign.invalid"><meta http-equiv="refresh" content="0;url=//foreign.invalid"><script>run()</script>' +
	'<svg><metadata>made by</metadata><rect/></svg><p title="a <name">Text</p>';

const session = {
	sessionId: SESSION,
	revision: 1,
	title: "Three ways",
	brief: "Pick one.",
	createdAt: "2026-01-02T03:04:05Z",
	isNew: true,
	options: [
		{ optionId: "a", label: "A", format: "html", content: HOSTILE },
		{ optionId: "b", label: "B", format: "text", content: "b" },
	],
	result: null,
};

/** `walkr_front.py`: what a request does is in the files of the folder that the test writes (`how`, `token`). */
const FRONT = `
import json, os, re
HERE = os.environ['HOME']
def at(name):
    return os.path.join(HERE, name)
def text(name):
    with open(at(name)) as file:
        return file.read()
class Closed(Exception):
    pass
class OpenFailed(Exception):
    def __init__(self, code):
        super().__init__('secret ${SECRET}')
        self.code = code
def read_record():
    return 1, 1
def installed():
    return True
def listed(method, path):
    return True
def mask(words):
    return re.sub('[a-f0-9]{64}', '<secret>', words)
def open_page(cwd=None):
    if text('how') == 'absent':
        raise OpenFailed(4)
    return '/_walkr/compare/g/${SECRET}'
def forward(method, path, headers, body):
    with open(at('log'), 'a') as log:
        log.write(method + ' ' + path.replace('${SECRET}', '<secret>') + '\\n')
    how = text('how')
    if '/g/' in path:
        return 200, {}, ('<body data-token="' + text('token') + '">').encode()
    if headers.get('X-Human-Review-Token') != text('token'):
        return 401, {}, b'{"error":{"code":"UNAUTHORIZED","message":"no"}}'
    view = json.loads(text('session.json'))
    if method == 'GET':
        if path.endswith('/history') or path.endswith('/archive'):
            row = {'ref': view['sessionId'], 'type': 'compare', 'title': view['title'], 'status': 'open', 'time': None}
            return 200, {}, json.dumps({'rows': [row]}).encode()
        return (200, {}, json.dumps({'view': view}).encode()) if '/compare/' in path else (404, {}, b'{}')
    asked = json.loads(body)
    if how == 'lost-before':
        raise TimeoutError('secret ${SECRET}')
    if how == 'refuses':
        return 400, {}, json.dumps({'error': {'code': 'INVALID_REQUEST', 'message': 'Not ${SECRET}.'}}).encode()
    if path.endswith('/submit'):
        if view['result']:
            return 200, {}, b'{"result":{"outcome":"already-submitted"}}'
        view['result'] = {'actionId': asked['actionId'], 'pick': asked['pick'], 'submittedAt': '2026-01-02T04:00:00Z'}
        view['revision'] += 1
        with open(at('session.json'), 'w') as file:
            json.dump(view, file)
    if how == 'lost-after':
        raise ConnectionResetError('secret ${SECRET}')
    return 200, {}, b'{"result":{"outcome":"submitted"}}'
`;

/** The part of `travelr_page.py` that a refused file and a time need. */
const TRAVELR = `
import datetime, json, os
def page_path():
    return os.path.join(os.environ['HOME'], 'page.json')
def load_page_data(path):
    if not os.path.exists(path):
        return 'missing', None
    with open(path) as file:
        if json.load(file).get('schemaVersion') != 3:
            return 'error', f'The Travelr data file {path} does not have schemaVersion 3.'
    raise RuntimeError('the test has no data of version 3')
def parse_moment(value):
    return datetime.datetime.fromisoformat(value.replace('Z', '+00:00')) if value else None
`;

/** `artifactr_store.py`: a servr that never ran has no state folder. */
const STORE = `
import os, pathlib
def state_dir():
    return pathlib.Path(os.environ['HOME'], 'no-state')
`;

const COUNTS = `
class WalkrWaiting:
    def __init__(self, installed):
        pass
    def count(self):
        return 1
`;

/** How Walkr takes the next write. */
export type How = "answers" | "lost-before" | "lost-after" | "refuses" | "absent";

/** Makes the stand-in in `folder` and puts its programs first in this process's `PATH`. */
export async function standInServr(folder: string) {
	const bin = join(folder, "bin");
	const servr = join(folder, "packages/servr");
	const program = async (path: string, script: string) => {
		await writeFile(path, `#!/bin/sh\n${script}\n`);
		await chmod(path, 0o755);
	};
	for (const place of [bin, join(servr, "server"), join(servr, "bin"), join(folder, "config/tenant-servr")])
		await mkdir(place, { recursive: true });
	const modules = { walkr_front: FRONT, travelr_page: TRAVELR, band_counts: COUNTS, artifactr_store: STORE };
	for (const [name, text] of Object.entries(modules)) await writeFile(join(servr, "server", `${name}.py`), text);
	await program(join(servr, "bin/servr"), "exit 1");
	// As the installer of servr writes it: a small text that names the real program.
	await program(join(bin, "servr"), `exec python3 "${join(servr, "bin/servr")}" "$@"`);
	// Its last argument is the remote command line.
	await program(join(bin, "ssh"), 'for last; do :; done; exec sh -c "$last"');
	await writeFile(join(folder, "config/tenant-servr/config.json"), JSON.stringify({ remote: "store.invalid" }));
	const write = (name: string, text: string) => writeFile(join(folder, name), text);
	const reset = async () => {
		await write("session.json", JSON.stringify(session));
		await write("token", TOKENS[0]);
		await write("how", "answers");
		await write("log", "");
	};
	await reset();
	const names = ["HOME", "PATH", "XDG_CONFIG_HOME"] as const;
	const before = names.map((name) => [name, process.env[name]] as const);
	Object.assign(process.env, {
		HOME: folder,
		PATH: `${bin}:${process.env.PATH}`,
		XDG_CONFIG_HOME: join(folder, "config"),
	});
	return {
		reset,
		/** What Walkr does with the next write. */
		takes: (how: How) => write("how", how),
		/** Walkr's server starts again: it has another page token. */
		restart: () => write("token", TOKENS[1]),
		/** The data file of Travelr. */
		travelr: (data: object) => write("page.json", JSON.stringify(data)),
		/** The writes that reached Walkr. */
		writes: async () =>
			(await readFile(join(folder, "log"), "utf8")).split("\n").filter((line) => line.startsWith("POST")),
		restore: () => {
			for (const [name, value] of before) {
				if (value === undefined) delete process.env[name];
				else process.env[name] = value;
			}
		},
	};
}
