# The folder of the requests: an extension or a hook inside an agent writes a record there and waits for the answer.
#
# From the chat bridge of a fork of Herdr (Apache-2.0, see LICENSE), changed for Pi Roam.
#
#   <id>.json          the record: a question of the agent, or a tool that needs a permission
#   <id>.answer.json   the answer. Only the first writer makes it, so one request gets one answer, whoever reads the folder.
#   <id>.receipt.json  the agent took the answer
#
# `spool.mjs` starts it with `python3 -I -c <this text + the kinds of the harness + "main()">`, on this machine or on
# another one: `read <terminal> <session> <kind>`, or `answer` with one JSON object on standard input. The Herdr app reads
# the same folder and makes the answers in the same way.
import datetime as dt
import errno
import json
import os
import re
import secrets
import stat
import sys
import time

FOLDER = (".local", "state", "herdr-app", "chat-requests")
REQUEST_RE = re.compile(r"\Areq_[0-9a-f]{32}\Z")
TERMINAL_RE = re.compile(r"\A[A-Za-z0-9][A-Za-z0-9._-]{0,127}\Z")
SESSION_RE = re.compile(r"\A[A-Za-z0-9-]{1,128}\Z")
TIME_RE = re.compile(r"\A\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,6})?Z\Z")
# The characters that can drive a terminal, and a lone surrogate. Tab and new line only in BAD_WORD.
BAD_TEXT = re.compile("[\x00-\x08\x0b-\x1f\x7f-\x9f\ud800-\udfff]")
BAD_WORD = re.compile("[\x00-\x1f\x7f-\x9f\ud800-\udfff]")
FOLDER_FLAGS = os.O_RDONLY | os.O_DIRECTORY | os.O_NOFOLLOW | os.O_CLOEXEC
# O_NONBLOCK: a pipe in the folder does not hold the open.
FILE_FLAGS = os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK | os.O_CLOEXEC
NEW_FLAGS = os.O_WRONLY | os.O_CREAT | os.O_EXCL | os.O_NOFOLLOW | os.O_CLOEXEC
NO_HARD_LINKS = {errno.EPERM, errno.ENOTSUP, errno.EOPNOTSUPP, errno.ENOSYS}
RECORD_MAX = 16384
RECEIPT_WAIT_S = 2.0
RECEIPT_POLL_S = 0.025


class Kind:
    """One kind of records: `kind` and `agent` in it (None: any agent). `clean(raw)` gives the fields for the engine, or None when the record breaks a rule;
    `select(records, now)` those that count; `extra(request)` what the answer holds next to its decision; and
    `receipt(raw, answer)` None when `raw` is no receipt of this answer, else the code of a refusal, or "".
    `adds`: what the receipt holds next to the whole answer."""

    def __init__(self, record, agent, clean, select, extra, receipt, adds={}):
        self.record = record
        self.agent = agent
        self.clean = clean
        self.select = select
        self.extra = extra
        self.receipt = receipt
        self.adds = adds


KINDS = {}


def text_of(value):
    return json.dumps(value, ensure_ascii=False, separators=(",", ":")) + "\n"


def reply(**fields):
    sys.stdout.write(text_of(fields))
    sys.stdout.flush()
    sys.exit(0 if fields["ok"] else 1)


def open_folder():
    """The folder: private to this user, with no link on the way. Raises OSError."""
    override = os.environ.get("HERDR_CHAT_REQUESTS_DIR", "").strip()
    if override:
        if not os.path.isabs(override) or ".." in override.split("/"):
            raise OSError(errno.EINVAL, "no absolute path")
        fd, parts = os.open("/", FOLDER_FLAGS), [part for part in override.split("/") if part not in ("", ".")]
    else:
        fd, parts = os.open(os.path.expanduser("~"), os.O_RDONLY | os.O_DIRECTORY | os.O_CLOEXEC), FOLDER
    try:
        for part in parts:
            inner = os.open(part, FOLDER_FLAGS, dir_fd=fd)
            os.close(fd)
            fd = inner
        if not is_private(os.fstat(fd)):
            raise OSError(errno.EPERM, "not private")
        return fd
    except OSError:
        os.close(fd)
        raise


def is_private(info):
    return info.st_uid == os.getuid() and not info.st_mode & 0o077


def unique(pairs):
    obj = dict(pairs)
    if len(obj) != len(pairs):
        raise ValueError("a key twice")
    return obj


def read_object(folder, name):
    """The JSON object in a private file of the folder, or None. Raises FileNotFoundError."""
    try:
        fd = os.open(name, FILE_FLAGS, dir_fd=folder)
    except FileNotFoundError:
        raise
    except OSError:
        return None
    with os.fdopen(fd, "rb") as f:
        info = os.fstat(f.fileno())
        data = f.read(RECORD_MAX + 1) if stat.S_ISREG(info.st_mode) and is_private(info) else b""
    try:
        obj = json.loads(data.decode("utf-8"), object_pairs_hook=unique) if len(data) <= RECORD_MAX else None
    except (ValueError, RecursionError):
        return None
    return obj if isinstance(obj, dict) else None


def time_of(value):
    """The time of a record, or None."""
    try:
        return dt.datetime.fromisoformat(value.replace("Z", "+00:00")) if isinstance(value, str) and TIME_RE.fullmatch(value) else None
    except ValueError:
        return None


def is_text(value, limit, bad=BAD_TEXT):
    # JavaScript counts U+FEFF as a space too.
    return isinstance(value, str) and len(value) <= limit and not bad.search(value) and bool(value.replace("\ufeff", "").strip())


def clean_record(raw, name, terminal, session, kind):
    """A record as the engine takes it, or None: with its times, `status`, and the fields of its kind."""
    known = (
        raw is not None
        and raw.get("v") == 1
        and raw.get("type") == "request.open"
        and raw.get("kind") == kind.record
        and kind.agent in (None, raw.get("agent"))
        and raw.get("status") in ("pending", "closed")
        and (raw.get("id"), raw.get("terminal"), raw.get("session")) == (name, terminal, session)
    )
    created = time_of(raw.get("created_at")) if known else None
    fields = kind.clean(raw) if created else None
    if fields is None or (raw.get("expires_at") is not None and time_of(raw["expires_at"]) is None):
        return None
    return {"id": name, "status": raw["status"], "created_at": raw["created_at"], "expires_at": raw.get("expires_at"), **fields}


def is_open(record, now):
    expires = time_of(record["expires_at"])
    return record["status"] == "pending" and expires is not None and now < expires


def read(terminal, session, kind):
    now = dt.datetime.now(dt.timezone.utc)
    now_ms = int(now.timestamp() * 1000)
    try:
        folder = open_folder()
    except FileNotFoundError:
        reply(ok=True, now_ms=now_ms, records=[])
    records = []
    for name in [name[:-5] for name in os.listdir(folder) if REQUEST_RE.fullmatch(name[:-5]) and name.endswith(".json")]:
        try:
            record = clean_record(read_object(folder, f"{name}.json"), name, terminal, session, kind)
        except FileNotFoundError:
            continue
        if record is not None:
            records.append(record)
    records.sort(key=lambda record: (time_of(record["created_at"]), record["id"]), reverse=True)
    reply(ok=True, now_ms=now_ms, records=kind.select(records, now))


def answer(request):
    kind, name = KINDS[request["record"]], request["id"]
    try:
        folder = open_folder()
        raw = read_object(folder, f"{name}.json")
    except FileNotFoundError:
        reply(ok=False, result="unknown")
    record = clean_record(raw, name, request["terminal"], request["session"], kind)
    if record is None:
        reply(ok=False, result="invalid")
    # The record can have come anew under its ID since the owner read it. `kind` is a part of `clean_record`.
    if any(record.get(key) != value for key, value in request["shown"].items()):
        reply(ok=False, result="changed")
    # A receipt before the answer would confirm an answer that the agent never took.
    if is_answered(folder, name):
        reply(ok=False, result="replayed")
    if not is_open(record, dt.datetime.now(dt.timezone.utc)):
        reply(ok=False, result="stale")
    body = {"v": 1, **{key: request[key] for key in ("id", "session", "terminal", "decision")}, **kind.extra(request)}
    # The agent takes no answer whose receipt would be too long.
    if len(text_of({**body, **kind.adds}).encode("utf-8")) > RECORD_MAX:
        reply(ok=False, result="invalid")
    if not claim(folder, name, text_of(body).encode("utf-8")):
        reply(ok=False, result="replayed")
    until = time.monotonic() + RECEIPT_WAIT_S
    while True:
        try:
            raw = read_object(folder, f"{name}.receipt.json")
        except FileNotFoundError:
            raw = None
        code = kind.receipt(raw, body) if raw is not None else None
        if code is not None or time.monotonic() >= until:
            break
        time.sleep(RECEIPT_POLL_S)
    if code:
        reply(ok=False, result="not_applied")
    reply(ok=True, confirmed=code is not None)


def is_answered(folder, name):
    for file in ("answer", "receipt"):
        try:
            os.lstat(f"{name}.{file}.json", dir_fd=folder)
            return True
        except FileNotFoundError:
            pass
    return False


def claim(folder, name, data):
    """Makes the answer file whole and in one step. False when there is one."""
    target, temp = f"{name}.answer.json", f".tmp.{name}.{os.getpid()}.{secrets.token_hex(4)}"
    try:
        write_new(folder, temp, data)
        try:
            os.link(temp, target, src_dir_fd=folder, dst_dir_fd=folder)
        except OSError as error:
            if error.errno not in NO_HARD_LINKS:
                raise
            write_new(folder, target, data)
        return True
    except FileExistsError:
        return False
    finally:
        try:
            os.unlink(temp, dir_fd=folder)
        except OSError:
            pass


def write_new(folder, name, data):
    with os.fdopen(os.open(name, NEW_FLAGS, 0o600, dir_fd=folder), "wb") as f:
        f.write(data)
        f.flush()
        os.fsync(f.fileno())


# The questions


def clean_questions(raw):
    """The call and the questions of a record, or None: 1 to 4 questions with 1 to 4 options, and no text twice."""
    call, questions = raw.get("tool_call_id"), raw.get("questions")
    if not is_text(call, 1024, BAD_WORD) or not isinstance(questions, list) or not 1 <= len(questions) <= 4:
        return None
    if raw.get("expires_at") is None:
        return None
    out = []
    for each in questions:
        options = each.get("options") if isinstance(each, dict) else None
        good = (
            isinstance(options, list)
            and 1 <= len(options) <= 4
            and all(isinstance(option, dict) for option in options)
            and is_text(each.get("question"), 2000)
            and (each.get("header") is None or is_text(each["header"], 128))
            and isinstance(each.get("multi_select"), bool)
            and all(is_text(o.get("label"), 256) and (o.get("description") is None or is_text(o["description"], 1000)) for o in options)
            and len({option["label"] for option in options}) == len(options)
            and each["question"] not in [other["question"] for other in out]
        )
        if not good:
            return None
        out.append(
            {
                "question": each["question"],
                "header": each.get("header"),
                "multi_select": each["multi_select"],
                "options": [{"label": option["label"], "description": option.get("description")} for option in options],
            }
        )
    return {"tool_call_id": call, "questions": out}


def newest_of_each_call(records, now):
    """A closed or expired record hides the older ones of its call."""
    newest = {}
    for record in records:
        newest.setdefault(record["tool_call_id"], record)
    return [record for record in newest.values() if is_open(record, now)]


def same_answer(raw, body):
    return all(raw.get(key) == body[key] for key in ("v", "id", "session", "terminal", "decision"))


def pi_receipt(raw, body):
    """Pi also says whether it gave the answer to its question, and if not, why."""
    if not same_answer(raw, body) or raw.get("applied") not in (True, False):
        return None
    return "" if raw["applied"] else str(raw.get("code") or "refused")


KINDS["pi-question"] = Kind(
    "question", "pi", clean_questions, newest_of_each_call, lambda request: {"answers": request["answers"]}, pi_receipt
)


def main():
    try:
        if sys.argv[1] == "answer":
            answer(json.load(sys.stdin))
        _, _, terminal, session, kind = sys.argv
        if not TERMINAL_RE.fullmatch(terminal) or not SESSION_RE.fullmatch(session):
            reply(ok=False, result="invalid")
        read(terminal, session, KINDS[kind])
    except OSError:
        reply(ok=False, result="invalid")
