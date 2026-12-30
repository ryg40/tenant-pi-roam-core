---
description: Turn your working conventions into short instructions that agents follow, from your recent chats and a few questions.
source: skills/automate-me/SKILL.md
commit: 3f7f415a493a0d5d42c8a178469f0146e8e7f6a1
agents: yes
---

# Automate me

A guided flow for turning the user's working conventions into instructions that agents will follow. The output is one short instruction file tailored to them.

## Flow

### 0. Check for existing instructions

Look for instructions of this kind that the user already has. If they exist, confirm intent (unless they already said "update my instructions" or similar):

- Update the existing file (default for repeat runs)
- Start fresh (rare, ask why before doing it)

An update changes the rest of the flow:
- Step 1 mines only history since the file was last edited.
- Step 2 asks what's changed or missing, not what to capture from zero.
- Step 4 edits the existing file in place. Preserve sections the user hasn't contradicted. Revise ones with new evidence. Add new sections only for genuinely new rules.

### 1. Mine their history

Locate the transcripts of the active project first. Use only those. Don't search the transcripts of other projects. That crosses their boundaries and reads private chats from unrelated projects.

Survey recent agent conversations within that scope for recurring patterns. Run multiple agents in parallel across slices of history (e.g. last 2-4 weeks, split into 3 slices so each has enough material). Each one reads the transcripts from the path you give it, looks for the signals below, and returns a short structured list of patterns it saw with evidence pointers. Default signals worth hunting:

- Response preferences (length, tone, format, "dumb it down" corrections)
- Delegation habits (other agents, models, specialized workflows, parallelism)
- Verification posture (what "done" means, unit tests vs live repro, reviewers)
- Code and prose discipline (style, principles cited, lint/format tools)
- Process conventions (worktrees, commits, PRs, review/merge tooling)
- Meta preferences (fixing instructions mid-task, proposing new ones)

Cross-check across slices before elevating a signal. Patterns seen in 2+ slices are high-confidence. Lone signals are weak and usually get dropped.

### 2. Ask the user directly

Mining misses intent that hasn't come up yet. Offer choices rather than asking the user to type from scratch.

Shape: one or two questions with 4-6 options each, several answers allowed for category questions. Start broad ("Which areas matter most?"), then follow up on selected areas with specific options. After the structured rounds, one free-form question catches anything the options missed.

Don't dump 20 questions.

### 3. Cluster findings

Group the combined signals into sections. Common ones (use only what applies):

- **Response style**: length, tone, format.
- **Autonomy**: how much to do without asking, use of tools.
- **Understand first**: what to do when scoping or investigating a change.
- **Other agents**: default, parallelism, model-to-task, specialized workflows.
- **Prose / code discipline**: principles, lint tools, style guides.
- **Review and verify**: repro posture, live-testing tools.
- **Process**: git worktrees, commits, PRs, review/merge tooling.
- **Instructions**: how to write them, fix them first, propose new ones.

### 4. Draft the instructions

Write them where the user's agents read their instructions. Preserve the place of an existing file. Say when they apply: the user's name and "work in their style", not generic words like "write code" or "review PR". By default they apply only when somebody asks for them. Opt out only if the user explicitly wants them on every turn.

### 5. Iterate on prose

Cut filler, clichés and vague claims from every line.

Show the draft to the user and take feedback. Expect multiple iterations. Cut ruthlessly. This is not a manual.

### 6. Land it

Work in a worktree off main. Commit and open a PR. Don't push to main directly.

## Guardrails

- **Don't overfit to one conversation.** A preference stated once and contradicted another time is noise. Require multiple instances before codifying it.
- **Don't be clever.** Restating other instructions, inventing metaphors, or writing "poetic" prose for an agent reader is cost without benefit. Keep it operational.
- **Reference, don't inline.** Other documents the user relies on should appear as references, not pasted excerpts.
- **Keep sections minimal.** Only add a section if the user has a specific, non-default rule there. "Communicate clearly" is not a section. "Short paragraphs. Tables when comparing options. Bullets only when items are genuinely parallel." is.
- **Name conventions generic.** Use "the user" or "the human" in imperatives, not the author's first name.
- **Don't force symmetry.** If a user has no process rules worth writing down, skip the Process section entirely.

## Evaluation

Such instructions are subjective output. A benchmark loop isn't useful here. Check with the user: does it read like them? Did it miss anything? Then ship. Rework the line that says when they apply only if agents turn out to use them at the wrong times.

## When not to use

- The user wants instructions for one task, not working conventions: write those alone, no mining required.
- The user wants to capture one narrow workflow (e.g. "how I write commit messages"). That's an instruction of its own, not this.
