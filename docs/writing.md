# How to write a document here

These are the rules for each document, changelog entry, pull request and commit message of this fork. Follow plain language by ISO 24495-1:2023: a text is relevant, findable, understandable and usable.

[Technical writing](#technical-writing) and [Unslop](#unslop) are the skills `technical-writing` and `unslop` of [pstack](https://github.com/cursor/plugins/tree/main/pstack), Copyright (c) 2026 Lauren Tan, under the [MIT License](../plugins-local/useful-prompts/LICENSE.pstack). We changed the heading levels, the form of the rule numbers, and three sentences that named a skill. [Rules of this repository](#rules-of-this-repository) are our own. Where they differ from the two skills, the skills win.

## Technical writing

Write so a tired engineer understands on the first read.

- Cut every word that does no work.
- Use the short, everyday word: "use", not "utilize".
- When a rule makes a sentence worse, fix the sentence another way or leave it alone.
- Write the real symbol, file, flag, or command name, not a synonym or a description of it.
- Don't invent jargon. Use the words a developer would say out loud. Say what a named pattern means the first time.

### Vary the rhythm

- Mix sentence lengths. Split the sentence that carries two thoughts. Keep the long sentence that carries one.
- Have a view in explanation. Keep reference dry.
- Be specific. Not "schema changes can cause issues" but "a column rename fails the build".

### Pick the mode first (Diátaxis)

One document, one mode. Don't mix modes. Split and link instead.

- **Tutorial: learning by doing.** Say what the learner will build. Every step produces a visible result, and you say what they should see. Explanation gets one clause and a link.
- **How-to: steps to a goal.** Solve the reader's problem. Assume competence. Action only. Allow forks. Name the guide by the task.
- **Reference: facts for lookup.** Only describe. Be dry, complete, and sure. Mirror the structure of the thing described.
- **Explanation: understanding and why.** One bounded topic. Give context: design decisions, history, constraints, alternatives. Opinion is allowed here and nowhere else.

### Write sentences to the reader (Google developer style)

- Talk to the reader as "you", in the present tense.
- Say who does what. Passive is fine only when the actor is unknown or beside the point.
- Write instructions as commands. Put the condition before the instruction and the common case first.
- No buzzwords, no figurative language, no "please", and never "simply", "easy", or "quickly" in a procedure.
- Don't pre-announce, and don't start consecutive sentences with the same phrase.
- Link with words that say where the link goes.
- Headings carry the point, in sentence case. One h1 per page, no skipped levels.
- Numbered lists for sequences, bullets for everything else. Introduce a list with a complete sentence. Keep items parallel.
- Code goes in code font. UI elements go in bold. Use serial commas. Drop "etc.".

### Make statements load one at a time (STE rules)

- One instruction per sentence. One thought per sentence everywhere else.
- Split instructions longer than about 20 words and other sentences longer than about 25.
- Put the warning or condition before the step it guards.
- Keep "the" and "a".
- Give each word one meaning, and pick one word per action.
- Write procedures as direct commands, never as narration and never in the passive.
- Avoid "-ing" words where you can.

### Leave no sentence open to two readings (Global English)

- Keep words like "only" and "not" next to the word they change.
- Break up long noun strings.
- Make every "it", "they", and "this" point at one obvious thing. Never use "this" or "which" to point at a whole clause.
- Don't drop verbs, or the small words that show structure, such as "that".
- Repeat the article in a series when it prevents a misread. Say which parts "and" or "or" joins.
- Use periods, not semicolons or em dashes. No slashes, and no "(s)". Make text in parentheses a full grammatical unit.
- Call each thing by one name, everywhere.
- Skip idioms, colloquialisms, Latin abbreviations, and metaphors.

### Voice and repo specifics

- Apply the rules of [Unslop](#unslop) to every document. That section owns the slop-pattern catalog: AI vocabulary, filler, hedging, formatting tells.
- PR descriptions and commit messages are writing too. Every layer except Diátaxis applies to them. A PR body is a briefing that a reviewer can read in under a minute. Do not paste swarm logs, SHA lists, or metric tables. Link them.
- Product UI strings are not documentation. Use your product's copy guidelines for those.
- Indent code snippets with tabs. Write real paths. Make every count or tree claim true at the commit that lands it, and include the command that regenerates it.

## Unslop

Edit text to remove AI patterns. Scan for the patterns below, then rewrite. Preserve meaning and match the intended tone.

Rule numbers are stable ids that other documents cite. A removed rule leaves a gap.

- 3\. No trailing "-ing" phrases that add no fact ("highlighting...", "ensuring...").
- 5\. No vague attributions ("experts believe"). Name the source or delete.
- 7\. No AI vocabulary: additionally, crucial, delve, enhance, foster, landscape, pivotal, showcase, testament, underscore, vibrant.
- 8\. Say "is" or "has", not "serves as", "stands as", "boasts", "features".
- 9\. No "not just X, but Y". State the point.
- 10\. Don't force ideas into threes.
- 11\. One name per thing. Repeat it.
- 12\. No "from X to Y" unless X and Y sit on a real scale.
- 13\. No em dashes, en dashes, or hyphens used as dashes, and no parentheses in their place. Use a period or a comma.
- 14\. A colon goes before a list or an example, never mid-sentence as a connector.
- 15\. Don't bold every proper noun or acronym.
- 16\. No bold label and colon that restates its line ("**Performance:** Performance improved..."). A bold lead-in that ends in a period and adds new detail is fine.
- 17\. Sentence case headings.
- 18\. No decorative emojis.
- 19\. Straight quotes.
- 20\. No chatbot phrases ("I hope this helps!", "Let me know if...").
- 22\. No praise or agreement openers. Respond directly.
- 23\. Cut filler. "In order to" becomes "to". Delete "it is important to note that".
- 24\. One hedge at most: "may".
- 25\. No generic conclusions. State specific plans or facts.
- 26\. No abstract metaphor nouns: substrate, wedge, vector, nexus, primitive, harness, surface, scaffolding, paradigm, ratchet, north star, flywheel. Use the concrete word.
- 27\. Say what it does, not how it feels. Name the mechanism or the number. Cut a sentence that could appear unchanged in another project's docs.
- 28\. One idea per sentence. Split a sentence the reader has to reread.
- 29\. Active voice. Name the actor unless it is unknown or doesn't matter.
- 30\. Cut adverbs or use a stronger verb. Give the number.
- 31\. Use the plain word: "use", not "utilize" or "leverage".
- 32\. No metaphor, aphorism, personified code, or figurative verb where a literal phrase exists.
- 33\. Write whole sentences with their articles and verbs. Spell out arrows and abbreviations.

## Rules of this repository

### Which documents these rules cover

| Text | Covered |
| --- | --- |
| `README.core.md`, `CONTRIBUTING.core.md`, `SECURITY.core.md` (in a release, without `.core`) and `docs/*.md` | Yes |
| The README and the other pages of each plugin in `plugins-local/` | Yes |
| A new entry of a changelog, a pull request and a commit message | Yes |
| A page that we publish at another place, for example in Confluence | Yes |
| A document of upstream Pi, also where this fork changed a line of it | No |
| A changelog entry of a released version | No |
| A text for an agent: a prompt, `AGENTS.md`, `SKILL.md` or `ROLE.md` | No |
| A license or a notice | No |
| The words of the user interface | No |

### Facts come first

- A rewrite changes words and places. Each limit, warning, number, command, path, key, address and version stays true.
- Remove a statement only when the text says it twice, or when nobody needs it to use or change the thing. Name each removed statement in the commit message or the pull request.
- When a statement moves, check that its new place has all of it. Keep steps in one place, and link to them from the others.
- When a sentence looks wrong, read the code. Correct the sentence only with a proof from the code, and name its file and line in the commit message or the pull request.
- Give a warning of data loss a line of its own that starts with `Warning:`. Put it before the step that it guards.
- Leave out a count that nobody needs. Beside a count that helps, write the command that gives it.

### One page, one kind

Each page has one of these kinds. The places are those of a plugin. For the whole repository, use the root folder for the entry page and `docs/` for the others.

| Kind | Place in a plugin | Holds |
| --- | --- | --- |
| Entry page | `README.md` | What the thing is, for whom, what it needs, and links. It can also hold facts of up to 100 words that need no page of their own |
| How-to | `docs/<task>.md`, for example `docs/set-up.md` | The steps to one goal |
| Reference | `docs/reference.md` | Facts for lookup: settings, keys, limits, what is stored, and what is sent |
| Explanation | `docs/<question>.md` | Reasons: decisions, trust, and alternatives |
| Tutorial | `docs/<first-thing>.md` | A first task, only where a new reader has to learn by doing |

- Make only the pages that the text fills. Put a page of less than about 100 words back into the entry page.
- Say in the first paragraph what the page answers. Pi Roam lists the pages of a plugin for agents and shows this paragraph as the summary.
- Keep a heading that another file links to. When its text moves, leave a short section with a link to the new page. Look for such links in the code too.

### Names of things

- Give a link words that name its target. Never link "below", "here", or "more".
- Write the name of a button or a field in bold, exactly as the user interface shows it. The file `messages.ts` of a plugin has these names.
- Use one word for one thing: "press" for a button or a key, "choose" for an entry of a list or a menu, and "terminal", "space", "agent", "session" and "project".
- Explain a term at its first use on each page, or link to the page that explains it.
- Write "None" into an empty cell of a table.
- Name in a page of the core only programs that the core has. `scripts/edition-check.mjs` finds the others.
