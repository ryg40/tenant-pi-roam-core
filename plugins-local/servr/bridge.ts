// The program that this plugin runs with `python3` on the computer that holds servr's data. It asks servr's own modules
// and Walkr's own live server, and holds no rule of theirs: `travelr_page.py` derives every number, tree and card, and
// `walkr_front.py` finds the live server and sends to it only what is on its list. Its answer names each field that this
// plugin reads, so a new field of servr or Walkr changes nothing here.
//
// What it prints is one JSON object, compressed: a model of Travelr is half a megabyte.
//
// The page token of Walkr comes in the ask and goes back in the answer, never in an argument that a list of processes
// shows. The secret address of Walkr's page stays in here.

/** The program without its last line, which calls `main` with the ask. */
export const BRIDGE = String.raw`
import base64, functools, hashlib, inspect, json, os, re, signal, sys, zlib

class Failed(BaseException):
    """Why there is no answer. No Exception: a guard in servr's own code must not take the alarm for a bad value."""
    def __init__(self, why, detail=''):
        super().__init__(why)
        self.why, self.detail = why, detail

# ---- Where servr is

def has_modules(folder):
    return os.path.isfile(os.path.join(folder, 'server', 'walkr_front.py'))

def above(path):
    """The folder of servr that path lies in, or None."""
    for _ in range(6):
        path = os.path.dirname(path)
        if has_modules(path):
            return path
    return None

def servr_folder(configured):
    if configured:
        if has_modules(configured):
            return configured
        raise Failed('no-servr')
    for place in os.environ['PATH'].split(os.pathsep):
        program = os.path.join(place, 'servr')
        if not place or not os.path.isfile(program):
            continue
        found = above(os.path.realpath(program))
        if found:
            return found
        # A small text that starts the real program names it.
        if os.path.getsize(program) < 8192:
            with open(program, encoding='utf-8', errors='replace') as file:
                for named in re.findall(r'/[^\s"\'$]*/servr(?=["\'\s]|$)', file.read()):
                    found = above(os.path.realpath(named))
                    if found:
                        return found
    raise Failed('no-servr')

# ---- Travelr

@functools.cache
def takes(function, count):
    try:
        inspect.signature(function).bind(*[None] * count)
        return True
    except TypeError:
        return False

def told_by(function, *args):
    """What a function of servr answers. One that takes other arguments is of another servr; one that fails met a value
    in the data that it can't draw. A function or a key that isn't there fails outside of here: main says old-servr."""
    if not takes(function, len(args)):
        raise Failed('old-servr')
    try:
        return function(*args)
    except Exception:
        raise Failed('bad-data', 'It holds a value that servr can not draw.') from None

def when_new(ask, read):
    """read with its revision, or nothing when it is the one that the Pi has."""
    revision = hashlib.sha256(json.dumps(read).encode()).hexdigest()
    return {'kind': 'same'} if revision == ask['revision'] else {'kind': 'read', 'revision': revision, 'read': read}

SOURCE_KEYS = ('kind', 'label')
STALE_KEYS = ('kind', 'reason', 'days', 'detail')
ISSUE_KEYS = ('number', 'title', 'state', 'labels', 'updatedAt', 'comments', 'repo', 'proposedLink')
SESSION_KEYS = ('sessionKey', 'endedAt', 'repo', 'host', 'outcome', 'state')
STAGE_COUNT_KEYS = ('stage', 'count')
LATEST_KEYS = ('title', 'milestone', 'milestoneDate', 'updatedAt')
INITIATIVE_KEYS = (
    'id', 'name', 'goal', 'color', 'isUnsorted', 'stateWord', 'total', 'activeTotal',
    'landed', 'issueTotal', 'staleTotal', 'dimTotal', 'repos',
)
COUNTS_KEYS = ('sessions', 'failedSessions', 'initiatives', 'repos', 'workstreams', 'issues', 'staleIssues', 'proposals')
REPO_HEAD_KEYS = (
    'name', 'hosts', 'lastSessionAt', 'isFailed', 'isQuiet', 'workstreamCount',
    'issueCount', 'staleCount', 'unsortedIssueCount', 'nextStep',
)
SUMMARY_KEYS = ('generatedAt', 'pageStale', 'staleIssueDays', 'sessionsNext')
WORKSTREAM_KEYS = (
    'id', 'title', 'purpose', 'stage', 'stageNote', 'initiative', 'initiativeName',
    'initiativeColor', 'repos', 'primaryRepo', 'milestone', 'milestoneDate', 'nextStep', 'updatedAt',
)
ISSUES_READ_KEYS = ('state', 'readAt')
STALE_COUNTS_KEYS = ('merged', 'inactive', 'drift')
PROPOSAL_KEYS = ('id', 'kind', 'repo', 'issueNumber', 'issueTitle', 'staleReason', 'draftLines')

def pick(row, keys, **extra):
    out = {key: row[key] for key in keys}
    if extra:
        out.update(extra)
    return out

def travelr():
    import artifactr_store as store
    import travelr_page as page

    path = page.page_path()
    status, data = told_by(page.load_page_data, path)
    if status == 'missing':
        raise Failed('no-data')
    if status == 'error':
        # servr's words, without the path of the file on that computer.
        raise Failed('bad-data', data.replace(str(path), 'page.json'))

    def link(value):
        # A path is one of servr's own server, which this Pi can't open.
        href = told_by(page.safe_href, value)
        return href if href and href.startswith('http') else ''

    def source(value):
        return None if value is None else pick(value, SOURCE_KEYS, href=link(value['href']))

    def session(row):
        return None if row is None else pick(row, SESSION_KEYS, source=source(row['source']))

    def issue(row):
        stale = row['stale']
        return pick(
            row, ISSUE_KEYS, href=link(row['href']),
            stale=None if stale is None else pick(stale, STALE_KEYS, evidence=source(stale['evidence'])))

    def workstream(row):
        return pick(
            row, WORKSTREAM_KEYS, milestoneSource=source(row['milestoneSource']),
            issues=[issue(each) for each in row['issues']])

    def initiative(row):
        latest = row['latest']
        return pick(
            row, INITIATIVE_KEYS,
            stages=[pick(each, STAGE_COUNT_KEYS) for each in row['stages']],
            latest=None if latest is None else pick(latest, LATEST_KEYS, milestoneSource=source(latest['milestoneSource'])))

    now = store.now_utc()
    model = told_by(page._prepare_model, data, now)
    head = told_by(page.summary, model, now)
    stale = told_by(page.stale_issues, model, now)
    props = told_by(page.proposals, model, now)
    trees = [told_by(page.initiative_tree, model, now, row['id']) for row in head['initiatives']]
    cards = [told_by(page.repo_card, model, now, row['name']) for row in head['repos']]
    return {
        'summary': pick(
            head, SUMMARY_KEYS,
            counts=pick(head['counts'], COUNTS_KEYS),
            initiatives=[initiative(row) for row in head['initiatives']],
            repos=[pick(row, REPO_HEAD_KEYS) for row in head['repos']],
            sessions=[session(row) for row in head['sessions']],
        ),
        'sessions': [session(row) for row in model['sessions']],
        'initiatives': [{
            'initiative': initiative(tree['initiative']),
            'workstreams': [workstream(row) for row in tree['workstreams']],
        } for tree in trees],
        'repos': [{
            'repo': pick(card['repo'], REPO_HEAD_KEYS),
            'latestSession': session(card['latestSession']),
            'workstreams': [workstream(row) for row in card['workstreams']],
            'unsortedIssues': [issue(row) for row in card['unsortedIssues']],
            'issuesRead': pick(card['issuesRead'], ISSUES_READ_KEYS),
        } for card in cards],
        'stale': {
            'staleIssueDays': stale['staleIssueDays'],
            'counts': pick(stale['counts'], STALE_COUNTS_KEYS),
            'items': [issue(row) for row in stale['items']],
        },
        'proposals': {
            'items': [pick(row, PROPOSAL_KEYS, issueHref=link(row['issueHref']), evidence=source(row['evidence']))
                      for row in props['items']],
        },
    }

# ---- Walkr

class Walkr:
    """Walkr's live server through servr's pass, with the page token of ask, renewed when the server doesn't know it."""

    def __init__(self, token):
        import artifactr_store, walkr_front
        self.front, self.token, self.folder = walkr_front, token, artifactr_store.state_dir()

    def send(self, method, path, body=b''):
        if not self.front.listed(method, path):
            raise Failed('refused', 'servr does not pass this request to Walkr.')
        record = self.front.read_record()
        if record is None:
            raise self.front.Closed()
        headers = {'Host': f'127.0.0.1:{record[0]}', 'Content-Type': 'application/json'}
        if self.token:
            headers['X-Human-Review-Token'] = self.token
        status, _, answer = self.front.forward(method, path, headers, body)
        return status, answer

    def grant(self):
        # As servr's own server: it starts the live server when none runs, in the state folder of servr if there is one.
        self.token = None
        try:
            page = self.front.open_page(cwd=str(self.folder) if self.folder.is_dir() else None)
            status, html = self.send('GET', page)
        except self.front.OpenFailed as error:
            raise Failed('no-walkr' if error.code == 4 else 'walkr-closed') from None
        except (self.front.Closed, OSError, ValueError):
            raise Failed('walkr-closed') from None
        token = re.search(rb'data-token="([A-Za-z0-9_-]{16,256})"', html)
        if status != 200 or token is None:
            raise Failed('old-servr')
        self.token = token[1].decode()

    def prove_token(self):
        """Proves the page token with a read first, renewing if missing or refused (401/Closed). Goes on otherwise so
        an unreadable session record can still be archived or deleted."""
        if not self.token:
            self.grant()
            return
        try:
            status, _ = self.send('GET', '/_walkr/compare/api/history')
            if status == 401:
                self.grant()
        except self.front.Closed:
            self.grant()
        except (OSError, ValueError):
            raise Failed('walkr-closed') from None

def decoded(answer):
    try:
        said = json.loads(answer)
    except (ValueError, RecursionError):
        return None
    return said if isinstance(said, dict) else None

PASS_PATH = re.compile(r'/_walkr/(?:compare|feedback)/api/[A-Za-z0-9/_-]+')
PASS_BODY_MAX = 512 * 1024
PASS_GET_MAX = 12 * 1024 * 1024
PASS_POST_MAX = 13 * 1024 * 1024

def mask_error(walkr, said):
    error = said.get('error')
    if isinstance(error, dict) and isinstance(error.get('message'), str):
        text = walkr.front.mask(error['message'])
        if walkr.token:
            text = text.replace(walkr.token, '<secret>')
        error['message'] = text

def compact_utf8(value):
    # Lone UTF-16 surrogates (e.g. a Pickr excerpt sliced mid-emoji) escape as \uXXXX, matching JS JSON.stringify.
    return json.dumps(value, ensure_ascii=False, separators=(',', ':')).encode('utf-8', 'backslashreplace')

def walkr_pass(walkr, ask):
    """Passes one GET or POST on Walkr's API through servr's own allow list. Checks protocol first; sends POST once."""
    actual = getattr(walkr.front, 'PROTOCOL', None)
    if type(actual) is not int or actual != ask['protocol']:
        return {'kind': 'protocol', 'expected': ask['protocol'], 'actual': actual if type(actual) is int else -1}
    method, path = ask['method'], ask['path']
    if method not in ('GET', 'POST') or not PASS_PATH.fullmatch(path) or '..' in path:
        raise Failed('refused', 'This path is outside Walkr API.')
    if not walkr.front.listed(method, path):
        raise Failed('refused', 'servr does not pass this request to Walkr.')
    if method == 'GET':
        fresh = not walkr.token
        if fresh:
            walkr.grant()
        try:
            status, answer = walkr.send('GET', path)
            if status == 401 and not fresh:
                walkr.grant()
                status, answer = walkr.send('GET', path)
        except walkr.front.Closed:
            if fresh:
                raise Failed('walkr-closed') from None
            walkr.grant()
            try:
                status, answer = walkr.send('GET', path)
            except (walkr.front.Closed, OSError, ValueError):
                raise Failed('walkr-closed') from None
        except (OSError, ValueError):
            raise Failed('walkr-closed') from None
        limit = PASS_GET_MAX
    else:
        raw = compact_utf8(ask.get('body', {}))
        if len(raw) > PASS_BODY_MAX:
            return {'kind': 'body-too-large'}
        walkr.prove_token()
        try:
            status, answer = walkr.send('POST', path, raw)
        except walkr.front.Closed:
            raise Failed('walkr-closed') from None
        except (OSError, ValueError):
            raise Failed('connection') from None
        limit = PASS_POST_MAX
    said = decoded(answer)
    if said is None:
        raise Failed('unreadable')
    if status >= 400:
        mask_error(walkr, said)
    if len(answer) * 6 > limit and len(compact_utf8(said)) > limit:
        if (
            method == 'POST'
            and status == 200
            and isinstance(said.get('result'), dict)
            and isinstance(said.get('view'), dict)
            and isinstance(said['view'].get('sessionId'), str)
        ):
            short = {'viewTooLarge': True, 'sessionId': said['view']['sessionId'], 'result': said['result']}
            if len(compact_utf8(short)) <= limit:
                return {'kind': 'answer', 'status': status, 'body': short}
        raise Failed('too-large', f'The answer is over {limit // (1024 * 1024)} MiB.')
    return {'kind': 'answer', 'status': status, 'body': said}

def walkr_root_scan(root, check, events):
    sessions_dir = os.path.join(str(root), 'sessions')
    flags = os.O_RDONLY | getattr(os, 'O_DIRECTORY', 0) | getattr(os, 'O_NOFOLLOW', 0) | getattr(os, 'O_CLOEXEC', 0)
    try:
        fd = os.open(sessions_dir, flags)
    except FileNotFoundError:
        limited = False
    except OSError:
        return {}, [], True
    else:
        try:
            matched = [name for name in os.listdir(fd) if events.SESSION.fullmatch(name)]
            limited = len(matched) > events.SESSIONS
        except OSError:
            return {}, [], True
        finally:
            os.close(fd)

    def facts(name, doc):
        base = check(name, doc)
        if base is None:
            return None
        if not base.get('waiting'):
            return {'waiting': False}
        repo = doc.get('repo') if isinstance(doc.get('repo'), dict) else {}
        return {
            'waiting': True,
            'title': events.short(doc.get('title')),
            'repo': events.short(repo.get('name'), 100),
        }

    found = events.compare_sessions(root, {}, facts)
    archived = []
    archive_dir = os.path.join(str(root), 'archive')
    try:
        afd = os.open(archive_dir, flags)
    except FileNotFoundError:
        pass
    except OSError:
        return found, [], True
    else:
        try:
            archived = [name for name in os.listdir(afd) if events.SESSION.fullmatch(name)]
        except OSError:
            return found, [], True
        finally:
            os.close(afd)
    return found, archived, limited

def walkr_count(ask):
    import band_counts, events, walkr_front
    if not walkr_front.installed():
        return {'count': None, 'waiting': [], 'notWaiting': [], 'archived': [], 'limited': False}
    roots = band_counts.walkr_roots()
    checks = (band_counts.compare_waiting, band_counts.feedback_waiting)
    count = 0
    by_id = {}
    not_waiting = set()
    archived = set()
    limited = False
    for root, check in zip(roots, checks):
        found, root_archived, root_limited = walkr_root_scan(root, check, events)
        limited = limited or root_limited
        archived.update(root_archived)
        for name, (_, info) in found.items():
            if info.get('waiting'):
                count += 1
                if name not in by_id:
                    by_id[name] = {'id': name, 'title': info['title'], 'repo': info['repo']}
            else:
                not_waiting.add(name)
    not_waiting.difference_update(by_id)
    waiting = [by_id[name] for name in sorted(by_id, reverse=True)]
    return {
        'count': count,
        'waiting': waiting,
        'notWaiting': sorted(not_waiting),
        'archived': sorted(archived),
        'limited': limited,
    }

# ---- The answer

WALKR = {
    'walkr-pass': walkr_pass,
}

def answer(ask):
    # A command over ssh gets no path of a person's own programs.
    own = os.path.join(os.path.expanduser('~'), '.local', 'bin')
    if own not in os.environ.get('PATH', '').split(os.pathsep):
        os.environ['PATH'] = os.pathsep.join(filter(None, [os.environ.get('PATH', os.defpath), own]))
    server_dir = os.path.join(servr_folder(ask['servr']), 'server')
    if server_dir not in sys.path:
        sys.path.insert(0, server_dir)
    if ask['op'] == 'travelr':
        return {'answer': when_new(ask, travelr())}
    if ask['op'] == 'walkr-count':
        return {'answer': walkr_count(ask)}
    walkr = Walkr(ask['token'])
    try:
        return {'answer': WALKR[ask['op']](walkr, ask), 'token': walkr.token}
    except Failed as error:
        return {'failure': {'why': error.why, 'detail': error.detail}, 'token': walkr.token}

def late(*_):
    raise Failed('timeout')

def main(asked):
    # It ends by itself before the Pi stops waiting: nothing goes on that no one hears of.
    signal.signal(signal.SIGALRM, late)
    signal.alarm(50)
    try:
        said = answer(json.loads(base64.b64decode(asked)))
    except Failed as error:
        said = {'failure': {'why': error.why, 'detail': error.detail}}
    except (ImportError, AttributeError, KeyError, TypeError):
        said = {'failure': {'why': 'old-servr', 'detail': ''}}
    except Exception as error:
        # Its name alone: its words can hold an address or a path.
        said = {'failure': {'why': 'failed', 'detail': type(error).__name__}}
    signal.alarm(0)
    sys.stdout.buffer.write(zlib.compress(json.dumps(said).encode(), 1))

def serve():
    import importlib
    while True:
        line = sys.stdin.buffer.readline()
        if not line:
            break
        signal.signal(signal.SIGALRM, late)
        signal.alarm(50)
        try:
            if 'walkr_front' in sys.modules:
                importlib.reload(sys.modules['walkr_front'])
            said = answer(json.loads(base64.b64decode(line)))
        except Failed as error:
            said = {'failure': {'why': error.why, 'detail': error.detail}}
        except (ImportError, AttributeError, KeyError, TypeError):
            said = {'failure': {'why': 'old-servr', 'detail': ''}}
        except Exception as error:
            said = {'failure': {'why': 'failed', 'detail': type(error).__name__}}
        signal.alarm(0)
        out = zlib.compress(json.dumps(said).encode(), 1)
        sys.stdout.buffer.write(f'{len(out)}\n'.encode() + out)
        sys.stdout.buffer.flush()
`;
