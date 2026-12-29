# Changelog

## [Unreleased]

### Changed

- With `torch-light`, the page and its sheets have the forms of servr: a head card, panels with rows, and boxed fields. A machine shows its state as a pill, with the same words. Without it, or with Pi's own colours, they look as before.

### Fixed

- Without `XDG_RUNTIME_DIR` and a folder `/run/user/<uid>`, the core of hc is found in hc's state folder on Linux too.
- Without `XDG_RUNTIME_DIR`, a core of hc that runs is found also after the folder `/run/user/<uid>` appeared.

## [0.1.0]

- The machines of hc with their state, version, terminals and agents.
- Connect a machine over SSH, rename it and forget it.
- On macOS, the core of hc is found in hc's state folder.
- The block "Hosts" for the left rail of `tenant.hc-window` (`rail-panel`).
- Memoized the Hosts rail panel with per-machine structural sharing so untouched rows skip re-rendering on window and host updates.
