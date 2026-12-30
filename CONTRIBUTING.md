# Contributing

This is a fork of [Pi](https://github.com/earendil-works/pi). Nobody promises an answer to an issue or a pull request, or a time for one.

## Where a report belongs

- Report a problem in the plugins, the build, the install, or a changed file of this fork here. [Local changes to upstream files](docs/branches.md#local-changes-to-upstream-files) lists the changed files.
- If you see the problem in upstream Pi too, report it there. Follow the rules of upstream for a report. Do not report a problem of this fork there.
- Report a vulnerability as the [security policy](SECURITY.md) says, and not in a public issue.

Say which release you use (`core-vX.Y.Z`), what you did, what happened, and what you expected.

## How a change comes in

The branch `portable-core` holds snapshots of a development repository. Nobody merges a pull request into it, because the next snapshot would undo the merge. When we take a change, it goes into the development repository and comes back with the next release. The same holds for the pull requests of Dependabot.

A pull request is still a good way to show a change: its checks run here.

1. Keep it to one subject, and understand each line of it.
2. Follow [AGENTS.md](AGENTS.md) for the code. Its rules for issues, pull requests and releases are those of upstream. For a document, a changelog entry, a pull request and a commit message, follow [docs/writing.md](docs/writing.md).
3. Run the checks of the part that you changed:

   ```sh
   npm ci --ignore-scripts
   sh scripts/core-ci.sh model-data
   npm run check
   ```

   For a plugin, also run `sh plugins-local/check.sh <plugin> <release folder>`. [Local plugins](docs/branches.md#local-plugins) says how you make the release folder.
4. Put no secret, no address, and no name of a private computer into a file or a commit message. [The secret scan](docs/secret-handling.md) looks for them.

## Documents of upstream that do not fit here

The core keeps these documents of upstream, but not everything that they name:

- [AGENTS.md](AGENTS.md) names a contributor gate. There is none here, and no workflow closes an issue or a pull request.
- [apps/roam-mac/README.md](apps/roam-mac/README.md) and [apps/roam-windows/README.md](apps/roam-windows/README.md) name scripts and workflows that sign and publish the apps. They are not here, and neither is the folder `apps/roam-windows/ci/`.
