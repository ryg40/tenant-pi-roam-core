// A home folder of the test's own with settings that hold secrets, and a servr: a small stand-in, or a real one with
// `CONFIGURATR_SERVR=<packages/servr of tenant-pi>`. Never the settings of the person who runs the tests: both servrs
// find their files by HOME and XDG.

import { chmod, mkdir, readdir, readFile, rm, symlink, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { ACCOUNT_PROGRAMS, HARNESS_ENV, HARNESS_NAMES, HARNESSES } from "../harnesses.ts";

/** Invented texts of the scratch settings that must not reach a page. The token is put together here for secret scans. */
export const SECRETS = {
	token: `sk-proj-${"abcdefghijklmnop"}1234`,
	hash: "0123456789abcdef0123456789abcdef",
	mail: "someone@mail.example",
	account: "12345678-9abc-4def-8123-456789abcdef",
	login: "hunter2hunter2",
	aws: "123456789012",
} as const;

const PI_SETTINGS = {
	defaultModel: "luna",
	theme: `x ${SECRETS.token}`,
	enabledModels: ["openai/luna", `x/${SECRETS.hash}`],
	packages: [`https://me:${SECRETS.login}@host.example/pack`, { source: "npm:pack@1.2.3", extensions: [] }],
};

const ROLES = {
	roles: { worker: { pi: { model: "luna", thinking: "medium" } }, scout: { pi: { model: SECRETS.account } } },
};

/** What a test puts into the home beside the setup of Pi. */
export type More = {
	/** The JSON files, by their path in the home. */
	readonly files?: { readonly [path: string]: object };
	/** The programs that print one line, by their name. */
	readonly programs?: { readonly [name: string]: string };
};

/** Makes the home in `folder` with `more` in it, and puts its programs first in this process's `PATH`. */
export async function scratchHome(folder: string, { files = {}, programs = {} }: More = {}) {
	const bin = join(folder, "bin");
	const pi = join(folder, ".pi/profiles/tenant-pi/settings.json");
	const write = async (path: string, text: string, mode = 0o644) => {
		await mkdir(dirname(path), { recursive: true });
		await writeFile(path, text);
		await chmod(path, mode);
	};
	const json = (path: string, value: object) => write(path, `${JSON.stringify(value, null, 2)}\n`);
	await json(pi, PI_SETTINGS);
	await json(join(folder, ".config/herdr-skill/models.json"), ROLES);
	for (const [path, value] of Object.entries(files)) await json(join(folder, path), value);
	// Each has a stand-in, so that no test runs a program of this computer.
	for (const program of [...ACCOUNT_PROGRAMS.map((one) => one.program), ...HARNESSES])
		await write(join(bin, program), "#!/bin/sh\nexit 1\n", 0o755);
	await write(join(bin, "codex-account"), `#!/bin/sh\necho 'Codex 1: meter enabled'\necho '${SECRETS.mail}'\n`, 0o755);
	for (const [name, line] of Object.entries(programs))
		await write(join(bin, name), `#!/bin/sh\necho '${line}'\n`, 0o755);
	const real = process.env.CONFIGURATR_SERVR;
	const servr = real ?? join(folder, "servr");
	if (real === undefined) {
		for (const [name, text] of Object.entries(STAND_IN)) await write(join(servr, "server", name), text);
		await json(join(servr, "server/harnesses.json"), HARNESS_NAMES);
	}
	await symlink(join(servr, "server", "servr_server.py"), join(bin, "servr"));

	const before = { ...process.env };
	Object.assign(process.env, { HOME: folder, PATH: `${bin}:${before.PATH}` });
	const isolated = [
		"XDG_CONFIG_HOME",
		"XDG_DATA_HOME",
		"XDG_STATE_HOME",
		"XDG_CACHE_HOME",
		"XDG_RUNTIME_DIR",
		"PI_CODING_AGENT_DIR",
		"HERDR_SKILL_STATE_DIR",
		"OPENVIKING_CLI_CONFIG_FILE",
		"OPENVIKING_CONFIG_FILE",
		"AGENTCORE_MEMORY_CONFIG",
		"AGENTCORE_MEMORY_CONFIG_FILE",
		...HARNESS_ENV,
	];
	for (const name of isolated) delete process.env[name];
	return {
		/** The settings of Pi. */
		pi: {
			text: () => readFile(pi, "utf8"),
			write: (text: string) => writeFile(pi, text),
			/** What servr's copies of them hold. */
			backups: async () => {
				const names = (await readdir(dirname(pi))).filter((name) => name.includes(".bak-"));
				return Promise.all(names.map((name) => readFile(join(dirname(pi), name), "utf8")));
			},
		},
		/** Runs `body` while the stand-in can't copy the settings of Pi. */
		whileNoCopy: async (body: () => Promise<void>) => {
			const mark = join(dirname(pi), NO_COPY);
			await writeFile(mark, "");
			try {
				await body();
			} finally {
				await rm(mark);
			}
		},
		/** Runs `body` while the settings of Pi and `files` are no valid JSON. */
		whileBroken: async (body: () => Promise<void>) => {
			const broken = await Promise.all(
				[pi, ...Object.keys(files).map((path) => join(folder, path))].map(async (path) => ({
					path,
					text: await readFile(path, "utf8"),
				})),
			);
			try {
				for (const { path } of broken) await writeFile(path, '{ "model": ');
				await body();
			} finally {
				for (const { path, text } of broken) await writeFile(path, text);
			}
		},
		restore: () => {
			for (const name of ["HOME", "PATH", ...isolated]) {
				if (before[name] === undefined) delete process.env[name];
				else process.env[name] = before[name];
			}
		},
	};
}

/** The file beside the settings that lets the stand-in fail to copy them. */
const NO_COPY = "no-copy";

/** The parts of servr's modules that the plugin calls, over the settings of each harness of the page. It hides nothing. */
const STAND_IN = {
	"servr_server.py": "def read_config_object():\n    return None\n",
	"configuratr_page.py": `
import json
from pathlib import Path

def places(config):
    return {'home': Path.home(), 'kit': Path('/'), 'profile': Path('/')}

NAMES = json.loads(Path(__file__).with_name('harnesses.json').read_text())

def settings_files(where):
    return {name: where['home'] / ('.pi/profiles/tenant-pi' if name == 'pi' else '.' + name) / 'settings.json'
            for name in NAMES}

def shown_path(path, home):
    return f'~/{path.relative_to(home)}'

def read_json(path):
    try:
        return json.loads(path.read_text()), 'ok'
    except FileNotFoundError:
        return None, 'missing'
    except ValueError:
        return None, 'not valid'

def gather(config, inventory):
    inventory.read(None, None)
    where = places(config)
    return {name: (shown_path(path, where['home']), *read_json(path)) for name, path in settings_files(where).items()}

def run_inventory(kit, profile):
    return {'items': {}, 'error': None}

EDIT = {name: {'defaultModel': ('text',), 'theme': ('text',), 'defaultTools': ('list',), 'enabledModels': ('list',)}
        if name == 'pi' else {'model': ('text',), 'theme': ('text',)} for name in NAMES}

def scrub(value):
    return value

KEYS = {name: ('defaultModel', 'theme', 'packages', 'defaultTools', 'enabledModels') if name == 'pi' else ('model', 'theme', 'enabledPlugins')
        for name in NAMES}

EXPLAINS = [
    {'id': 'x-core', 'name': 'core', 'title': 'Core', 'description': 'Core module.',
     'when_on': 'Always active.', 'when_off': 'Unavailable.', 'needs': '', 'docs': 'docs/guides/modules.md#core',
     'guide': '## Core\\n\\nToken hint sk-proj-abcdefghijklmnop1234 stays hidden.'},
]

def explanation_list(config):
    return EXPLAINS

def explanation(item):
    return item

def inventory(data, edit):
    values = {name: {key: (found or {}).get(key) for key in KEYS[name]} for name, (_, found, _) in data.items()}
    return {
        'edit': bool(edit), 'host': 'scratch-host', 'time': '', 'note': '', 'catalog': 'ok', 'inventoryError': None,
        'hosts': [{'name': 'other-host', 'url': 'https://other.example/configuratr'}],
        'snapshotButton': {'slug': 'abc', 'last': None, 'error': None},
        'skillsVersion': '0' * 64,
        'skillsOff': None,
        'choices': {'levels': ['low', 'medium', 'high'], 'herdrRoles': ['worker'], 'herdrHarnesses': list(NAMES), 'herdrSlots': ['1']},
        'harnesses': [{'id': name, 'short': name[:2], 'levels': ['low', 'medium', 'high'], 'lowest': None} for name in NAMES],
        'groups': [{'id': 'base', 'title': 'Base', 'items': [
            {'name': 'core', 'title': 'Core', 'state': 'on', 'kind': 'on', 'installed': '1.0.0', 'pinned': '1.0.0', 'explain': 'x-core'}
        ]}],
        'skills': [{'path': 'skills/one', 'name': 'one', 'description': '', 'explain': 'x-core',
                    'links': {name: False for name in NAMES}, 'locks': {}, 'hints': {}}],
        'settings': [{'harness': name, 'label': label, 'path': path, 'state': state,
                      'keys': [{'key': key, 'value': value, 'explain': 'x-core'}
                               for key, value in values[name].items() if value is not None],
                      'controls': [{'key': key, 'explain': 'x-core',
                                    'kind': 'list' if key in ('defaultTools', 'enabledModels') else 'read-only' if key in ('packages', 'enabledPlugins') else 'text'}
                                   for key in KEYS[name]]}
                     for name, (path, _, state) in data.items() for label in [NAMES[name]]],
        'harnessLabels': NAMES,
        'models': [{'source': 'Harness default', 'role': '', 'harness': label, 'model': values[name][KEYS[name][0]],
                    'thinking': None, 'explain': 'x-core'}
                   for name, label in NAMES.items()],
        'modelsFile': {'path': '~/.config/herdr-skill/models.json', 'state': 'ok', 'current': []},
        'explanations': [{'id': item['id'], 'name': item['name'], 'title': item['title']} for item in EXPLAINS],
    }
`,
	"configuratr_known.py": `
import subprocess

def lists(profile, harnesses):
    if subprocess.run(['pi', '--list-models'], stdout=subprocess.DEVNULL).returncode != 0:
        return []
    return [{'harness': 'pi', 'short': [], 'herdr': [], 'groups': [{'provider': 'openai', 'models': ['luna']}]}]
`,
	"configuratr_skills.py":
		"def annotate(data, config):\n    return data\n\ndef off_put(state, old, new):\n    raise NotImplementedError\n",
	"configuratr_write.py": `
import contextlib, hashlib, hmac, json, os, threading, time
import configuratr_page as page

VERSION_KEY = b''
WRITE_LOCK = threading.Lock()
pi_lock = contextlib.nullcontext

class Refusal(Exception):
    def __init__(self, status, message):
        self.status, self.message = status, message

def bad(message):
    return Refusal(400, message)

def conflict(message):
    return Refusal(409, message)

def paths(config, xdg=None):
    where = page.places(config)
    return page.settings_files(where), where['home']

def serialize(data, file):
    return json.dumps(data, indent=2)

def load(path, file):
    raw = path.read_bytes()
    try:
        return raw, json.loads(raw), '\\n', 0o600
    except ValueError:
        raise conflict('The file is not valid JSON.') from None

def version(path, raw):
    mac = hmac.new(VERSION_KEY, digestmod=hashlib.sha256)
    for part in (os.fsencode(os.path.realpath(path)), raw):
        mac.update(len(part).to_bytes(8, 'big'))
        mac.update(part)
    return mac.hexdigest()

def shown(value):
    return json.dumps(value)

def diff(label, old, new):
    return [[sign, f'{label}: {shown(value)}'] for sign, value in (('-', old), ('+', new)) if value is not None]

def write_backup(path, raw):
    if path.with_name('${NO_COPY}').exists():
        raise OSError(28, 'No space left on device')
    name = path.name + time.strftime('.bak-%Y%m%dT%H%M%SZ', time.gmtime())
    number = sum(entry.startswith(name) for entry in os.listdir(path.parent))
    copy = path.with_name(name + (f'-{number}' if number else ''))
    copy.write_bytes(raw)
    return copy

def replace(path, raw, text, mode):
    path.write_bytes(text)

def preview(files, home, body):
    raw, data, *_ = load(files[body['file']], body['file'])
    old = data.get(body['key'])
    return {'path': 'settings.json', 'changed': old != body['value'],
            'diff': diff(body['key'], old, body['value']), 'version': version(files[body['file']], raw)}

def save(files, home, body):
    now = preview(files, home, body)
    if now['version'] != body['version']:
        raise conflict('The file changed after the preview.')
    path = files[body['file']]
    raw, data, newline, mode = load(path, body['file'])
    copy = write_backup(path, raw)
    replace(path, raw, (serialize({**data, body['key']: body['value']}, body['file']) + newline).encode(), mode)
    return {**now, 'backup': page.shown_path(copy, home)}
`,
};
