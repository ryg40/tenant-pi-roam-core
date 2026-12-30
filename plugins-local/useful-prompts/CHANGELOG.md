## [Unreleased]

## [0.3.0]

### Added

- The Prompt Builder below the list of the page: write what an agent should do, choose prompts, put them in your order, and get one text of all of it. "See the text" shows it as it will leave.
- "Find prompts": a light model names one or two prompts that fit your request, each with its reason, or says "None fits". You choose the model. Only this press asks it: your request, the list of the prompts with your stars, and the texts of up to six prompts go to its provider. The page names the provider.
- "Send to …" with a version of the plugin `tenant.hc-chat` that offers it: the text goes to a coordinator as one message. It needs a press.

### Changed

- The database of this Pi also keeps the model that you chose for "Find prompts", for each person. The questions and answers are in two private sessions, which are archived after the answer. The plugin itself stores nothing of them.
- On the page the Prompt Builder takes the place of the bar of the selected prompts. The rail keeps its bar.
- 15 prompts and concepts have a better line that says when to use them.

## [0.2.0]

### Added

- Your own stars, one to four, for each prompt. A press on a star asks before it keeps it. They are in the database of this Pi, for each person, and all your devices show the same ones.
- "Show by": the list in groups by topic, by weight or by your stars, or without groups by name. The weight says how much work a prompt sets off.
- "Filter" by stars, weight and topic, with a line that says how many are left.
- Several prompts together: select them in the order that you want, then copy them as one text or put them in the chat. The bar offers what goes well with them.
- "Go well together": ten sets for a purpose, for example "A page that people read". One press selects a set.
- Shift+Enter in the search selects the marked row.
- A change of a text stays until you load the page again, also when you open another row or search. A closed row says "Changed", and "Undo my change" gives the stored text back.
- With the plugin `tenant.hc-chat`, a button "Put it in the chat" beside "Copy". It puts the text into the message box of the chat that shows, or that you used last on the page, and says which one. It sends nothing.

### Changed

- When the browser gives no clipboard, a field of its own shows exactly what you wanted to copy.
- The plugin has a part on the server now, for the stars. It had none before and kept nothing there.
- In the rail and on a phone the title of a prompt has a line for itself, and the buttons stand below it.
- With the plugin `tenant.torch-light` and its Torch colours, the page has servr's forms: a head card, the search and the switch in a filter box, the prompts as rows of a panel, and buttons that are easier to press. The block in the rail stays as it is.

## [0.1.0]

### Added

- The prompts of pstack: a search by what you need, the text to read and to change, and a button that copies it. As a page, and as the block "Prompts" in the left rail of `tenant.hc-window`.
- The ideas of its guide as concepts, each with a short prompt to fill in, and a switch between prompts and concepts.
- Adapted texts for the prompts that name one agent program, with the original one press away.
