// The Python program that works on the store with servr's own modules, on the computer that holds it: the list with the
// pages that the owner has not opened yet, the pictures, marking as opened, and batched actions. The rules are servr's;
// none is written again here. It goes over standard input, as the program of `reader.ts` does.

/**
 * Its one argument is a command as JSON in base64url, so no text of a page reaches a shell. `path` names a program of
 * servr's folder, or is empty.
 *
 * - `["list", path]` prints two lines: `{}` and the list.
 * - `["changes", path, action, [[slug, version, moveId], ...]]` with `archive`, `restore`, `delete` or `seen` applies
 *   `action` to every target in order, each checked against its version and move id. Line 1 is a JSON array of
 *   `{ moveId? }` or `{ code }`. Line 2 is the full list, or `null` when all `seen` targets succeeded (pages unchanged).
 * - `["opened", path, slug, version, moveId]` marks a page as opened; prints `{}` or `{ code }` and `null`.
 * - `["pictures", path, [[slug, key], ...]]` prints one line: the pictures in base64, `null` for each that is gone.
 *
 * Exit 5: servr's folder is not there.
 *
 * servr keeps the marks for each sign-in name. The Pi does not know the owner's name, and servr has one owner. So a page
 * is marked for each name in the file, and counts as opened when any name opened it.
 */
export const SERVR_STORE = String.raw`
import base64, collections, json, os, re, sys, threading, time, types

# How often a mark is checked at most, and how long after a write the file is read again: a write of servr takes some ms.
LOOKS = 3
LOOK_AGAIN_S = 0.2


def above(path):
    for _ in range(6):
        path = os.path.dirname(path)
        if os.path.isfile(os.path.join(path, "server", "servr_server.py")):
            return path
    return None


def servr_folder(path):
    # A command over ssh gets no path of a person's own programs.
    own = os.path.join(os.path.expanduser("~"), ".local", "bin")
    folders = [folder for folder in [*os.environ.get("PATH", os.defpath).split(os.pathsep), own] if folder]
    for program in [path, *(os.path.join(folder, name) for name in ("servr", "artifactr") for folder in folders)]:
        if not path and program == path or not os.path.isfile(program):
            continue
        found = above(os.path.realpath(program))
        if found:
            return found
        # A small text that starts the real program names it.
        if os.path.getsize(program) < 8192:
            with open(program, encoding="utf-8", errors="replace") as file:
                for named in re.findall(r"/[^\s\"'$]*/(?:servr|artifactr)(?=[\"'\s]|$)", file.read()):
                    found = above(os.path.realpath(named))
                    if found:
                        return found
    return None


command, path, *rest = json.loads(base64.urlsafe_b64decode(sys.argv[1]))
folder = servr_folder(path)
if folder is None:
    sys.exit(5)
# Only this program prints: servr's modules write their log elsewhere.
out, sys.stdout = sys.stdout, sys.stderr
sys.path.insert(0, os.path.join(folder, "server"))
import servr_server as servr

store_lib, counts = servr.store_lib, servr.band_counts
store = store_lib.store_dir()
# artifacts() gives an empty list for a folder that it can not read. The "." also needs the right to enter it.
try:
    os.listdir(os.path.join(store, "."))
except FileNotFoundError:
    pass
class ExistingMarks(counts.SeenMarks):
    """Refuses a missing or unreadable marks file instead of recreating an empty one and advancing rollout."""

    def _load(self):
        found = self._read()
        if found is None:
            raise OSError("marks file unreadable")
        return found


marks = ExistingMarks(store_lib.state_dir() / counts.SEEN_FILE)
server = types.SimpleNamespace(store=store, seen=marks, listed=None, listing_lock=threading.Lock(),
                               listing_states=collections.OrderedDict())


def request_of(name):
    return types.SimpleNamespace(server=server, tailnet=(None, name), proxy_user=None)


def told(answer):
    data = json.loads(answer.body)
    return {} if answer.status == 200 else {"code": data["error"]["code"]}


def moved(slug, target, expected):
    try:
        move = store_lib.set_archived(store, slug, target, expected)
    except store_lib.ReplacementInterrupted:
        return {"code": "REPLACE_INTERRUPTED"}
    except store_lib.NotAnArtifact:
        return {"code": "NOT_FOUND"}
    except OSError:
        return {"code": "STORE_ERROR"}
    return {"code": "CHANGED"} if move is None else {"moveId": move}


def seen_many(targets):
    """Marks all (slug, expected) targets and verifies against a concurrent servr write (at most LOOKS retries)."""
    answers = [{} for _ in targets]
    pending = [(i, slug, expected) for i, (slug, expected) in enumerate(targets)]
    for attempt in range(LOOKS + 1):
        if not pending:
            break
        if attempt:
            time.sleep(LOOK_AGAIN_S)
        found = marks._read()
        if found is None:
            for i, _, _ in pending:
                answers[i] = {"code": "STORE_ERROR"}
            break
        rollout, users = found
        still = []
        for i, slug, expected in pending:
            meta = store_lib.artifact_meta(store, slug)
            if meta is None:
                answers[i] = {"code": "NOT_FOUND"}
                continue
            names = [
                name for name in users or {servr.login_lib.USER: set()}
                if slug in counts.unseen([meta], rollout, users.get(name, set()))
            ]
            if not names:
                if attempt == 0:
                    answers[i] = told(servr.seen_write(
                        request_of(next(iter(users), servr.login_lib.USER)), slug, expected))
                continue
            if attempt == LOOKS:
                answers[i] = {"code": "STORE_ERROR"}
                continue
            err = None
            for name in names:
                res = told(servr.seen_write(request_of(name), slug, expected))
                if res:
                    err = res
                    break
            if err:
                answers[i] = err
            else:
                still.append((i, slug, expected))
        pending = still
    return answers


def listed():
    items, retention, _ = servr.listing(server, fresh=True)
    found = marks._read()
    unopened = None if found is None else counts.unseen(items, found[0], set().union(*found[1].values()))
    return {"retention": retention, "unopened": unopened, "pages": [servr.artifactr_item(meta) for meta in items]}


if command == "pictures":
    pictures = [store_lib.read_thumbnail(store, slug, key) for slug, key in rest[0]]
    print(json.dumps([picture and base64.b64encode(picture).decode() for picture in pictures]), file=out)
elif command == "opened":
    slug, version, move_id = rest[0], rest[1], rest[2]
    print(json.dumps(seen_many([(slug, (version, move_id))])[0]), file=out)
    print("null", file=out)
elif command == "changes":
    action, items = rest[0], rest[1]
    if action in ("archive", "restore"):
        answers = [moved(slug, action == "archive", (version, move_id)) for slug, version, move_id in items]
        after = listed()
    elif action == "delete":
        answers = [told(servr.delete_write(request_of(servr.login_lib.USER), slug, (version, move_id)))
                   for slug, version, move_id in items]
        after = listed()
    else:
        answers = seen_many([(slug, (version, move_id)) for slug, version, move_id in items])
        # Refresh only when a page-state refusal occurred while marks are readable; a missing marks file keeps NEW.
        after = listed() if any(answers) and marks._read() is not None else None
    print(json.dumps(answers), file=out)
    print(json.dumps(after), file=out)
else:
    print("{}", file=out)
    print(json.dumps(listed()), file=out)
`;
