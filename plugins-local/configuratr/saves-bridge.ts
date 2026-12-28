// The part of `bridge.ts` that keeps servr's copies: no save without one, the last ones of a file, and taking one back.

/** The Python functions `saves`, `back_preview` and `back_save`. `page`, `skills` and `write` are servr's modules. */
export const SAVES = `
import contextlib, hashlib, hmac, re

SHOWN = 10
servr_copy, servr_off = write.write_backup, skills.off_put

def copied(path, raw):
    """servr's copy, read again. Without it the save ends here, as a refusal with its reason: nothing is written yet."""
    try:
        copy = servr_copy(path, raw)
        same = copy.read_bytes() == raw
    except OSError as error:
        raise write.conflict(f'No copy of {path.name} could be made ({error.strerror or type(error).__name__}), so '
                             'nothing was saved.') from None
    if not same:
        raise write.conflict(f'The copy of {path.name} is not like the file, so nothing was saved.')
    return copy

def off_put(state, old, new):
    # servr makes no copy of its record of skills that are off. The put that undoes a failed step needs none.
    if old is not None and old is state['off']['raw']:
        write.write_backup(state['off']['path'], old)
    return servr_off(state, old, new)

write.write_backup, skills.off_put = copied, off_put

def copies(path):
    """The copies of the file at path, the last one first. A link is none."""
    form = re.compile(re.escape(path.name) + r'\\.bak-(\\d{8}T\\d{6}Z)(?:-(\\d{1,2}))?')
    found = []
    for entry in os.scandir(path.parent):
        name = form.fullmatch(entry.name)
        if name and entry.is_file(follow_symlinks=False):
            found.append((name[1], int(name[2] or 0), entry.name))
    return [(when, name) for when, _, name in sorted(found, reverse=True)]

def spots(file, harnesses):
    """Where a save can change the file: servr's own list of keys, and the list that turns a skill of Pi over."""
    if file == 'herdr':
        return ([('roles', role, harness) for role in page.HERDR_ROLES for harness in harnesses]
                + [('roles', 'reviewer', 'slots', slot) for slot in page.HERDR_SLOTS])
    return [(key,) for key in (*page.EDIT[file], *(('skills',) if file == 'pi' else ()))]

def value_at(data, spot):
    for name in spot:
        data = data.get(name) if isinstance(data, dict) else None
    return data

def left_out_slot(harnesses, value):
    return isinstance(value, dict) and isinstance(value.get('harness'), str) and value['harness'] not in harnesses

def changed_spots(file, harnesses, now, then):
    out = []
    for spot in spots(file, harnesses):
        cur, old = value_at(now, spot), value_at(then, spot)
        if cur == old:
            continue
        if file == 'herdr' and len(spot) == 4 and (left_out_slot(harnesses, cur) or left_out_slot(harnesses, old)):
            continue
        out.append(spot)
    return out

def put(data, spot, value):
    *parents, last = spot
    for name in parents:
        if value is None and name not in data:
            return
        data = data.setdefault(name, {})
        if not isinstance(data, dict):
            raise write.conflict(f'The parent of {".".join(spot)} is not an object.')
    if value is None:
        data.pop(last, None)
    else:
        data[last] = value

def without_empty(data):
    """data without its empty objects: servr leaves one where it takes the last entry out."""
    if not isinstance(data, dict):
        return data
    kept = {name: without_empty(value) for name, value in data.items()}
    return {name: value for name, value in kept.items() if value != {}}

def ordered_list(items):
    """True when an item starts with +, - or ! so list order changes what is active."""
    return any(isinstance(item, str) and item[:1] in '+-!' for item in items)

def lines(label, now, then):
    """The review of one value: of a list or an object only what differs in it. What servr hides shows as hidden."""
    if page.scrub(now) != now or page.scrub(then) != then:
        return [['-', f'{label}: [hidden]']]
    if isinstance(now, dict) and isinstance(then, dict):
        return [line for name in dict.fromkeys((*now, *then)) if now.get(name) != then.get(name)
                for line in lines(f'{label}.{name}', now.get(name), then.get(name))]
    # Only the items that differ, when the others stay as they are and order does not carry +/-/! modifiers.
    if (isinstance(now, list) and isinstance(then, list)
            and not ordered_list(now) and not ordered_list(then)
            and [item for item in now if item in then] == [item for item in then if item in now]):
        return ([['-', f'{label}, item: {write.shown(item)}'] for item in now if item not in then]
                + [['+', f'{label}, item: {write.shown(item)}'] for item in then if item not in now])
    return write.diff(label, now, then)

def file_of(files, body):
    if body['file'] not in files:
        raise write.bad('This file has no copies here.')
    return body['file'], files[body['file']]

def saves(files, body):
    """The last copies, each with the names of what changed until the next one: null when it can't be read.

    Only copies that can be read count for SHOWN: each save on a full disk leaves a broken one, which must not push the
    good ones out."""
    file, path = file_of(files, body)
    out, newer, readable = [], write.load(path, file)[1], 0
    for when, name in copies(path):
        if readable == SHOWN:
            break
        try:
            data = write.load(path.with_name(name), file)[1]
        except write.Refusal:
            data = None
        known = data is not None and newer is not None
        out.append({'copy': name, 'readable': data is not None,
                    'time': f'{when[:4]}-{when[4:6]}-{when[6:11]}:{when[11:13]}:{when[13:]}',
                    'changed': ['.'.join(spot) for spot in changed_spots(file, body['harnesses'], newer, data)]
                               if known else None})
        newer = data
        readable += data is not None
    return {'saves': out}

def back_plan(files, home, body):
    """The file with the values of the copy, only where a save can change it. All the rest stays as it is now."""
    file, path = file_of(files, body)
    if body['copy'] not in [name for _, name in copies(path)]:
        raise write.conflict('This copy is not there now.')
    raw, now, newline, mode = write.load(path, file)
    old, then = write.load(path.with_name(body['copy']), file)[:2]
    new, diff = json.loads(raw), []
    for spot in changed_spots(file, body['harnesses'], now, then):
        put(new, spot, value_at(then, spot))
        diff += lines('.'.join(spot), value_at(now, spot), value_at(then, spot))
    answer = {'path': page.shown_path(path, home), 'changed': new != now, 'diff': diff, 'rest': without_empty(new) != without_empty(then),
              'version': write.version(path, hashlib.sha256(raw).digest() + hashlib.sha256(old).digest())}
    return answer, path, raw, (write.serialize(new, file) + newline).encode('utf-8'), mode

def back_preview(files, home, body):
    return back_plan(files, home, body)[0]

def back_save(files, home, body):
    """As write.save of servr: its lock, the same bytes as in the review, its copy of the file now, its replace."""
    file, path = file_of(files, body)
    with write.WRITE_LOCK, (write.pi_lock(path) if file == 'pi' else contextlib.nullcontext()):
        answer, path, raw, text, mode = back_plan(files, home, body)
        if not hmac.compare_digest(answer['version'], body['version']):
            raise write.conflict('The file or its copy changed after the preview. Nothing changed; review it again.')
        if not answer['changed']:
            return {**answer, 'backup': None}
        backup = write.write_backup(path, raw)
        write.replace(path, raw, text, mode)
        return {**answer, 'backup': page.shown_path(backup, home)}
`;
