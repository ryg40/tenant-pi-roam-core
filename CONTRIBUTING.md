# Contributing

This is a fork of [Pi](https://github.com/earendil-works/pi). It promises no answer to an issue or a pull request, and no time for one.

## Where a report belongs

- A problem in the plugins, the build, the install or a changed file of this fork: here. [docs/branches.md](docs/branches.md#local-changes-to-upstream-files) lists the changed files.
- A problem that upstream Pi has too: upstream, after you saw it there. Follow the rules of upstream for a report. Do not report a problem of this fork there.
- A vulnerability: [SECURITY.md](SECURITY.md), and not a public issue.

Say which release you use (`core-vX.Y.Z`), what you did, what happened, and what you expected.

## How a change comes in

The branch `portable-core` holds snapshots of a development repository. Nobody merges a pull request into it, because the next snapshot would undo the merge. A change that is taken goes into the development repository, and comes back with the next release. This also holds for the pull requests of Dependabot.

A pull request is still a good way to show a change: its checks run here.

1. Keep it to one subject, and understand each line of it.
2. Follow [AGENTS.md](AGENTS.md) for the code. Its rules for issues, pull requests and releases are those of upstream.
3. Run the checks of the part that you changed:

   ```sh
   npm ci --ignore-scripts
   sh scripts/core-ci.sh model-data
   npm run check
   ```

   For a plugin, also `sh plugins-local/check.sh <plugin> <release folder>` ([Local plugins](docs/branches.md#local-plugins)).
4. Put no secret, no address and no name of a private computer into a file or a commit message. [docs/secret-handling.md](docs/secret-handling.md) describes the scan.

## Documents of upstream that do not fit here

The core keeps these documents as upstream wrote them, and leaves out what they name:

- [AGENTS.md](AGENTS.md): there is no contributor gate, and no workflow closes an issue or a pull request.
- [apps/roam-mac/README.md](apps/roam-mac/README.md) and [apps/roam-windows/README.md](apps/roam-windows/README.md): the scripts and workflows for signing and publishing the apps are not here, also not the folder `apps/roam-windows/ci/`.
