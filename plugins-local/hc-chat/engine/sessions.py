# Finds the session file of an agent and reads the next part of it. It writes nothing.
#
# From the chat bridge of a fork of Herdr (Apache-2.0, see LICENSE), changed for Pi Roam.
#
# `session.mjs` starts it with `python3 -I -c <this text + the finder of the harness + "main()">`, on this machine or on
# another one. It prints one JSON object: `{"ok": false, "error"}`, or `{"ok": true, "path": null}` with no session, or
#   path, file_id ("device:inode"), guessed, mtime_ms, size
#   head {bytes, sha256}: the start of the file up to the line that names the session (with --verify-only)
#   lines, offset (the end of them), eof, reset (the read started again at the start of the file)
# With --times it takes many sessions as JSON on its standard input, `{"seconds", "sessions": [{"agent", "id", "path"}]}`,
# and prints `{"ok": true, "times"}`: the mtime_ms of each one in their order, or null. After `seconds` it prints what it has.
import argparse
import datetime
import hashlib
import json
import os
import pathlib
import re
import signal
import stat
import sys

TIMEOUT_SECONDS = 8
# Text that doubles in JSON stays below the 8 MiB that programs.mjs reads.
MAX_BYTES = 3 * 1024 * 1024
HEADER_MAX_BYTES = 65536
SCAN_CHUNK = 65536
CLOCK_SLACK = 2
SESSION_ID_RE = re.compile(r"\A[A-Za-z0-9-]+\Z")


class Found:
    """A session file. `guessed`: by the folder and the time, not by the ID that the agent reported. `names(file, taken)`
    checks at its start that the open file names the session, and puts the lines that it read into `taken`."""

    def __init__(self, path, names=None, guessed=False):
        self.path = path
        self.names = names
        self.guessed = guessed


# The finder of each harness: it takes the arguments and gives a Found, or None.
FINDERS = {}
# For --times, where a harness has one: the same from the path that the agent reported, with no search in the folders.
REPORTED = {}


class Failed(Exception):
    """One session cannot be read."""


class Late(BaseException):
    """The time for all sessions is over: no handler for one session takes it."""


def emit(**fields):
    sys.stdout.write(json.dumps(fields, ensure_ascii=False) + "\n")


def fail(error):
    raise Failed(error)


def late(*_):
    raise Late


def epoch_of(value):
    if isinstance(value, (int, float)) and not isinstance(value, bool):
        return value / 1000.0 if value > 1e12 else float(value)
    try:
        return datetime.datetime.fromisoformat(value.replace("Z", "+00:00")).timestamp()
    except (AttributeError, ValueError):
        return None


def folders(raw_paths):
    """The real paths of those that are folders, each one time."""
    out = []
    for raw in raw_paths:
        try:
            real = pathlib.Path(os.path.expanduser(str(raw))).resolve() if raw else None
        except OSError:
            continue
        if real is not None and real not in out and real.is_dir():
            out.append(real)
    return out


# Pi


def pi_session_roots():
    home = pathlib.Path.home()
    agents = [os.environ.get("PI_CODING_AGENT_DIR"), home / ".pi" / "agent", *sorted((home / ".pi" / "profiles").glob("*"))]
    return [agent / "sessions" for agent in folders(agents)]


def is_in(path, roots):
    return any(root.resolve() in path.parents for root in roots)


def pi_header(path):
    try:
        with open(path, "rb") as f:
            return pi_header_of(f, [])
    except OSError:
        return None


def pi_header_of(f, taken):
    taken.append(f.readline(HEADER_MAX_BYTES))
    try:
        header = json.loads(taken[-1])
    except ValueError:
        return None
    return header if isinstance(header, dict) and header.get("type") == "session" else None


def find_pi(args):
    if args.id is None:
        return guess_pi(args)
    path = args.path or ""
    if not SESSION_ID_RE.fullmatch(args.id) or not os.path.isabs(path) or "\0" in path or ".." in path.split("/"):
        fail("The Pi session is not named in full.")
    real = pathlib.Path(path).resolve()
    if not is_in(real, pi_session_roots()):
        fail("The Pi session is outside the session folders.")
    # Pi names the file when it starts and writes it with the first prompt.
    if not real.exists():
        return None
    if not real.is_file():
        fail("The Pi session is no file.")
    return Found(str(real), lambda f, taken: (pi_header_of(f, taken) or {}).get("id") == args.id)


def guess_pi(args):
    """The one session file of the folder of the terminal that started after the terminal. With two there is no guess."""
    cwds = {cwd for cwd in (args.cwd, args.fg_cwd) if cwd}
    if not cwds or not args.created_ms:
        return None
    real_cwds = {os.path.realpath(cwd) for cwd in cwds}
    since = args.created_ms / 1000.0 - CLOCK_SLACK
    roots = pi_session_roots()
    found = set()
    for cwd in cwds | real_cwds:
        name = "--" + re.sub(r"[/\\:]", "-", re.sub(r"^[/\\]", "", cwd)) + "--"
        for path in (each for root in roots for each in (root / name).glob("*.jsonl")):
            try:
                real = path.resolve()
                if real.stat().st_mtime < since or not is_in(real, roots):
                    continue
            except OSError:
                continue
            header = pi_header(real) or {}
            started = epoch_of(header.get("timestamp"))
            if started is not None and started >= since and os.path.realpath(str(header.get("cwd") or "")) in real_cwds:
                found.add(str(real))
    return Found(found.pop(), guessed=True) if len(found) == 1 else None


FINDERS["pi"] = find_pi


# The read


def read(found, args):
    """The answer for a session file. Without `args.verify_only` it holds the next lines."""
    offset, expected = args.offset, args.file_id
    switched = bool(args.known) and args.known != found.path
    if switched:
        offset, expected = 0, None
    try:
        f = open(found.path, "rb")
    except OSError as error:
        fail(f"The session file does not open: {error.strerror}")
    with f:
        info = os.fstat(f.fileno())
        if not stat.S_ISREG(info.st_mode):
            fail("The session is no file.")
        taken = []
        # The file of this read names the session too, not only the one that the search found.
        if found.names is not None and not found.names(f, taken):
            fail("The session file does not name the session of the agent.")
        size = info.st_size
        fields = {
            "ok": True,
            "path": found.path,
            "file_id": f"{info.st_dev}:{info.st_ino}",
            "guessed": found.guessed,
            "mtime_ms": info.st_mtime_ns // 1_000_000,
            "size": size,
        }
        if args.verify_only:
            start = b"".join(taken)
            return {**fields, "head": {"bytes": len(start), "sha256": hashlib.sha256(start).hexdigest()}}
        reset = (expected is not None and expected != fields["file_id"]) or not 0 <= offset <= size
        if reset:
            offset = 0
        lines, offset = next_lines(f, offset, size)
        eof = offset >= size or not lines
        return {**fields, "reset": reset or switched, "offset": offset, "eof": eof, "lines": lines}


def next_lines(f, offset, size):
    """The complete lines from `offset` on, up to MAX_BYTES, and where they end."""
    f.seek(offset)
    chunk = f.read(min(MAX_BYTES, size - offset))
    end = chunk.rfind(b"\n") + 1
    if end > 0:
        texts = (line.decode("utf-8", errors="replace").strip() for line in chunk[:end].split(b"\n"))
        return [text for text in texts if text], offset + end
    if len(chunk) < MAX_BYTES:
        return [], offset
    # One line is longer than a read: a mark takes its place, once its end is there.
    at = offset + len(chunk)
    while at < size:
        more = f.read(min(SCAN_CHUNK, size - at))
        if not more:
            break
        end = more.find(b"\n") + 1
        if end > 0:
            return [json.dumps({"type": "chat_skipped"})], at + end
        at += len(more)
    return [], offset


def read_times():
    wanted = json.loads(sys.stdin.buffer.read())
    times = [None] * len(wanted["sessions"])
    signal.signal(signal.SIGALRM, late)
    try:
        signal.setitimer(signal.ITIMER_REAL, wanted["seconds"])
        for index, session in enumerate(wanted["sessions"]):
            try:
                times[index] = time_of(argparse.Namespace(**session))
            # One bad file must not take the times of the others.
            except Exception:
                pass
        signal.setitimer(signal.ITIMER_REAL, 0)
    except Late:
        pass
    emit(ok=True, times=times)


def time_of(args):
    """When the file of the session that the agent reported changed last."""
    reported = REPORTED.get(args.agent)
    found = (reported and reported(args)) or FINDERS[args.agent](args)
    if found is None:
        return None
    args.verify_only, args.offset, args.known, args.file_id = True, 0, None, None
    return read(found, args)["mtime_ms"]


def main():
    try:
        if sys.argv[1:] == ["--times"]:
            read_times()
        else:
            read_one()
    except Late:
        emit(ok=False, error="The read of the session took too long.", retry=True)
        sys.exit(1)
    except Failed as error:
        emit(ok=False, error=str(error))
        sys.exit(1)


def read_one():
    signal.signal(signal.SIGALRM, late)
    signal.alarm(TIMEOUT_SECONDS)
    p = argparse.ArgumentParser(add_help=False)
    p.add_argument("--agent", choices=tuple(FINDERS))
    # What the agent reported of its session.
    p.add_argument("--id")
    p.add_argument("--path")
    # What hc says of the terminal.
    p.add_argument("--pid", type=int)
    p.add_argument("--shell-pid", type=int)
    p.add_argument("--created-ms", type=float)
    p.add_argument("--cwd")
    p.add_argument("--fg-cwd")
    # The file of the reads before. `--file` reads it with no search: the agent has ended.
    p.add_argument("--file")
    p.add_argument("--known")
    p.add_argument("--file-id")
    p.add_argument("--offset", type=int, default=0)
    p.add_argument("--verify-only", action="store_true")
    args = p.parse_args()
    found = Found(args.file) if args.file else FINDERS[args.agent](args)
    if found is None:
        emit(ok=True, path=None)
    else:
        emit(**read(found, args))
