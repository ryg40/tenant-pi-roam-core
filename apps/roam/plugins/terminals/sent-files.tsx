// Pictures and files that a person pastes or drops on a terminal. They go to the terminal's machine the way a file
// attached to a message does (`Files.attach`), and only their paths are typed, quoted and without Enter. What the person
// types meanwhile waits behind the paths. When one doesn't arrive, nothing that waits is typed either: a command that
// waits for a path must not run without it. Files go one paste or drop after the other: others that come meanwhile are
// refused, and what is typed behind them is dropped.

import { Button } from "@earendil-works/elanor-react";
import { type SessionId, withAbortSignal } from "@earendil-works/pi-roam/v1";
import type { MachineId } from "@earendil-works/pi-roam/v1/environments";
import { Files } from "@earendil-works/pi-roam/v1/files";
import { useAction, useHeld, useMessages } from "@earendil-works/pi-roam/v1/web";
import { type RefObject, useCallback, useLayoutEffect, useRef, useState } from "react";
import { messages } from "./messages.ts";
import overlays from "./terminal-overlays.module.css";
import type { InputPlace, TerminalSession } from "./terminal-session.ts";

/** How the last files stand: nothing to tell, the file on its way (`refused`: another came), or the one that isn't sent. */
export type Sent =
	| { readonly kind: "none" }
	| {
			readonly kind: "sending";
			readonly name: string;
			readonly refused: string | undefined;
			readonly cancel: () => void;
	  }
	| { readonly kind: "failed"; readonly name: string };

/** The files on their way: their place, and those of the ones refused meanwhile. */
type Sending = {
	readonly place: InputPlace;
	readonly refused: { readonly name: string; readonly place: InputPlace | undefined }[];
};

const NONE: Sent = { kind: "none" };
const NO_READ = [] as const;

/**
 * Sends files to `machine`, as `workspace`'s, and types their paths into the session of that time, at `place` where one
 * was kept. `machine` is `undefined` for a person who types nothing. `send` keeps its identity.
 */
export function useSentFiles(
	workspace: SessionId,
	machine: MachineId | undefined,
	session: RefObject<TerminalSession | undefined>,
) {
	const [sent, setSent] = useState(NONE);
	const hold = useHeld(Files, machine === undefined ? undefined : { workspace, machine }, NO_READ);
	const held = hold.kind === "ready" ? hold.held : undefined;
	const { overlap } = useAction(held);
	const busy = useRef<Sending>(undefined);

	/** Stores `file` and answers its path as a word of a shell; `undefined`: it isn't there. */
	const store = async (file: File, signal: AbortSignal): Promise<string | undefined> => {
		if (held === undefined) return undefined;
		const attached = await overlap((ctx) => held.plain.attach({ name: file.name }, withAbortSignal(signal, ctx)));
		if (attached.kind === "failed") return undefined;
		const { url, path } = attached.value;
		const word = quotedPath(path);
		if (word === undefined) return undefined;
		const answer = await fetch(url, { method: "PUT", body: file, signal }).catch(() => undefined);
		return answer?.ok === true ? word : undefined;
	};
	const sendAll = async (files: readonly File[], place: InputPlace | undefined) => {
		const { name } = files[0]!;
		const before = busy.current;
		if (before !== undefined && !before.place.dropped.aborted) {
			// Its place stays until the files before it are there: what is typed behind it must not come without it.
			before.refused.push({ name, place });
			setSent((now) => (now.kind === "sending" ? { ...now, refused: name } : now));
			return;
		}
		if (place === undefined) return setSent({ kind: "failed", name });
		const run: Sending = { place, refused: [] };
		busy.current = run;
		let isCancelled = false;
		const cancel = () => {
			isCancelled = true;
			place.drop();
		};
		let words = "";
		let failed: string | undefined;
		for (const file of files) {
			setSent({ kind: "sending", name: file.name, refused: run.refused.at(-1)?.name, cancel });
			const word = await store(file, place.dropped);
			if (word === undefined) {
				failed = file.name;
				break;
			}
			words += `${word} `;
		}
		if (failed !== undefined) place.drop();
		else if (!place.paste(words)) failed = name;
		for (const refused of run.refused) refused.place?.drop();
		// Others are on their way since this place was dropped.
		if (busy.current !== run) return;
		busy.current = undefined;
		const untold = (isCancelled ? undefined : failed) ?? run.refused.at(-1)?.name;
		setSent(untold === undefined ? NONE : { kind: "failed", name: untold });
	};
	const latest = useRef(sendAll);
	useLayoutEffect(() => {
		latest.current = sendAll;
	});
	const send = useCallback(
		(files: readonly File[], place?: InputPlace) => void latest.current(files, place ?? session.current?.reserve()),
		[session],
	);
	return { sent, send, dismiss: () => setSent(NONE) };
}

/**
 * The full `path` as one word of a shell. `undefined` for one with a control character: a line end would run what is
 * typed, and no quote stops that.
 */
function quotedPath(path: string): string | undefined {
	if (/[\p{C}\p{Zl}\p{Zp}]/u.test(path)) return undefined;
	return /^[A-Za-z0-9/._\-+=:@%,]+$/.test(path) ? path : `'${path.replaceAll("'", "'\\''")}'`;
}

/** Tells over the terminal's screen that a file is on its way, or that it didn't arrive. */
export function FilesStrip({ sent, onDone }: { readonly sent: Sent; readonly onDone: () => void }) {
	const { t } = useMessages(messages);
	if (sent.kind === "none") return null;
	const isSending = sent.kind === "sending";
	const words =
		isSending && sent.refused !== undefined
			? t("fileRefused", sent.name, sent.refused)
			: t(isSending ? "fileSending" : "fileFailed", sent.name);
	return (
		<output className={overlays.strip} data-terminal-files={sent.kind}>
			<span className={overlays.stripWords}>{words}</span>
			<Button
				density="compact"
				hierarchy="tertiary"
				onClick={isSending ? sent.cancel : onDone}
				onPointerDown={(event) => event.preventDefault()}
			>
				{t(isSending ? "fileCancel" : "linkClose")}
			</Button>
		</output>
	);
}
