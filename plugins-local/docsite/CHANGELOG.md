## [Unreleased]

### Added

- One repository can hold what was done for the others: name it with `"operations": "ops-docs"` in `tenant.docsite.json`.
  Its documents in `docs/shop/` then show at the repository `shop` too, in the part "Operations". A name that is not in
  the list shows as a wrong setting.

### Changed

- The core has the plugin built in. The page has an entry only when there is a repository in its folders.
- The scripts of an HTML document always run, at once, also in a repository that other people wrote. The button "Run its
  scripts" is gone. Open only documents that you trust: a script can send the text of its document and your network
  address away.

### Fixed

- A folded panel asks for nothing. Before, the page went on reading the repositories each few seconds behind it. An open
  HTML document no longer reads the list of documents either.
- With more than one folder in the setting, the name of each repository is its whole folder, for example `~/git/shop`.
  Before, an address could open a repository of the same name in another folder. Old addresses with the short name find
  nothing then. With one folder in the setting, the addresses stay as they are.
- A link to a heading opens that heading, also when another heading has the same name with a number behind it.
- A document in a folder named `~at` opens.
- A document with a heading of signs only opens. Before, the page failed.
- A Markdown heading that is underlined with dashes counts as the title.
- A document with a very long run of one sign, such as `` ` `` or `[`, no longer stops Pi Roam for seconds,
  whatever its line ends are.
- An HTML document opens also after the person signed out in another browser.
- A file that only the ignore file in `$XDG_CONFIG_HOME/git/` names does not show.
- An HTML document says that a picture does not show also when only a style names the picture.

## [0.1.0]

### Added

- The page Docsite-Internal: the repositories below `~/git`, the documents of each one as a tree with a search, and each
  document as Pi Roam draws Markdown, or as an HTML page in a closed frame. Read only, for owners.
