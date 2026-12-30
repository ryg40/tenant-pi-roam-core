// What an answer of the chat does to the view of the board. It counts only in the browser that asked, one time, and the
// view before it stays there until the next question: "Back to the view before" brings exactly that one.

import { useEffect, useState } from "react";
import { type BoardViewPrefs, prefsIn, withView } from "./filter.ts";
import type { Part, Question, ViewChange } from "./own-chat.ts";

/** What this browser knows of the last question that it asked on a board. */
type Memory = {
	readonly id: string;
	/** The view before the answer changed it; `null`: the answer changed nothing yet, or the person went back. */
	readonly before: BoardViewPrefs | null;
	/** Whether the answer came: it changes the view one time by itself. */
	readonly isTold: boolean;
};

const keyOf = (board: string) => `tenant.jira-board:chat:${board}`;

function memoryOf(board: string): Memory | null {
	try {
		const value: unknown = JSON.parse(window.localStorage.getItem(keyOf(board)) ?? "null");
		// Trust boundary: what this browser kept is data from outside.
		if (typeof value !== "object" || value === null) return null;
		const { id, before, isTold } = value as Record<string, unknown>;
		if (typeof id !== "string") return null;
		return { id, before: before === null || before === undefined ? null : prefsIn(before), isTold: isTold === true };
	} catch {
		return null;
	}
}

function keep(board: string, memory: Memory): void {
	try {
		window.localStorage.setItem(keyOf(board), JSON.stringify(memory));
	} catch {
		// Without a store of the browser it is known until the next reload.
	}
}

/** The view of one board as the chat changes it. */
export type ChatView = {
	/** Whether the answer changes the view. */
	readonly isThere: boolean;
	/** Whether the board shows the view of the answer; then `turn` goes back to the one before, else it shows it. */
	readonly isOn: boolean;
	readonly turn: () => void;
	/** Tells that this browser asks the question `id` now. */
	readonly asked: (id: string) => void;
};

/** Lets the answer of `last` change the view of `board`. */
export function useChatView(
	board: string,
	last: Question | null,
	prefs: BoardViewPrefs,
	setPrefs: (next: BoardViewPrefs) => void,
): ChatView {
	const [memory, setMemory] = useState(() => memoryOf(board));
	const parts: readonly Part[] = last?.state.kind === "done" ? last.state.answer.parts : [];
	const change = parts.find((part) => part.kind === "view")?.view;
	const isMine = last !== null && memory?.id === last.id;
	const set = (next: Memory) => {
		keep(board, next);
		setMemory(next);
	};
	const show = (id: string, view: ViewChange) => {
		set({ id, before: prefs, isTold: true });
		setPrefs(withView(prefs, view));
	};
	const isNew = isMine && change !== undefined && !memory.isTold;
	// biome-ignore lint/correctness/useExhaustiveDependencies: one time for each answer, with the view of that moment.
	useEffect(() => {
		if (isNew) show(last.id, change);
	}, [isNew]);
	const before = isMine ? memory.before : null;
	return {
		isThere: change !== undefined,
		isOn: before !== null,
		turn: () => {
			if (last === null || change === undefined) return;
			if (before === null) return show(last.id, change);
			setPrefs(before);
			set({ id: last.id, before: null, isTold: true });
		},
		asked: (id) => set({ id, before: null, isTold: false }),
	};
}
