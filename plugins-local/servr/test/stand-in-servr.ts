// A servr with a Walkr of the test's own on "another computer": the four modules that the plugin's program loads, an ssh
// that runs its command here, and a log of every request that reaches Walkr. Never the real ones: all of it is in the
// test's folder, by HOME, XDG and PATH.

import { chmod, mkdir, readFile, rename, rm, writeFile } from "node:fs/promises";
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

/** A 64-hex content hash in a 200 session answer: must pass through unmasked, unlike errors. */
export const CONTENT_SHA = "abcdef0123456789".repeat(4);

const session = {
	sessionId: SESSION,
	revision: 1,
	title: "Three ways",
	brief: "Pick one.",
	createdAt: "2026-01-02T03:04:05Z",
	isNew: true,
	options: [
		{ optionId: "a", label: "A", format: "html", content: HOSTILE, contentSha256: CONTENT_SHA },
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
PROTOCOL = int(text('protocol')) if os.path.exists(at('protocol')) else 14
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
    if method == 'GET' and path in ('/_walkr/compare/api/history', '/_walkr/compare/api/archive'):
        return True
    if method == 'GET' and re.fullmatch(r'/_walkr/(?:compare|feedback)/api/sessions/[0-9]{8}T[0-9]{6}Z-[a-f0-9]{12}', path):
        return True
    if method == 'GET' and re.fullmatch(r'/_walkr/compare/g/[a-f0-9]{64}', path):
        return True
    if method == 'POST' and re.fullmatch(r'/_walkr/(?:compare|feedback)/api/sessions/[0-9]{8}T[0-9]{6}Z-[a-f0-9]{12}/(?:seen|submit|respond|expand|splice|archive|restore|delete)', path):
        return True
    return False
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
        if how == 'unreadable-session':
            return 500, {}, json.dumps({'error': {'code': 'UNREADABLE', 'message': 'Corrupt record.'}}).encode()
        if how == 'oversized-get':
            big = dict(view, pad='x' * (12 * 1024 * 1024 + 1024))
            return 200, {}, json.dumps({'view': big}).encode()
        return (200, {}, json.dumps({'view': view}).encode()) if '/compare/' in path else (404, {}, b'{}')
    asked = json.loads(body)
    if how == 'lost-before':
        raise TimeoutError('secret ${SECRET}')
    if how == 'refuses':
        return 400, {}, json.dumps({'error': {'code': 'INVALID_REQUEST', 'message': 'Not ${SECRET} or ' + text('token') + '.'}}).encode()
    if path.endswith('/submit'):
        if view['result']:
            if view['result'].get('actionId') == asked.get('actionId'):
                return 200, {}, json.dumps({'view': view, 'result': {'outcome': 'submitted', 'replay': True, 'result': view['result']}}).encode()
            return 200, {}, json.dumps({'view': view, 'result': {'outcome': 'already-submitted', 'replay': True, 'result': view['result']}}).encode()
        view['result'] = {'actionId': asked['actionId'], 'pick': asked['pick'], 'submittedAt': '2026-01-02T04:00:00Z'}
        if asked.get('note'):
            view['result']['note'] = asked['note']
        view['revision'] += 1
        with open(at('session.json'), 'w') as file:
            json.dump(view, file)
    if how == 'die-after-post':
        os._exit(1)
    if how == 'lost-after':
        raise ConnectionResetError('secret ${SECRET}')
    if how == 'oversized-post':
        big = dict(view, pad='x' * (13 * 1024 * 1024 + 1024))
        return 200, {}, json.dumps({'view': big, 'result': {'outcome': 'submitted', 'replay': False, 'result': view['result']}}).encode()
    if how == 'oversized-post-no-result':
        big = dict(view, pad='x' * (13 * 1024 * 1024 + 1024))
        return 200, {}, json.dumps({'view': big}).encode()
    return 200, {}, json.dumps({'view': view, 'result': {'outcome': 'submitted', 'replay': False, 'result': view['result']}}).encode()
`;

/** The part of `travelr_page.py` that a refused file and a valid v3 read need. */
const TRAVELR = `
import base64, datetime, json, os
def page_path():
    return os.path.join(os.environ['HOME'], 'page.json')
def load_page_data(path):
    if not os.path.exists(path):
        return 'missing', None
    with open(path) as file:
        data = json.load(file)
    if data.get('schemaVersion') != 3:
        return 'error', f'The Travelr data file {path} does not have schemaVersion 3.'
    return 'ok', data
def parse_moment(value):
    return datetime.datetime.fromisoformat(value.replace('Z', '+00:00')) if value else None
def safe_href(value):
    if not isinstance(value, str) or not value:
        return None
    return value if value.startswith(('http://', 'https://', '/')) else None
def _prepare_model(data, now):
    return data
def _cursor(session):
    raw = json.dumps([session['endedAt'], session['sessionKey']]).encode('utf-8')
    return base64.urlsafe_b64encode(raw).decode('ascii').rstrip('=')
def summary(model, now):
    sessions = model['sessions']
    first = sessions[:8]
    nxt = _cursor(first[-1]) if len(sessions) > 8 else None
    return {
        'generatedAt': model.get('generatedAt', ''),
        'pageStale': False,
        'staleIssueDays': 14,
        'counts': {
            'sessions': len(sessions),
            'failedSessions': sum(1 for s in sessions if s['state'] == 'update failed'),
            'initiatives': len(model.get('initiatives', [])),
            'repos': len(model.get('repos', [])),
            'workstreams': sum(len(t.get('workstreams', [])) for t in model.get('initiatives', [])),
            'issues': 0,
            'staleIssues': len(model.get('stale', {}).get('items', [])),
            'proposals': len(model.get('proposals', {}).get('items', [])),
        },
        'initiatives': [t['initiative'] for t in model.get('initiatives', [])],
        'repos': [c['repo'] for c in model.get('repos', [])],
        'sessions': first,
        'sessionsNext': nxt,
    }
def stale_issues(model, now):
    return model.get('stale', {'staleIssueDays': 14, 'totalIssues': 0, 'counts': {'merged': 0, 'inactive': 0, 'drift': 0}, 'items': []})
def proposals(model, now):
    return model.get('proposals', {'staleIssueCount': 0, 'items': []})
def initiative_tree(model, now, init_id):
    return next(t for t in model.get('initiatives', []) if t['initiative']['id'] == init_id)
def repo_card(model, now, name):
    return next(c for c in model.get('repos', []) if c['repo']['name'] == name)
`;

/** `artifactr_store.py`: a servr that never ran has no state folder. */
const STORE = `
import datetime, os, pathlib
def state_dir():
    return pathlib.Path(os.environ['HOME'], 'no-state')
def now_utc():
    return datetime.datetime(2026, 1, 10, 12, 0, 0, tzinfo=datetime.timezone.utc)
`;

const EVENTS = `
import json, os, pathlib, re, stat

SESSION = re.compile(r'[0-9]{8}T[0-9]{6}Z-[a-f0-9]{12}')
SESSIONS = 5000

def short(value, limit=200):
    if not isinstance(value, str):
        return ''
    return re.sub(r'[\\x00-\\x1f\\x7f]+', ' ', value).strip()[:limit]

def compare_sessions(root, known, facts):
    flags = os.O_RDONLY | getattr(os, 'O_DIRECTORY', 0) | getattr(os, 'O_NOFOLLOW', 0) | getattr(os, 'O_CLOEXEC', 0)
    try:
        sfd = os.open(pathlib.Path(root) / 'sessions', flags)
    except OSError:
        return {}
    found = {}
    try:
        names = sorted(name for name in os.listdir(sfd) if SESSION.fullmatch(name))[-SESSIONS:]
        for name in names:
            try:
                dfd = os.open(name, flags, dir_fd=sfd)
            except OSError:
                continue
            try:
                fd = os.open('session.json', os.O_RDONLY | getattr(os, 'O_NOFOLLOW', 0), dir_fd=dfd)
                with open(fd, 'rb') as file:
                    info = os.fstat(fd)
                    if not stat.S_ISREG(info.st_mode):
                        continue
                    doc = json.loads(file.read())
                kept = facts(name, doc)
                if kept is not None:
                    found[name] = ((info.st_ino, info.st_mtime_ns, info.st_size), kept)
            except (OSError, ValueError):
                pass
            finally:
                os.close(dfd)
    finally:
        os.close(sfd)
    return found
`;

const COUNTS = `
import os, pathlib
import events

def walkr_roots(home=None):
    base = pathlib.Path.home() if home is None else pathlib.Path(home)
    if (base / 'count_fail').exists():
        raise RuntimeError('count failed')
    return base / '.local/.walkr/compare', base / '.local/.walkr/feedback'

def compare_waiting(name, doc):
    if not isinstance(doc, dict) or doc.get('sessionId') != name:
        return None
    return {'waiting': doc.get('status') == 'open'}

def feedback_waiting(name, doc):
    if not isinstance(doc, dict) or doc.get('sessionId') != name:
        return None
    return {'waiting': doc.get('status') in ('open', 'partial') and not doc.get('outcome')}

class WalkrWaiting:
    def __init__(self, installed=lambda: True):
        self.installed = installed
    def count(self):
        if not self.installed():
            return None
        roots = walkr_roots()
        return sum(
            1
            for root, check in zip(roots, (compare_waiting, feedback_waiting))
            for _, facts in events.compare_sessions(root, {}, check).values()
            if facts['waiting']
        )
`;

/** How Walkr takes the next write or read. */
export type How =
	| "answers"
	| "lost-before"
	| "lost-after"
	| "die-after-post"
	| "refuses"
	| "absent"
	| "unreadable-session"
	| "oversized-get"
	| "oversized-post"
	| "oversized-post-no-result";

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
	const modules = {
		walkr_front: FRONT,
		travelr_page: TRAVELR,
		events: EVENTS,
		band_counts: COUNTS,
		artifactr_store: STORE,
	};
	for (const [name, text] of Object.entries(modules)) await writeFile(join(servr, "server", `${name}.py`), text);
	await program(join(servr, "bin/servr"), "exit 1");
	// As the installer of servr writes it: a small text that names the real program.
	await program(join(bin, "servr"), `exec python3 "${join(servr, "bin/servr")}" "$@"`);
	// Its last argument is the remote command line.
	await program(join(bin, "ssh"), 'for last; do :; done; exec sh -c "$last"');
	const configFile = join(folder, "config/tenant-servr/config.json");
	const setRemote = (remote: string | null) =>
		writeFile(configFile, JSON.stringify(remote === null ? {} : { remote }));
	const walkrRoot = (kind: "compare" | "feedback") => join(folder, ".local/.walkr", kind);
	const writeWalkrRecord = async (
		kind: "compare" | "feedback",
		area: "sessions" | "archive",
		id: string,
		title: string,
		repo = "demo-repo",
		status = "open",
	) => {
		const dir = join(walkrRoot(kind), area, id);
		await mkdir(dir, { recursive: true });
		await writeFile(
			join(dir, "session.json"),
			JSON.stringify({ sessionId: id, title, status, ...(repo === "" ? {} : { repo: { name: repo } }) }),
		);
	};
	const write = (name: string, text: string) => writeFile(join(folder, name), text);
	const reset = async () => {
		await setRemote("store.invalid");
		await rm(join(folder, ".local/.walkr"), { recursive: true, force: true });
		await rm(join(folder, "count_fail"), { force: true });
		await writeWalkrRecord("compare", "sessions", SESSION, session.title, "demo-repo", "open");
		await write("session.json", JSON.stringify(session));
		await write("token", TOKENS[0]);
		await write("how", "answers");
		await write("protocol", "14");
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
		/** Walkr protocol reported by `walkr_front.PROTOCOL`. */
		protocol: (value: number) => write("protocol", String(value)),
		/** Walkr's server starts again: it has another page token. */
		restart: () => write("token", TOKENS[1]),
		/** The data file of Travelr. */
		travelr: (data: object) => write("page.json", JSON.stringify(data)),
		/** Adds a waiting Walkr session record in the stand-in store. */
		addWaiting: (id: string, title: string, repo = "demo-repo", kind: "compare" | "feedback" = "compare") =>
			writeWalkrRecord(kind, "sessions", id, title, repo, "open"),
		/** Marks a Walkr session record in the stand-in store as answered (not waiting). */
		answerWaiting: (id: string, title: string, repo = "demo-repo", kind: "compare" | "feedback" = "compare") =>
			writeWalkrRecord(kind, "sessions", id, title, repo, "submitted"),
		/** Removes a Walkr session record from the active sessions directory. */
		removeWaiting: (id: string, kind: "compare" | "feedback" = "compare") =>
			rm(join(walkrRoot(kind), "sessions", id), { recursive: true, force: true }),
		/** Writes a Walkr session directly into the archive directory. */
		archiveWaiting: (id: string, title: string, repo = "demo-repo", kind: "compare" | "feedback" = "compare") =>
			writeWalkrRecord(kind, "archive", id, title, repo, "open"),
		/** Restores an archived Walkr session back into the active sessions directory. */
		restoreArchived: async (id: string, kind: "compare" | "feedback" = "compare") => {
			await mkdir(join(walkrRoot(kind), "sessions"), { recursive: true });
			await rename(join(walkrRoot(kind), "archive", id), join(walkrRoot(kind), "sessions", id));
		},
		/** Makes `walkr-count` fail or succeed. */
		failCount: (fail: boolean) => (fail ? write("count_fail", "1") : rm(join(folder, "count_fail"), { force: true })),
		/** Changes the `remote` machine in `tenant-servr/config.json`. */
		setRemote,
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
