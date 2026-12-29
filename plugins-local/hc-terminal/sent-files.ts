// Files that a person pastes or drops on a terminal. The bytes go to the machine of the terminal, and only their paths
// are typed, quoted and without Enter. What the person types meanwhile comes behind them. When the paths cannot be typed,
// or not all of them, nothing behind them is typed either: a command that waits for a path must not run without it.

import { withAbortSignal } from "@earendil-works/pi-roam/v1";
import { type PlainAccess, useAction } from "@earendil-works/pi-roam/v1/web";
import { type RefObject, useEffect, useRef, useState } from "react";
import { quotedPath } from "./file-name.ts";
import { FILE_MAX, type HcTerminals, type NotPut, type Put } from "./own.ts";
import type { TerminalSession, UnderWay } from "./terminal-session.ts";

/** The most files of one paste or drop. */
export const FILES_MAX = 10;

/** Why files did not come. */
export type NotSent = NotPut | "folder" | "many" | "large" | "empty" | "offline" | "lost" | "cancelled";

/** How the last files stand. `untyped`: stored, but the terminal takes no input now. */
export type Sent =
	| { readonly kind: "none" }
	| { readonly kind: "sending"; readonly at: number; readonly of: number }
	| { readonly kind: "typed"; readonly count: number }
	| { readonly kind: "untyped"; readonly words: string }
	/** The files of a drop are typed, but not its folder. */
	| { readonly kind: "folder-left" }
	| { readonly kind: "not"; readonly why: NotSent; readonly name: string };

/** How long one file may take from the page to its place. */
const SEND_MS = 2 * 60_000;

/** How long the page tells that the paths are typed. */
const TOLD_MS = 4_000;

/** The files for the terminal at `address`: `send` stores them and types their paths into the session of that time. */
export function useSentFiles(
	address: string,
	terminals: PlainAccess<typeof HcTerminals>,
	session: RefObject<TerminalSession | undefined>,
) {
	const [sent, setSent] = useState<Sent>({ kind: "none" });
	const { overlap } = useAction(terminals);
	/** The files on their way: their place, and whether others came meanwhile, which are not sent. */
	const busy = useRef<{ readonly into: UnderWay; hasMissed: boolean }>(undefined);
	const [missed, setMissed] = useState(false);
	useEffect(() => {
		if (sent.kind !== "typed") return;
		const timer = setTimeout(() => setSent({ kind: "none" }), TOLD_MS);
		return () => clearTimeout(timer);
	}, [sent]);

	/** The path of `file` on the machine of the terminal, or why it has none. */
	const store = async (file: File, cancelled: AbortSignal): Promise<Put | typeof LOST> => {
		const place = await overlap((ctx) =>
			terminals.place({ address, name: file.name }, withAbortSignal(cancelled, ctx)),
		);
		if (place.kind === "failed" || cancelled.aborted) return LOST;
		const signal = AbortSignal.any([cancelled, AbortSignal.timeout(SEND_MS)]);
		const request = { method: "PUT", body: file, signal };
		const answer = await fetch(place.value.url, request).catch(() => undefined);
		if (answer?.ok !== true) return LOST;
		return (await answer.json().catch(() => LOST)) as Put;
	};
	/** Files that are not sent: what the person types from now on waits for them, and is lost with them. */
	const miss = (run: { hasMissed: boolean }) => {
		session.current?.reserve();
		run.hasMissed = true;
		setMissed(true);
	};
	/** The files on their way. Cancelled ones stop by themselves, and tell nothing once the person went on. */
	const running = () => {
		if (busy.current?.into.cancelled.aborted) busy.current = undefined;
		return busy.current;
	};
	/** `reserved`: where the paths go when the person pasted the file before it was read. */
	const send = async (files: readonly File[], reserved?: UnderWay, hasFolder = false) => {
		// One after another: the paths of a second drop would come between those of the first.
		const before = running();
		if (before !== undefined) return miss(before);
		setMissed(false);
		const own = session.current;
		const into = reserved ?? own?.reserve();
		if (own === undefined || into === undefined) return setSent({ kind: "not", why: "offline", name: "" });
		const wrong = wrongIn(files);
		if (wrong !== undefined) {
			into.typePart("");
			return setSent(wrong);
		}
		const run = { into, hasMissed: false };
		busy.current = run;
		try {
			const words: string[] = [];
			let failed: NotSent | undefined;
			let name = "";
			for (const [index, file] of files.entries()) {
				setSent({ kind: "sending", at: index + 1, of: files.length });
				const put = await store(file, into.cancelled);
				const word = put.kind === "put" ? quotedPath(put.path) : undefined;
				if (word !== undefined) words.push(word);
				if (into.cancelled.aborted) failed = "cancelled";
				else if (word === undefined) failed = put.kind === "not" ? put.why : "refused";
				if (failed === undefined) continue;
				name = file.name;
				break;
			}
			const text = words.map((word) => `${word} `).join("");
			const isTyped = failed === undefined ? into.type(text) : into.typePart(text);
			// Once cancelled, what waited for the missed files is gone, and the person may have chosen the terminal again.
			if (run.hasMissed && !into.cancelled.aborted) own.inputLost();
			// The person went on: other files, or the notice is closed.
			if (busy.current !== run) return;
			if (!isTyped && words.length > 0) setSent({ kind: "untyped", words: words.join(" ") });
			else if (failed !== undefined) setSent({ kind: "not", why: failed, name });
			else setSent(hasFolder ? { kind: "folder-left" } : { kind: "typed", count: words.length });
		} finally {
			if (busy.current === run) busy.current = undefined;
		}
	};
	return {
		sent,
		missed,
		send: (files: readonly File[], reserved?: UnderWay) => void send(files, reserved),
		/** Files of a drop with a folder, which a browser cannot send: the rest goes, and the strip tells it. */
		sendWithoutFolder: (files: readonly File[]) => void send(files, undefined, true),
		refuse: (why: NotSent) => {
			const before = running();
			if (before !== undefined) return miss(before);
			session.current?.inputLost();
			setSent({ kind: "not", why, name: "" });
		},
		dismiss: () => {
			setMissed(false);
			if (running() === undefined) setSent({ kind: "none" });
		},
	};
}

const LOST = { kind: "not", why: "lost" } as const;

/** What is wrong with `files` before any of them goes. */
function wrongIn(files: readonly File[]): Sent | undefined {
	if (files.length > FILES_MAX) return { kind: "not", why: "many", name: "" };
	const large = files.find((file) => file.size > FILE_MAX);
	if (large !== undefined) return { kind: "not", why: "large", name: large.name };
	const empty = files.find((file) => file.size === 0);
	return empty === undefined ? undefined : { kind: "not", why: "empty", name: empty.name };
}

/** The files of a paste. Text goes first, except the names that a file manager adds to copied files. */
export function pastedFiles(data: DataTransfer): readonly File[] {
	if (data.files.length === 0) return [];
	const files = [...data.files];
	const lines = data
		.getData("text/plain")
		.split(/\r?\n/)
		.filter((line) => line.trim() !== "");
	return lines.every((line) => files.some(({ name }) => line === name || line.endsWith(`/${name}`))) ? files : [];
}
