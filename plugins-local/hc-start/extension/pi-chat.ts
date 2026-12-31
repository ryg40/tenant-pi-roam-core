// An extension of Pi, loaded by the Pi in the terminal and not by Pi Roam: the plugin gives it to each Pi that it starts
// (`pi.ts`), and a shared file names it for the others (`pi-extension.ts`). It names the session of its Pi to hc, so a
// chat page can read and write there, and publishes the questions.
//
// From the extension of the chat pane of a fork of Herdr (Apache-2.0, see LICENSE), changed for Pi Roam. Both can run in
// one Pi (README, "The chat of an agent").

import { publishQuestions } from "./questions.ts";

/** What this extension uses of the extension API of Pi. */
export type Pi = {
	on(
		event: "session_start" | "agent_start" | "session_shutdown",
		handler: (event: unknown, ctx: SessionContext) => void,
	): void;
	readonly events: {
		on(channel: string, handler: (data: unknown) => void): unknown;
		emit(channel: string, data: unknown): void;
	};
};

/** What this extension uses of the context of a session. */
export type SessionContext = {
	/** `tui` while a person can type into the Pi. */
	readonly mode: string;
	readonly sessionManager: { getSessionId(): string; getSessionFile(): string | undefined };
};

/** Starts the extension; outside a terminal of hc it does nothing. */
export default function piChat(pi: Pi): void {
	const terminal = process.env.HC_TERMINAL_ID;
	if (!terminal) return;
	const nameSession = (_event: unknown, { mode, sessionManager }: SessionContext) => {
		if (mode !== "tui") return;
		const path = sessionManager.getSessionFile();
		// Without a file (`--no-session`) there is no chat to read.
		if (path === undefined) return clear();
		const session = base64(sessionManager.getSessionId());
		report("pi-process", `state=idle:app=pi:title=${session}:msg=${base64(`${process.pid}`)}`);
		report("desktop-chat", `state=idle:app=pi:title=${session}:msg=${base64(path)}`);
	};
	pi.on("session_start", nameSession);
	// Again: hc drops the records when Pi clears its status, as for an external editor (Ctrl+G) or after Ctrl+Z.
	pi.on("agent_start", nameSession);
	pi.on("session_shutdown", (_event, { mode }) => {
		// Without a screen (`pi -p`) the output is for a program.
		if (mode === "tui") clear();
	});
	publishQuestions(pi, terminal);
}

function clear(): void {
	report("pi-process", "state=clear");
	report("desktop-chat", "state=clear");
}

/**
 * Writes the record `id` of the terminal: a child record of the status protocol (OSC 7501), so the status that Pi reports
 * itself stays. `desktop-chat` names the session and its file; the Herdr app writes the same text under the same name, and
 * hc keeps one record for a name. `pi-process` names the session and the process, so a reader knows which Pi wrote it.
 */
function report(id: "desktop-chat" | "pi-process", fields: string): void {
	process.stdout.write(`\x1b]7501;id=${id}:${fields}\x1b\\`);
}

const base64 = (text: string) => Buffer.from(text, "utf8").toString("base64");
