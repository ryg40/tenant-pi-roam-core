// The read-only Python program that reads a store on the computer that holds it. It goes over standard input, so no
// shell has to take its text, and it runs with the Python that `artifactr` itself needs there.

/**
 * `page SLUG LIMIT` prints the `source` file of a stored page; exit 3: there is none, exit 4: over LIMIT bytes.
 * `walkr` prints `{ port, sessions }`: the port of servr there, and the waiting sessions of both Walkr modes.
 * It follows no link below a store's folder and waits for no pipe. A session's row comes from the start of its record,
 * as the records hold whole pages after it.
 */
export const READER = String.raw`
import json, os, re, stat, sys

FLAGS = os.O_RDONLY | os.O_NOFOLLOW | os.O_CLOEXEC
START = 64 * 1024
SESSION = re.compile(r"[0-9]{8}T[0-9]{6}Z-[0-9a-f]{12}")
DECODER = json.JSONDecoder()
SPACE = re.compile(r"\s*")
MODES = (("compare", "walkr-compare-session", ("open",)), ("feedback", "walkr-feedback-session", ("open", "partial")))


def base(name, fallback):
    value = os.environ.get(name) or ""
    return value if os.path.isabs(value) else os.path.join(os.path.expanduser("~"), fallback)


def member(folder, name, limit):
    at = os.open(folder, FLAGS | os.O_DIRECTORY)
    try:
        file = os.open(name, FLAGS | os.O_NONBLOCK, dir_fd=at)
    finally:
        os.close(at)
    with os.fdopen(file, "rb") as handle:
        if not stat.S_ISREG(os.fstat(file).st_mode):
            raise FileNotFoundError(name)
        return handle.read(limit)


def page(slug, limit):
    store = os.path.join(base("XDG_DATA_HOME", ".local/share"), "tenant-artifactr", "store")
    try:
        data = member(os.path.join(store, slug), "source", limit + 1)
    except FileNotFoundError:
        sys.exit(3)
    if len(data) > limit:
        sys.exit(4)
    sys.stdout.buffer.write(data)


def fields(text):
    found = {}
    at = 1
    try:
        while text[:1] == "{":
            key, at = DECODER.raw_decode(text, SPACE.match(text, at).end())
            at = text.index(":", at) + 1
            found[key], at = DECODER.raw_decode(text, SPACE.match(text, at).end())
            at = text.index(",", at) + 1
    except (TypeError, ValueError, RecursionError):
        pass
    return found


def words(value):
    return value if isinstance(value, str) else None


def waiting(mode, schema, statuses):
    root = os.path.join(os.path.expanduser("~"), ".local", ".walkr", mode, "sessions")
    try:
        names = os.listdir(root)
    except FileNotFoundError:
        return
    for name in filter(SESSION.fullmatch, names):
        try:
            record = fields(member(os.path.join(root, name), "session.json", START).decode("utf-8", "ignore"))
        except OSError:
            continue
        if record.get("schema") != schema or record.get("version") != 1 or record.get("sessionId") != name:
            continue
        if record.get("status") not in statuses:
            continue
        repo = record.get("repo")
        yield {"id": name, "mode": mode, "title": words(record.get("title")),
               "repo": words(repo.get("name")) if isinstance(repo, dict) else None,
               "created": words(record.get("createdAt"))}


def port():
    try:
        with open(os.path.join(base("XDG_CONFIG_HOME", ".config"), "tenant-servr", "config.json"), "rb") as file:
            return json.load(file).get("port", 6790)
    except FileNotFoundError:
        return 6790


if sys.argv[1] == "page":
    page(sys.argv[2], int(sys.argv[3]))
else:
    print(json.dumps({"port": port(), "sessions": [row for mode in MODES for row in waiting(*mode)]}))
`;
