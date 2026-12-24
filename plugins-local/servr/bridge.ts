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

def travelr():
    import artifactr_store as store
    import travelr_page as page

    def ms(value):
        moment = told_by(page.parse_moment, value)
        return None if moment is None else int(moment.timestamp() * 1000)

    def link(value):
        # A path is one of servr's own server, which this Pi can't open.
        href = told_by(page.safe_href, value)
        return href if href and href.startswith('http') else None

    def source(value):
        return None if value is None else {'label': value['label'], 'href': link(value['href'])}

    def session(row):
        return None if row is None else {
            'key': row['sessionKey'], 'ended': ms(row['endedAt']), 'repo': row['repo'], 'host': row['host'],
            'outcome': row['outcome'], 'failed': row['state'] == 'update failed', 'source': source(row['source'])}

    def issue(row):
        stale = row['stale']
        return {
            'number': row['number'], 'title': row['title'], 'open': row['state'] == 'open', 'labels': row['labels'],
            'updated': told_by(page.format_date_short, row['updatedAt']), 'comments': row['comments'],
            'href': link(row['href']), 'repo': row['repo'], 'proposed': row['proposedLink'],
            'stale': None if stale is None else {
                'kind': stale['kind'], 'days': stale['days'], 'detail': stale['detail'],
                'evidence': source(stale['evidence'])}}

    def workstream(row):
        return {
            'id': row['id'], 'title': row['title'], 'purpose': row['purpose'], 'stage': row['stage'],
            'note': row['stageNote'], 'initiative': row['initiative'], 'initiativeName': row['initiativeName'],
            'repos': row['repos'], 'milestone': row['milestone'],
            'milestoneDate': told_by(page.format_date_short, row['milestoneDate'] or row['updatedAt']),
            'milestoneSource': source(row['milestoneSource']), 'next': known(row['nextStep']),
            'issues': [issue(each) for each in row['issues']]}

    def known(step):
        return None if step == 'unknown' else step

    def initiative(row):
        latest = row['latest']
        return {
            'id': row['id'], 'name': row['name'], 'goal': row['goal'], 'unsorted': row['isUnsorted'],
            'state': row['stateWord'], 'stages': row['stages'], 'total': row['total'], 'active': row['activeTotal'],
            'landed': row['landed'], 'issues': row['issueTotal'], 'stale': row['staleTotal'], 'repos': row['repos'],
            'latest': None if latest is None else {
                'title': latest['title'], 'milestone': latest['milestone'],
                'date': told_by(page.format_date_short, latest['milestoneDate'] or latest['updatedAt'])}}

    def repo(row):
        return {
            'name': row['name'], 'hosts': row['hosts'], 'lastSession': ms(row['lastSessionAt']),
            'failed': row['isFailed'], 'quiet': row['isQuiet'], 'workstreams': row['workstreamCount'],
            'issues': row['issueCount'], 'stale': row['staleCount'], 'unsortedIssues': row['unsortedIssueCount'],
            'next': known(row['nextStep'])}

    path = page.page_path()
    status, data = told_by(page.load_page_data, path)
    if status == 'missing':
        raise Failed('no-data')
    if status == 'error':
        # servr's words, without the path of the file on that computer.
        raise Failed('bad-data', data.replace(str(path), 'page.json'))
    now = store.now_utc()
    model = told_by(page._prepare_model, data, now)
    head = told_by(page.summary, model, now)
    stale = told_by(page.stale_issues, model, now)
    trees = [told_by(page.initiative_tree, model, now, row['id']) for row in head['initiatives']]
    cards = [told_by(page.repo_card, model, now, row['name']) for row in head['repos']]
    proposals = told_by(page.proposals, model, now)['items']
    return {
        'generated': ms(head['generatedAt']), 'staleHours': page.PAGE_STALE_HOURS,
        'staleDays': head['staleIssueDays'], 'counts': {
            'sessions': head['counts']['sessions'], 'failedSessions': head['counts']['failedSessions'],
            'workstreams': head['counts']['workstreams'], 'issues': head['counts']['issues'],
            'proposals': head['counts']['proposals'], 'stale': head['counts']['staleIssues'],
            'staleMerged': stale['counts']['merged'], 'staleQuiet': stale['counts']['inactive'],
            'staleDrift': stale['counts']['drift']},
        'recent': len(head['sessions']),
        'sessions': [session(row) for row in model['sessions']],
        'initiatives': [{'head': initiative(tree['initiative']),
                         'workstreams': [workstream(row) for row in tree['workstreams']]} for tree in trees],
        'repos': [{'head': repo(card['repo']), 'latest': session(card['latestSession']),
                   'workstreams': [workstream(row) for row in card['workstreams']],
                   'unsortedIssues': [issue(row) for row in card['unsortedIssues']],
                   'read': {'state': card['issuesRead']['state'], 'at': ms(card['issuesRead']['readAt']),
                            'error': card['issuesRead']['error'], 'errorAt': ms(card['issuesRead']['errorAt'])}}
                  for card in cards],
        'stale': [issue(row) for row in stale['items']],
        'proposals': [{'id': row['id'], 'kind': row['kind'], 'repo': row['repo'], 'number': row['issueNumber'],
                       'href': link(row['issueHref']), 'title': row['issueTitle'], 'reason': row['staleReason'],
                       'evidence': source(row['evidence']), 'draft': row['draftLines']}
                      for row in proposals]}

# ---- Walkr

SESSION = re.compile(r'[0-9]{8}T[0-9]{6}Z-[a-f0-9]{12}')
MODES = ('compare', 'feedback')
TEXT_MAX = 200000

def moment(value):
    import travelr_page
    at = travelr_page.parse_moment(value)
    return None if at is None else int(at.timestamp() * 1000)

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

    def read(self, path):
        """The JSON of a GET, or None for a session that isn't there. A GET may go twice."""
        fresh = not self.token
        if fresh:
            self.grant()
        try:
            status, answer = self.send('GET', path)
            if status == 401 and not fresh:
                self.grant()
                status, answer = self.send('GET', path)
        except self.front.Closed:
            if fresh:
                raise Failed('walkr-closed') from None
            self.grant()
            return self.read_once(path)
        except (OSError, ValueError):
            raise Failed('walkr-closed') from None
        return self.parsed(status, answer)

    def read_once(self, path):
        try:
            return self.parsed(*self.send('GET', path))
        except (self.front.Closed, OSError, ValueError):
            raise Failed('walkr-closed') from None

    def parsed(self, status, answer):
        if status == 404:
            return None
        said = decoded(answer)
        if status != 200 or said is None:
            raise Failed('refused', self.words(said))
        return said

    def words(self, said):
        error = said.get('error') if isinstance(said, dict) else None
        message = error.get('message') if isinstance(error, dict) else None
        return self.front.mask(message)[:300] if isinstance(message, str) else ''

def decoded(answer):
    try:
        said = json.loads(answer)
    except (ValueError, RecursionError):
        return None
    return said if isinstance(said, dict) else None

def session_path(mode, session, action=''):
    if mode not in MODES or not SESSION.fullmatch(session):
        raise Failed('gone')
    return f'/_walkr/{mode}/api/sessions/{session}' + (f'/{action}' if action else '')

def phase(row):
    """Whose turn it is: rowPhase of compare.js."""
    if row.get('error'):
        return 'unreadable'
    if row.get('type') == 'feedback':
        if row.get('awaitsAgent'):
            return 'agent'
        if row.get('status') == 'submitted':
            return 'closed'
        return 'agent' if row.get('pendingExpands') else 'waiting'
    return 'waiting' if row.get('status') == 'open' else 'closed'

def name_of(value):
    return value.get('name') if isinstance(value, dict) else None

def walkr_list(walkr, ask):
    rows = (walkr.read('/_walkr/compare/api/' + ('archive' if ask['archived'] else 'history')) or {}).get('rows', [])
    return when_new(ask, [{
        'id': row['ref'], 'mode': row['type'], 'title': row['title'], 'at': moment(row.get('time')),
        'phase': phase(row), 'fresh': bool(row.get('isNew')), 'round': row.get('round') or 1,
        'previous': row.get('previousSessionId'), 'repo': name_of(row.get('repo')), 'workflow': row.get('workflow'),
        'answered': row.get('answeredCount'), 'asked': row.get('actionableCount'), 'pick': row.get('pickLabel'),
    } for row in rows])

def walkr_view(walkr, ask):
    view = mode = None
    for mode in [ask['mode']] if ask['mode'] else MODES:
        said = walkr.read(session_path(mode, ask['id']))
        if said is not None:
            view = said['view']
            break
    if view is None:
        raise Failed('gone')
    # A session does not change when the agent makes its next round, so that is told beside it.
    later = later_round(walkr, view) if ask['later'] is None else ask['later']
    if view['revision'] == ask['revision']:
        return {'kind': 'same', 'later': later}
    pages = {}

    def content(value):
        """Text as it is. HTML only by its name: it goes to a frame, never into the page."""
        if value is None:
            return None
        words = value['content']
        if value['format'] == 'html':
            name = hashlib.sha256(words.encode('utf-8', 'surrogatepass')).hexdigest()[:32]
            pages[name] = words
            return {'kind': 'html', 'page': name, 'height': value.get('height')}
        return {'kind': 'text', 'text': words[:TEXT_MAX], 'cut': len(words) > TEXT_MAX}

    head = {
        'id': view['sessionId'], 'title': view['title'], 'brief': view['brief'], 'repo': name_of(view.get('repo')),
        'round': view.get('round') or 1, 'previous': (view.get('previous') or {}).get('sessionId'),
        'at': moment(view['createdAt']), 'fresh': bool(view.get('isNew')),
        'clarifications': [{'question': each['question'], 'answer': each['answer']}
                           for each in view.get('clarifications') or []],
        'outcome': (view.get('outcome') or {}).get('summary')}
    session = {**head, **(compare if mode == 'compare' else feedback)(view, content)}
    return {'kind': 'read', 'revision': view['revision'], 'session': session, 'later': later,
            'pages': [{'name': name, 'html': html} for name, html in pages.items()]}

def later_round(walkr, view):
    """The first session that names this one as its round before, or None. Only an answer that asks for a round has one."""
    if not (view.get('result') or {}).get('nextRound'):
        return None
    rows = (walkr.read('/_walkr/compare/api/history') or {}).get('rows', [])
    later = sorted((row.get('time') or '', row['ref'], row.get('round') or 1)
                   for row in rows if row.get('previousSessionId') == view['sessionId'])
    return {'id': later[0][1], 'round': later[0][2]} if later else None

def compare(view, content):
    result, source = view.get('result'), view.get('source')
    return {
        'mode': 'compare',
        'source': None if source is None else {'label': source['label'], 'content': content(source)},
        'options': [{'id': each['optionId'], 'label': each['label'], 'summary': each.get('summary'),
                     'content': content(each)} for each in view['options']],
        'recommended': view.get('recommended'),
        'nextRounds': [{'id': each['roundId'], 'label': each['label'], 'summary': each.get('summary'),
                        'preview': content(each.get('preview'))} for each in view.get('nextRounds') or []],
        'result': None if result is None else {
            'pick': result['pick'], 'note': result.get('note'), 'next': result.get('nextRound'),
            'comments': [{'id': name, 'text': text} for name, text in (result.get('comments') or {}).items()],
            'marks': len(result.get('pickr') or []), 'at': moment(result['submittedAt'])},
        'received': moment(view.get('receivedAt'))}

DECISIONS = {'accept-revise': ['accept', 'another-round'], 'submit-revise': ['submit', 'another-round'],
             'accept-only': ['accept'], 'submit-only': ['submit']}

def feedback(view, content):
    pending = {(each['itemId'], option) for each in view['pendingExpands'] for option in each['optionIds']}

    def response(value):
        return None if value is None else {
            'decision': value['decision'], 'pick': value.get('pick'), 'comment': value.get('comment'),
            'marks': len(value.get('pickr') or []), 'at': moment(value['submittedAt'])}

    def asks(item, value):
        """What one round of item shows."""
        return {
            'prompt': value.get('prompt'), 'explanation': value.get('explanation'),
            'preview': content(value.get('preview')), 'recommended': value.get('recommended'),
            'options': [{'id': each['optionId'], 'label': each['label'], 'summary': each.get('summary'),
                         'explanation': each.get('explanation'), 'overview': content(each.get('overview')),
                         'expand': 'pending' if (item['itemId'], each['optionId']) in pending
                         else 'offered' if each.get('expandable') and not each.get('expanded') else 'none'}
                        for each in value.get('options') or []],
            'response': response(value.get('response'))}

    last, received = view.get('lastResponseRevision') or 0, view.get('receivedRevision') or 0
    return {
        'mode': 'feedback', 'note': view.get('note'), 'answered': last > 0,
        'received': moment(view.get('receivedAt')) if last and received >= last else None,
        'items': [{
            'id': item['itemId'], 'kind': item['kind'], 'title': item['title'], 'summary': item.get('summary'),
            'status': item['status'], 'decisions': DECISIONS.get(item['actions'], []), 'parent': item.get('parentId'),
            'branch': item.get('branchLabel'), 'settled': item.get('settledAnswer'),
            'round': len(item.get('rounds') or []) + 1, 'now': asks(item, item),
            'before': [{'round': each['round'], **asks(item, each)} for each in item.get('rounds') or []],
        } for item in view['items']]}

ACTIONS = {'compare': ('seen', 'submit', 'archive', 'restore'), 'feedback': ('seen', 'respond', 'expand', 'archive', 'restore')}

def walkr_post(walkr, ask):
    """Sends one write one time. Only the read before it may go twice: it proves the token, so a new server of Walkr
    does not turn the write away."""
    if ask['action'] not in ACTIONS.get(ask['mode'], ()):
        raise Failed('refused')
    if walkr.read(session_path(ask['mode'], ask['id'])) is None:
        raise Failed('gone')
    path = session_path(ask['mode'], ask['id'], ask['action'])
    try:
        status, answer = walkr.send('POST', path, json.dumps(ask['body']).encode())
    except walkr.front.Closed:
        raise Failed('walkr-closed') from None
    except (OSError, ValueError):
        return {'kind': 'unknown'}
    said = decoded(answer)
    if status == 200 and said is not None:
        result = said.get('result')
        first = isinstance(result, dict) and result.get('outcome') == 'already-submitted'
        return {'kind': 'other' if first else 'saved'}
    code = said['error'].get('code') if said and isinstance(said.get('error'), dict) else None
    if status >= 500 or code in (None, 'COMMIT_UNCERTAIN', 'WRITE_FAILED', 'INTERNAL_ERROR'):
        return {'kind': 'unknown'}
    raise Failed('refused', walkr.words(said))

def walkr_holds(walkr, ask):
    """What Walkr holds after a write whose answer got lost: this one, another answer, or none."""
    said = walkr.read(session_path(ask['mode'], ask['id']))
    if said is None:
        raise Failed('gone')
    view = said['view']
    ids = [each['actionId'] for name in ('responseActions', 'expandActions', 'expandRequests')
           for each in view.get(name) or []]
    result = view.get('result')
    if ask['action'] in ids or result and result['actionId'] == ask['action']:
        return {'kind': 'saved'}
    answered = {item['itemId'] for item in view.get('items', []) if item.get('response')}
    return {'kind': 'other' if result or answered & set(ask['items']) else 'none'}

def walkr_count(ask):
    import band_counts, walkr_front
    return {'count': band_counts.WalkrWaiting(installed=walkr_front.installed).count()}

# ---- The answer

WALKR = {'walkr-list': walkr_list, 'walkr-view': walkr_view, 'walkr-post': walkr_post, 'walkr-holds': walkr_holds}

def answer(ask):
    # A command over ssh gets no path of a person's own programs.
    own = os.path.join(os.path.expanduser('~'), '.local', 'bin')
    os.environ['PATH'] = os.pathsep.join(filter(None, [os.environ.get('PATH', os.defpath), own]))
    sys.path.insert(0, os.path.join(servr_folder(ask['servr']), 'server'))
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
`;
