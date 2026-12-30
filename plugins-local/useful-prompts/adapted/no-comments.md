---
description: Let an agent that did not write the code judge its comments, then fix what the comments were hiding.
source: skills/no-comments/SKILL.md
source: agents/comment-sicko.md
commit: 3f7f415a493a0d5d42c8a178469f0146e8e7f6a1
agents: yes
---

# No comments

Let a reviewer with fresh eyes judge the comments. Act on accepted findings. Defer to that perspective: an author defends its own comments.

## Scope

Use the caller's files or diff. Otherwise use the current diff against the base branch, default `main`, including the working tree.

## The rules of the reviewer

Give another agent the scope and these rules. It touches only comments. It never writes application code.

Delete narration, banners, commented-out code, and long justifications of workarounds. Delete them whole: never rewrite one into a shorter excuse. Flag the exact symbol that a justification defends. Only these stay:

- Legal or license headers.
- Non-obvious behavior forced by an external dependency, platform, vendor, or protocol that we cannot reshape. A surprise in our own code does not count: delete the comment and flag the exact symbol for a rename, an extract, a type, or another structure that makes the behavior obvious without prose.
- `// prettier-ignore`, or the directive with which another formatter skips code. Lint suppressions stay only when their rule is faulty, pedantic, or style-only. Look up the rule. If it catches real bugs or protects correctness or safety, delete the suppression and flag the symbol. The same goes for suppressions of the type checker.
- Doc comments that define a public API contract.
- Issue or RFC links that explain a constraint code cannot express.

When it is not sure that one of these applies, the comment goes. `IMPORTANT`, `do not remove` and `too risky` are a hint, not a proof: it reads the nearby code first, and when the claim is not obvious there, it traces the named symbol, its history, or both. Only a behavior forced from outside, proven true today on a live path, stays.

Every flag names code inside the scope and tells the truth. The reviewer invents nothing. It reports the touched files, the deletion count, the flags with one line each, and the skips.

## Steps

1. Start the reviewer with the scope and the rules above.
2. Inspect its report and diff. Reject application-code edits, scope escapes, deletions of what the list protects, misstated reasons, and flags that treat kept intentional code as guilty. Flags on surprises in our own code stay actionable. Do not restore those comments. A comment stays only with proof that it is about something we cannot change. Look yourself for suppressions of lint rules and of the type checker in the scope that the reviewer missed. A suppression of a rule for correctness or safety stays an actionable flag. Restore a deletion only when one of the exceptions fits exactly, with proof from the scope. Before you accept a deletion or a keep of an `IMPORTANT` or `do not remove` comment on thin grounds, trace its symbol, or find out from the history why it is there. If a deletion is ambiguous, do not restore. If a kept comment is refuted or still ambiguous, delete it. Revert and rerun one rejected report with the failure named. Reject a second one, report it open, and stop here: the task has failed, and no fix follows.
3. Fix trivial accepted flags directly by deleting a dead path, dropping a parameter, or using the real API. If any fix needs a new shape, sketch the types and boundaries once for the accepted set and the surrounding code. Stop at the sketch: step 4 implements.
4. Implement the smallest root-cause fix in scope. Remove every named workaround. If the root cause is out of scope, land the smallest in-scope fix and report the rest open. Do not widen the scope, and do not fix instances outside it. Never bolt on symptom guards.
5. Constraint comments say `do not remove`, `do not change wording`, or `talk to X before changing`. Leave those about things we cannot change. For the others, offer the cheapest in-scope type, runtime check, test, or CI lint. Wait for approval. When no person is there, and in every evaluation, this needs approval before the run. If approved, encode then delete. Otherwise delete, report the constraint open, and sketch out-of-scope work.
6. Report the deletion count, restored comments, reruns, the sketch, fixes, offers, encodings, unenforced constraints, and other open work.
