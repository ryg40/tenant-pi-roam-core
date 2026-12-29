// Only the live terminal names the earlier chats. A handoff can remove the old terminal at once.
import { BridgeError } from "./output.mjs";
import { isVerified, SessionReader } from "./session.mjs";
import { followTerminal, SESSION_RECORD, splitAddress, targetOf } from "./terminals.mjs";
import { Thread } from "./thread.mjs";
import { SHOWN_TURNS } from "./transcript.mjs";

/** The kit's label, newest first. A malformed chain is no history, not a partial one. */
export function predecessors({ labels }) {
	const label = labels?.["skill.before"];
	if (typeof label !== "string" || !label) return [];
	try {
		const chain = JSON.parse(label);
		return Array.isArray(chain) && chain.length <= 20 && chain.every(isEntry) ? chain : [];
	} catch {
		return [];
	}
}

function isEntry(entry) {
	return (
		Number.isSafeInteger(entry?.until_ms) &&
		["address", "name", "app", "session", "file"].every((key) => typeof entry[key] === "string")
	);
}

/** Read one entry, only for the same start of the live terminal. No commands or reads on another machine. */
export async function history(address, created, index, output, signal) {
	for await (const live of followTerminal(address, signal)) {
		if (String(live.created_ms) !== created) break;
		const chain = predecessors(live);
		const previous = chain[index];
		if (!previous) break;
		const next = chain[index - 1] ?? live;
		const local = splitAddress(address).machine === null;
		const turns = local ? await readPrevious(address, previous, signal) : null;
		if (turns !== null) {
			const thread = new Thread(output);
			for (let i = 0; i < turns.length; i += SHOWN_TURNS) {
				thread.write(turns.slice(i, i + SHOWN_TURNS), () => true);
			}
		}
		return output.write("handoff", {
			from: previous.name || previous.address,
			to: next.name || next.title || next.address,
			at: previous.until_ms,
			more: local && index + 1 < chain.length,
			file: !local ? "remote" : turns === null ? "missing" : "read",
		});
	}
	output.write("history.end", {});
}

/** Reuse the checks of the live desktop-chat record, including the session ID, folder and header. Never guess. */
async function readPrevious(address, { session, file, app }, signal) {
	const record = { app, title: session, msg: file };
	const target = targetOf({ address, status: record, records: { [SESSION_RECORD]: record } });
	if (!target?.session) return null;
	const reader = new SessionReader(target.harness, Infinity);
	for (;;) {
		signal.throwIfAborted();
		const part = await reader.read(target, true);
		if (part.retry) throw new BridgeError("read_failed", "The session file cannot be read now.");
		if (!isVerified(part)) return null;
		if (!reader.take(part).more) return reader.turns;
	}
}
