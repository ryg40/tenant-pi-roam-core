## [Unreleased]

### Added

- The answer of `desk` has `pages`: the paths of the chat and of the terminal, so that an app can lead there from a question or an agent. An older app ignores the field.

### Changed

- Needs the `tenant.hc-chat` of the same release, whose chat also carries the thinking level, and whose list says which chats can take a text: update both together. The phone app gets the same fields as before.
- With an open record, the phone shows the choices of a question as soon as the terminal asks it, and takes your own words too. A moved cursor in the terminal cannot change such an answer. The question hook of the tenantext kit writes such records. Without an open record, nothing changes.

### Fixed

- A question can be answered on the phone when the chat page can answer it too. Before, the phone showed "Only its terminal can answer this" for each question without a record in the folder of the requests.
- When the terminal does not take such an answer because the cursor moved, the phone says that it was not taken, and you can press again. Before, the question was locked as not confirmed.
