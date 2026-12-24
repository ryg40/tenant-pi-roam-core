// What the page says of a worktree in one line.

import type { Words } from "./messages.ts";
import type { Worktree } from "./own.ts";

/** What a worktree has checked out. */
export function nameOf({ bare, branch, head }: Worktree, t: Words): string {
	return bare ? t("bare") : branch || t("detached", head);
}

/** What the list says of a worktree beside its folder. */
export function factsOf({ main, bare, locked, prunable, changed, ahead }: Worktree, t: Words): string {
	const facts = [main && !bare ? t("main") : "", locked === null ? "" : t("locked", locked)];
	if (prunable !== null) facts.push(t("prunable"));
	else if (!bare)
		facts.push(
			changed === null ? t("changedUnknown") : changed === 0 ? t("clean") : t("changed", changed),
			t("ahead", ahead),
		);
	return facts.filter((fact) => fact !== "").join(" · ");
}
