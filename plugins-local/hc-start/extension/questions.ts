// The questions of the tool `ask_user_question` (npm package `@juicesharp/rpiv-ask-user-question`): each one becomes a
// record in the folder of the requests, and the first answer file there goes to the tool.
//
// From the extension of the chat pane of a fork of Herdr (Apache-2.0, see LICENSE), changed for Pi Roam.

import { randomBytes } from "node:crypto";
import type { Pi } from "./pi-chat.ts";
import { exists, openFolder, prune, readObject, records, replace, writeNew } from "./request-folder.ts";

/** The events of the package, by its public contract (`events.ts` there). */
const PROMPT = "rpiv:ask-user:prompt";
const BLOCKED = "rpiv:ask-user:blocked";
const ANSWER = "rpiv:ask-user:answer";
const RESULT = "rpiv:ask-user:answer-result";

type Prompt = {
	readonly toolCallId: string;
	readonly questions: readonly {
		readonly question: string;
		readonly header: string;
		readonly multiSelect: boolean;
		readonly options: readonly { readonly label: string; readonly description: string }[];
	}[];
};

/** What the package says to an answer. */
type Verdict = { readonly ok: boolean; readonly code?: string; readonly requestId?: string };

/** The record of one question call, as the chat pages read it. */
type Request = {
	readonly v: 1;
	readonly type: "request.open";
	readonly id: string;
	readonly session: string;
	readonly terminal: string;
	readonly kind: "question";
	readonly agent: "pi";
	readonly status: "pending" | "closed";
	readonly tool_call_id: string;
	readonly questions: readonly {
		readonly question: string;
		readonly header: string | null;
		readonly multi_select: boolean;
		readonly options: readonly { readonly label: string; readonly description: string | null }[];
	}[];
	readonly created_at: string;
	readonly expires_at: string;
};

/** A question that waits: `renewed` is when its record was written last. */
type Open = { request: Request; renewed: number; readonly timer: NodeJS.Timeout };

/** How often the folder is looked at for an answer. A chat page waits 2 seconds for the receipt. */
const POLL_MS = 250;

/** How long a record counts, so that one of a Pi that was killed goes away, and how often a live Pi writes it again. */
const LEASE_MS = 20_000;
const RENEW_MS = 5_000;

/**
 * Publishes the questions of `pi`, which runs in `terminal`. A question without a record, whatever the reason, stays as it
 * is in the terminal.
 */
export function publishQuestions(pi: Pi, terminal: string): void {
	let session: string | undefined;
	/** By the ID of the call. */
	const open = new Map<string, Open>();
	/** The calls that have no record yet, each with its newest words. */
	const waiting = new Map<string, Prompt>();

	const publish = ({ toolCallId, questions }: Prompt) => {
		if (session === undefined) return;
		const folder = openFolder();
		prune(folder);
		// Another extension in this Pi, such as the one of the Herdr app, has published it: then that one answers it.
		if (isPublished(folder, terminal, session, toolCallId)) return;
		const now = Date.now();
		const request: Request = {
			v: 1,
			type: "request.open",
			id: `req_${randomBytes(16).toString("hex")}`,
			session,
			terminal,
			kind: "question",
			agent: "pi",
			status: "pending",
			tool_call_id: toolCallId,
			questions: questions.map(({ question, header, multiSelect, options }) => ({
				question,
				header: textOrNull(header),
				multi_select: multiSelect,
				options: options.map(({ label, description }) => ({ label, description: textOrNull(description) })),
			})),
			created_at: timeOf(now),
			expires_at: timeOf(now + LEASE_MS),
		};
		writeNew(folder, request.id, "", request);
		const timer = setInterval(() => orForget(toolCallId, look), POLL_MS);
		timer.unref();
		open.set(toolCallId, { request, renewed: now, timer });
	};

	/** Runs `step` for an open question. After a failure its record gets no more writes, and expires. */
	const orForget = (call: string, step: (call: string, entry: Open, folder: string) => void) => {
		const entry = open.get(call);
		if (entry === undefined) return;
		try {
			step(call, entry, openFolder());
		} catch {
			forget(call, entry);
		}
	};

	const forget = (call: string, { timer }: Open) => {
		clearInterval(timer);
		open.delete(call);
	};

	const look = (call: string, entry: Open, folder: string) => {
		const { request } = entry;
		const now = Date.now();
		if (isOver(request)) close(call, entry, folder);
		else if (exists(folder, request.id, ".receipt")) forget(call, entry);
		else if (exists(folder, request.id, ".answer")) take(call, entry, folder);
		else if (now - entry.renewed >= RENEW_MS) {
			entry.request = { ...request, expires_at: timeOf(now + LEASE_MS) };
			entry.renewed = now;
			replace(folder, request.id, entry.request);
		}
	};

	/** Gives the answer file to the tool, one time, and the verdict of the tool to the page. */
	const take = (call: string, entry: Open, folder: string) => {
		const { request } = entry;
		const answers = answersIn(readObject(folder, request.id, ".answer"), request);
		// Once more: a slow disk can hold the read.
		if (isOver(request)) return close(call, entry, folder);
		// First: the tool ends the question while it takes the answer.
		forget(call, entry);
		const verdict =
			answers === undefined
				? { ok: false, code: "invalid_payload" }
				: verdictOn({ toolCallId: call, answers }, request.id);
		// Without a verdict there is no receipt, and the page says that it does not know.
		if (verdict !== undefined) receipt(folder, request, verdict.ok ? null : (verdict.code ?? "invalid_payload"));
		end(folder, request);
	};

	/** The verdict of the tool, which comes inside the `emit` of an answer. */
	let heard: Verdict | undefined;
	pi.events.on(RESULT, (verdict) => {
		heard = verdict as Verdict;
	});
	const verdictOn = (answer: object, requestId: string): Verdict | undefined => {
		heard = undefined;
		pi.events.emit(ANSWER, { ...answer, requestId });
		const verdict = heard as Verdict | undefined;
		return verdict?.requestId === requestId ? verdict : undefined;
	};

	/** The question is over: an answer file that nobody read comes too late. */
	const close = (call: string, entry: Open, folder: string) => {
		forget(call, entry);
		if (exists(folder, entry.request.id, ".answer")) receipt(folder, entry.request, "not_found");
		end(folder, entry.request);
	};
	const closeAll = () => {
		waiting.clear();
		for (const call of [...open.keys()]) orForget(call, close);
	};

	pi.on("session_start", (_event, { mode, sessionManager }) => {
		// A start can come without the end of the session before.
		closeAll();
		process.off("exit", closeAll);
		// Without a file (`--no-session`) there is no chat, and the person wants nothing on the disk.
		const hasChat = mode === "tui" && sessionManager.getSessionFile() !== undefined;
		session = hasChat ? sessionManager.getSessionId() : undefined;
		// A Pi whose terminal was closed ends without `session_shutdown`.
		process.on("exit", closeAll);
	});
	pi.on("session_shutdown", () => {
		closeAll();
		session = undefined;
		process.off("exit", closeAll);
	});
	pi.events.on(PROMPT, (event) => {
		const prompt = event as Prompt;
		// The call can ask anew: an answer to its old words must not reach the new ones.
		orForget(prompt.toolCallId, close);
		waiting.set(prompt.toolCallId, prompt);
		// After each other listener of this event, whichever extension Pi loaded first.
		queueMicrotask(() => {
			// Newer words, the end of the question or another session came first.
			if (waiting.get(prompt.toolCallId) !== prompt) return;
			waiting.delete(prompt.toolCallId);
			try {
				publish(prompt);
			} catch {
				// No safe folder, a full disk, or a record that cannot be read: the question stays in the terminal.
			}
		});
	});
	pi.events.on(BLOCKED, (event) => {
		const { active, toolCallId } = event as { readonly active: boolean; readonly toolCallId: string };
		if (active) return;
		waiting.delete(toolCallId);
		orForget(toolCallId, close);
	});
}

/** Whether the record counts no more, as in a Pi that was stopped for too long: nobody may answer it then. */
const isOver = ({ expires_at }: Request) => Date.now() >= Date.parse(expires_at);

/** Whether the folder has a record for this call that still counts. */
function isPublished(folder: string, terminal: string, session: string, call: string): boolean {
	return records(folder).some(
		(record) =>
			record.status === "pending" &&
			record.terminal === terminal &&
			record.session === session &&
			record.tool_call_id === call &&
			Date.parse(`${record.expires_at}`) > Date.now(),
	);
}

/** The answer as the page reads it: `code` is `null` when the tool took it, else its word for the refusal. */
function receipt(folder: string, { id, session, terminal }: Request, code: string | null): void {
	writeNew(folder, id, ".receipt", { v: 1, id, session, terminal, decision: "accept", applied: code === null, code });
}

function end(folder: string, request: Request): void {
	replace(folder, request.id, { ...request, status: "closed", closed_at: timeOf(Date.now()) });
}

/**
 * The answers of an answer file in the form of the tool, or `undefined` when the file is not one for `request`. The tool
 * checks the answers themselves, all or nothing: a label that is not there becomes the index -1, which it refuses.
 */
function answersIn(
	file: Readonly<Record<string, unknown>> | undefined,
	request: Request,
): readonly object[] | undefined {
	const { id, session, terminal, questions } = request;
	const isOurs = file?.id === id && file.session === session && file.terminal === terminal;
	if (!isOurs || file.v !== 1 || file.decision !== "accept" || !Array.isArray(file.answers)) return undefined;
	const answers = file.answers.map((answer) => {
		const { question_index: index, selected, custom_text: text } = answer ?? {};
		const labels = questions[index]?.options.map(({ label }) => label);
		if (labels === undefined || !Array.isArray(selected)) return undefined;
		const optionIndexes = selected.map((label) => labels.indexOf(label));
		return { questionIndex: index, optionIndexes, ...(text == null ? {} : { text }) };
	});
	return answers.includes(undefined) ? undefined : (answers as object[]);
}

const timeOf = (ms: number) => new Date(ms).toISOString();

/** The readers of a record take no blank text. */
const textOrNull = (text: string) => (text.trim() === "" ? null : text);
