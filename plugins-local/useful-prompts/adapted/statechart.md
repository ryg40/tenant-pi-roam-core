---
description: Draw how a system moves between states in the words of the user, from a checked model, with the shortest path to each bug.
source: skills/statechart/SKILL.md
commit: 3f7f415a493a0d5d42c8a178469f0146e8e7f6a1
programs: TLC
---

# Statechart

Draw how a system moves between states, in the operator's words. The picture comes from a model that a checker has run. Nothing keeps the two together by itself, so make the chart and the bug paths from the same results, as below.

## Write the model

Work in a scratch folder outside the repo. Write a TLA+ spec and its config, and run the TLC checker on it with one worker, on the config as written.

- Write each rule the operator agrees to as an `INVARIANT`. A rule can check a screen, a result, a stored value, or a message. Add any variable a rule needs, and never weaken a rule to make it hold.
- Write `Next` as a disjunction of actions, such as `YouPressPlay \/ YouPressStop`. Otherwise TLC names every step `Next`.
- A state with no step out counts as a deadlock, even when it is a valid end state. Add a no-op end-state action to `Next`, such as `Done == phase \in {"paid", "failed"} /\ UNCHANGED vars`.
- TLC explores past broken states, so an unbounded model can run forever. Keep constants small or add a `CONSTRAINT`.
- TLC checks the rules on states past a `CONSTRAINT`, but does not explore them or check them for deadlock. Say so in the hand-off.
- With `VIEW` or `SYMMETRY`, TLC puts equivalent states together, so an arrow can point to another state than the one that the step reached. Say so where it happens.
- When a rule breaks, run again without that rule until no rule breaks, so that one bug does not hide another. Stop each run after the first break at 100,000 distinct states. If a run reaches that limit or ends with an error, stop there, and list the rules that are left as not checked: they may hold or break, so the chart does not mark them. To check them, take the broken rules out of the config or shrink the model.

## Draw the chart

Draw a Mermaid state diagram from the states that the checker reached. Generate the chart, its marks and the list of bug paths from the same output of the checker, with a small script. Choose the label of each state and step once, and use it in both. If you draw by hand, compare every state, arrow and mark with that output before you show it, and say that the chart is drawn by hand.

Label states with what the operator sees or cares about, such as "Paying" or "Lease held, write pending", without variable names. Label each arrow with what the operator sees happen, such as "you press play" or "the connect fails", without code or action names. Give two actions the same label when they make the same step in the chart, so they share one arrow. When a step requires a condition, append it in brackets in the operator's words, such as `you press play [while the file loads]`. When a value that the chart does not show decides where a step ends, name the outcome in the label, such as "the roster read fails". A step inside one state does not show: split the label when the operator must see it.

Use a flat chart, parent states, or one parallel region for each independent part, such as playback and volume. When a step in one region depends on another region, add that condition to its arrow, such as `[when Offline]`.

Mark a state as "breaks" when every model state behind it breaks a rule, and as "may break" when only some do. With parallel regions, a state gets a mark when every combination of region states that includes it can break a rule. When a combination can break a rule and none of its states has a mark, mark every state in that combination. Say which state breaks which rule.

Aim for 20 arrows or fewer. First coarsen the labels. Merge values that behave alike, and drop details the operator does not need, such as an in-flight call whose return changes nothing. Keep every bug path and every mark. Never turn a "breaks" state into a "may break" one, and never merge states that break different rules. If the chart is still too busy, hide steps that nobody needs, such as a universal reset. When you hide steps:

- Keep every state reachable by arrows from a start state.
- Keep at least one outgoing arrow from every state that can step in the model.
- Hide all steps behind an arrow, or none of them, so you do not narrow its condition.
- List the hidden steps in the hand-off.

Above 500 states in the model, draw only the bug paths, or shrink the model to draw all of it. Still check every rule, and give the count of states.

## Hand off

Give the operator the chart and its Mermaid text, and say how to make it again. Add one line per bug with the rule, the operator's sentence for that rule, and the numbered steps of the shortest path. State what the model leaves out, any steps that you hid, and each rule that is not checked.

When the model describes code, replay each bug path against the real code as a test or live repro, one step per action. If a bug does not occur, treat the model as wrong until you prove otherwise.
