// The Python program that asks servr's own modules, on the computer that holds the store, which pages the owner has not
// opened yet, and that marks a page as opened there. It holds no rule of servr's. It goes over standard input, as the
// program of `reader.ts` does.

/**
 * `unopened` prints the slugs of the pages that count, or `null` without a servr or its file of marks. `opened SLUG`
 * marks the page first, for each sign-in name in the file: the Pi does not know the owner's name, and servr has one
 * owner. For the same reason a page counts as opened when any name opened it.
 */
export const SERVR_MARKS = String.raw`
import json, os, re, sys


def above(path):
    for _ in range(6):
        path = os.path.dirname(path)
        if os.path.isfile(os.path.join(path, "server", "band_counts.py")):
            return path
    return None


def servr_folder():
    # A command over ssh gets no path of a person's own programs.
    own = os.path.join(os.path.expanduser("~"), ".local", "bin")
    for place in [*os.environ.get("PATH", os.defpath).split(os.pathsep), own]:
        program = os.path.join(place, "servr")
        if not place or not os.path.isfile(program):
            continue
        found = above(os.path.realpath(program))
        if found:
            return found
        # A small text that starts the real program names it.
        if os.path.getsize(program) < 8192:
            with open(program, encoding="utf-8", errors="replace") as file:
                for named in re.findall(r"/[^\s\"'$]*/servr(?=[\"'\s]|$)", file.read()):
                    found = above(os.path.realpath(named))
                    if found:
                        return found
    return None


def unopened(opened):
    folder = servr_folder()
    if folder is None:
        return None
    sys.path.insert(0, os.path.join(folder, "server"))
    import artifactr_store, band_counts

    store = artifactr_store.store_dir()
    # artifacts() gives an empty list for a folder that it can not read. The "." also needs the right to enter it.
    try:
        os.listdir(os.path.join(store, "."))
    except FileNotFoundError:
        pass
    items = artifactr_store.artifacts(store)
    marks = band_counts.SeenMarks(artifactr_store.state_dir() / band_counts.SEEN_FILE)
    # Not its unseen(): that one writes a new file when there is none, and this only reads.
    found = marks._read()
    if found is not None and opened is not None:
        for name in found[1]:
            marks.mark(name, opened, items, store)
        found = marks._read()
    if found is None:
        return None
    rollout, users = found
    return band_counts.unseen(items, rollout, set().union(*users.values()))


print(json.dumps(unopened(sys.argv[2] if sys.argv[1] == "opened" else None)))
`;
