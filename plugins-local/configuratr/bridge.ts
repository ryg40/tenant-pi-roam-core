// The program that asks servr's own modules, sent to `python3` on its command line. Line 1 initializes the servr path
// and version key once; each subsequent line is one JSON `{op, body}` question and prints one JSON line answer until
// stdin closes. It works both as a warm worker (interactive reads, previews, explanations, saves) and one-shot (`modules`, `known`).
// It holds no rule of its own on what may change and how a file is written: these are `configuratr_write.py` and
// `configuratr_skills.py` of servr. Taking a copy back is no function of servr: `saves-bridge.ts` does it with the parts
// of `configuratr_write.py`.
//
// servr's address for the same changes (`POST /api/configuratr/...`) takes only a browser that signed in to servr, not
// its command line token, so a server beside it can't use it.

import { HOOKS } from "./harnesses.ts";
import { SAVES } from "./saves-bridge.ts";

/** Line-framed bridge: line 1 is `{"server": ..., "key": ...}`, then one `{"op": ..., "body": ...}` per line. */
export const BRIDGE = `
import json, os, signal, sys

def stop(*_):
    raise SystemExit(3)

# A save that is told to end leaves through servr's own "finally": no lock and no temporary file stays.
signal.signal(signal.SIGTERM, stop)
sys.dont_write_bytecode = True

first = sys.stdin.readline()
if not first:
    raise SystemExit(0)
init = json.loads(first)
sys.path.insert(0, init['server'])
import configuratr_page as page
import configuratr_skills as skills
import configuratr_write as write
import servr_server

# servr makes this key anew for each run of its server. Here a review and its save share this key.
write.VERSION_KEY = bytes.fromhex(init['key'])

class Reading:
    """What page.gather asks its inventory: a run that is already there, or none."""
    def __init__(self, result):
        self.result = result
    def read(self, kit, profile):
        return {'items': self.result['items'], 'time': '', 'error': self.result['error'], 'age': 0}

${HOOKS}
${SAVES}

def stat_of(path):
    try:
        info = os.stat(path)
        return (info.st_mtime_ns, info.st_size)
    except OSError:
        return None

def explain_key(kit):
    return (str(kit), stat_of(kit / 'config' / 'catalog.json'), stat_of(kit / 'docs' / 'guides' / 'modules.md'))

# One parsed explanation map for the active kit, invalidated whenever catalog.json or modules.md changes.
EXPLAIN_CACHE = None

def skill_bind(kit, body):
    changes = body.get('changes') if isinstance(body, dict) else None
    if not isinstance(changes, list):
        return None
    folders = {}
    for item in changes:
        if not isinstance(item, dict) or not isinstance(item.get('skill'), str):
            return None
        folders[item['skill']] = os.path.realpath(os.path.join(kit, item['skill']))
    return json.dumps([os.path.realpath(kit), folders], sort_keys=True)

def answer(op, body):
    global EXPLAIN_CACHE
    config = servr_server.read_config_object()
    if op == 'read':
        where = page.places(config)
        key = explain_key(where['kit'])
        raw_data = page.gather(config, Reading({'items': {}, 'error': None}))
        if (key[1] is not None and isinstance(raw_data, dict) and isinstance(raw_data.get('explanations'), list)
                and explain_key(where['kit']) == key):
            EXPLAIN_CACHE = (key, {item['id']: page.explanation(item) for item in raw_data['explanations']})
        data = skills.annotate(raw_data, config)
        inv = page.inventory(data, True)
        # No external host links and no snapshot upload here; the HMAC stays inside Python until skills-preview.
        inv['hosts'] = []
        inv.pop('snapshotButton', None)
        inv['skillsEditable'] = bool(inv.pop('skillsVersion', None))
        return {**inv, 'hooks': hooks(where)}
    if op == 'modules':
        where = page.places(config)
        data = page.gather(config, Reading(page.run_inventory(where['kit'], where['profile'])))
        return {'groups': data['groups'], 'error': data['inventoryError'], 'catalog': data['catalog']}
    if op == 'known':
        # A servr from before this module gives no list: each model field of the page is then a text field.
        try:
            import configuratr_known
        except ImportError:
            return {'lists': []}
        return {'lists': configuratr_known.lists(page.places(config)['profile'], body['harnesses'])}
    if op == 'explanation':
        kit = page.places(config)['kit']
        key = explain_key(kit)
        if key[1] is not None:
            if EXPLAIN_CACHE is None or EXPLAIN_CACHE[0] != key:
                items = page.explanation_list(config)
                by_id = {item['id']: page.explanation(item) for item in items}
                if explain_key(kit) == key:
                    EXPLAIN_CACHE = (key, by_id)
                return by_id.get(body['id'])
            return EXPLAIN_CACHE[1].get(body['id'])
        found = next((item for item in page.explanation_list(config) if item['id'] == body['id']), None)
        return None if found is None else page.explanation(found)
    files, home = write.paths(config, xdg=os.environ.get('XDG_CONFIG_HOME'))
    if op == 'preview':
        ans = write.preview(files, home, body)
        file_name, key = body.get('file'), body.get('key')
        edit = page.EDIT.get(file_name) if isinstance(page.EDIT, dict) else None
        spec = edit.get(key) if isinstance(edit, dict) else None
        if spec is not None:
            current = write.load(files[file_name], file_name)[1].get(key)
            if spec[0] == 'list' and current is not None and (not isinstance(current, list) or any(type(x) is not str for x in current)):
                raise write.conflict('This list holds items that are not plain text, so it cannot change here. Edit the file by hand.')
            target = current.get(body.get('entry')) if spec[0] == 'levels' and isinstance(current, dict) else current
            if target is not None and page.scrub(target) != target:
                ans['scrubbed'] = True
        elif file_name == 'herdr' and key == 'roles':
            roles = write.load(files['herdr'], 'herdr')[1].get('roles')
            entry = body.get('entry')
            if isinstance(roles, dict) and isinstance(entry, str) and '.' in entry:
                first, second = entry.split('.', 1)
                if first == 'slot':
                    reviewer = roles.get('reviewer')
                    slots = reviewer.get('slots') if isinstance(reviewer, dict) else None
                    current = slots.get(second) if isinstance(slots, dict) else None
                else:
                    role_map = roles.get(first)
                    current = role_map.get(second) if isinstance(role_map, dict) else None
                if current is not None and page.scrub(current) != current:
                    ans['scrubbed'] = True
        return ans
    if op == 'save':
        return write.save(files, home, body)
    if op == 'saves':
        return saves(files, body)
    if op == 'back-preview':
        return back_preview(files, home, body)
    if op == 'back-save':
        return back_save(files, home, body)
    if op == 'skills-preview':
        kit_path = page.places(config)['kit']
        version = skills.read(config)['version']
        ans = skills.preview(config, {**body, 'version': version})
        return {**ans, 'version': version, 'kit': skill_bind(kit_path, body)}
    if op == 'skills-save':
        reviewed = body.pop('kit', None) if isinstance(body, dict) else None
        current = skill_bind(page.places(config)['kit'], body)
        if not isinstance(reviewed, str) or current is None or reviewed != current:
            raise write.conflict('The kit or skill folder changed after the preview. Nothing changed; review it again.')
        return skills.save(config, body)
    raise ValueError(op)

while True:
    line = sys.stdin.readline()
    if not line:
        break
    line = line.strip()
    if not line:
        continue
    ask = json.loads(line)
    try:
        said = answer(ask['op'], ask.get('body'))
        # The version token and kit path of a review are for the save alone: they stay on the server.
        version = said.pop('version', None) if isinstance(said, dict) else None
        kit = said.pop('kit', None) if isinstance(said, dict) else None
        out = {'kind': 'answer', 'version': version, 'kit': kit, 'answer': said}
    except write.Refusal as refused:
        out = {'kind': 'refused', 'status': refused.status, 'message': refused.message}
    sys.stdout.write(json.dumps(out) + '\\n')
    sys.stdout.flush()
`;
