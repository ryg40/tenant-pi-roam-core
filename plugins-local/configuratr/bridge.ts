// The program that asks servr's own modules, sent to `python3` on its command line. The question comes on its standard
// input, the answer is one JSON object. It holds no rule of its own on what may change and how a file is written: these
// are `configuratr_write.py` and `configuratr_skills.py` of servr. Taking a copy back is no function of servr:
// `saves-bridge.ts` does it with the parts of `configuratr_write.py`.
//
// servr's address for the same changes (`POST /api/configuratr/...`) takes only a browser that signed in to servr, not
// its command line token, so a server beside it can't use it.

import { HOOKS } from "./harnesses.ts";
import { SAVES } from "./saves-bridge.ts";

/** The program. `ask`: `server` (servr's folder with the modules), `key` (hex), `op`, and `body` for a change. */
export const BRIDGE = `
import json, signal, sys

def stop(*_):
    raise SystemExit(3)

# A save that is told to end leaves through servr's own "finally": no lock and no temporary file stays.
signal.signal(signal.SIGTERM, stop)
sys.dont_write_bytecode = True
ask = json.load(sys.stdin)
sys.path.insert(0, ask['server'])
import configuratr_page as page
import configuratr_skills as skills
import configuratr_write as write
import os
import servr_server

# servr makes this key anew for each run of its server. Here a review and its save are two runs of this program.
write.VERSION_KEY = bytes.fromhex(ask['key'])

class Reading:
    """What page.gather asks its inventory: a run that is already there, or none."""
    def __init__(self, result):
        self.result = result
    def read(self, kit, profile):
        return {'items': self.result['items'], 'time': '', 'error': self.result['error'], 'age': 0}

${HOOKS}
${SAVES}
def answer(op, body):
    config = servr_server.read_config_object()
    if op == 'read':
        data = skills.annotate(page.gather(config, Reading({'items': {}, 'error': None})), config)
        return {**page.inventory(data, True), 'hooks': hooks(page.places(config))}
    if op == 'modules':
        where = page.places(config)
        data = page.gather(config, Reading(page.run_inventory(where['kit'], where['profile'])))
        return {'groups': data['groups'], 'error': data['inventoryError'], 'catalog': data['catalog']}
    files, home = write.paths(config, xdg=os.environ.get('XDG_CONFIG_HOME'))
    if op == 'preview':
        return write.preview(files, home, body)
    if op == 'save':
        return write.save(files, home, body)
    if op == 'saves':
        return saves(files, body)
    if op == 'back-preview':
        return back_preview(files, home, body)
    if op == 'back-save':
        return back_save(files, home, body)
    if op == 'skills-preview':
        version = skills.read(config)['version']
        return {**skills.preview(config, {**body, 'version': version}), 'version': version}
    if op == 'skills-save':
        return skills.save(config, body)
    raise ValueError(op)

try:
    said = answer(ask['op'], ask.get('body'))
    # The version token of a review is for the save alone: it stays on the server.
    out = {'kind': 'answer', 'version': said.pop('version', None), 'answer': said}
except write.Refusal as refused:
    out = {'kind': 'refused', 'status': refused.status, 'message': refused.message}
json.dump(out, sys.stdout)
`;
