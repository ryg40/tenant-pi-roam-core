## [Unreleased]

## [0.1.0]

### Added

- The Architecture page: tables in a grid with saved views, groups, filters, links in both directions, a history of each record, and an undo, for owners.
- The table **Assets** with the views **Homelab**, **Consumer Endpoints**, and **AWS**, as the start of a new database.
- An import of `architecture-import/1` with a preview, which keeps each value that a person changed. An export of a view as CSV, and of a table as an import file.
- The command `cli.ts`, which reads and changes the tables while the Pi runs.
- `contract.ts`, by which another plugin of the same Pi reads the tables for an owner.
