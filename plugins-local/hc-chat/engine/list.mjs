// The mode `list`: each terminal that runs, with its agent, when its chat changed last, its coordinator link, and any
// open question from the local spool. The mode `terminals`: each terminal that hc knows, and whether it can still have
// a chat.
//
// From the chat bridge of a fork of Herdr (Apache-2.0, see LICENSE), changed for Pi Roam.

import { closeSync, constants, fstatSync, lstatSync, openSync, readdirSync, readSync } from "node:fs";
import { homedir } from "node:os";
import { isAbsolute, join } from "node:path";
import { allTerminals } from "./hc.mjs";
import { isObject } from "./lines.mjs";
import { stopPrograms } from "./programs.mjs";
import { digestOf } from "./requests.mjs";
import { sessionTimes } from "./session.mjs";
import { documentSpaces, spaceName } from "./spaces.mjs";
import {
	agentName,
	isCoordinator,
	isEnded,
	isLive,
	roleOf,
	shownState,
	splitAddress,
	takesText,
	targetOf,
} from "./terminals.mjs";
import { oneLine } from "./tool-text.mjs";

/** The whole list takes at most this long: a name that is not there then stays `null`. */
const LIST_MS = 4_000;

/** The times come from the start of their reads within this long, or stay `null`: a slow machine does not hold the list. */
const TIMES_MS = 1_000;

/** Roles of task panes that fall back to `parent` when no `skill.coordinator` label is present. */
const TASK_ROLES = new Set(["researcher", "scout", "worker", "reviewer"]);

/** Bound of the label `skill.coordinator`: one bare address on the terminal's own core. */
const COORDINATOR_LABEL = /^t[1-9][0-9a-z]{0,13}$/;

const SPOOL_FOLDER = [".local", "state", "herdr-app", "chat-requests"];
const REQUEST_FILE = /^(req_[0-9a-f]{32})\.json$/;
const TIME_RE = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})(?:\.(\d{1,6}))?Z$/;
const UTF8 = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true });
// biome-ignore lint/suspicious/noControlCharactersInRegex: exact spool.py control-character check
const BAD_TEXT = /[\x00-\x08\x0b-\x1f\x7f-\x9f\ud800-\udfff]/u;
// biome-ignore lint/suspicious/noControlCharactersInRegex: exact spool.py control-character check
const BAD_WORD = /[\x00-\x1f\x7f-\x9f\ud800-\udfff]/u;
const RECORD_MAX = 16_384;
const RECORDS_MAX = 256;
const FOLDER_FLAGS = constants.O_RDONLY | constants.O_DIRECTORY | constants.O_NOFOLLOW | constants.O_CLOEXEC;
const FILE_FLAGS = constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK | constants.O_CLOEXEC;

/** The document of the mode `list`. Rejects with the reason of `stop` when it aborts. */
export async function listDocument(stop) {
	stop.throwIfAborted();
	const late = AbortSignal.timeout(LIST_MS);
	const signal = AbortSignal.any([late, stop]);
	const ended = aborted(signal);
	const { spaces, done } = documentSpaces(signal);
	try {
		const terminals = (await allTerminals(stop)).filter(isLive);
		const links = coordinatorLinks(terminals);
		const questions = openQuestions(terminals);
		const times = new Map();
		// A read of another machine costs more: only its coordinators get a time.
		const near = terminals.filter(
			(terminal) => splitAddress(terminal.address).machine === null || isCoordinator(terminal),
		);
		const targets = near.map(targetOf).filter((target) => target !== null && target.session !== null);
		const reads = [...Map.groupBy(targets, ({ machine }) => machine).values()].map(async (group) => {
			for (const [address, time] of await sessionTimes(group, TIMES_MS)) times.set(address, time);
		});
		await Promise.race([Promise.all(reads), aborted(AbortSignal.timeout(TIMES_MS)), ended]);
		const known = (await Promise.race([spaces, ended])) ?? new Map();
		stop.throwIfAborted();
		return {
			v: 1,
			terminals: terminals.map((terminal, index) =>
				entryOf(terminal, known, times, links[index], questions.get(terminal.address) ?? null),
			),
		};
	} finally {
		await stopPrograms();
		await Promise.race([done, ended]);
	}
}

/** The document of the mode `terminals`. Rejects with the reason of `stop` when it aborts. */
export async function terminalsDocument(stop) {
	const terminals = await allTerminals(stop);
	return {
		v: 1,
		terminals: terminals.map((terminal) => ({
			address: terminal.address,
			created_ms: terminal.created_ms ?? null,
			ended: isEnded(terminal),
		})),
	};
}

/** Settles with `null` when `signal` aborts. */
const aborted = (signal) =>
	new Promise((resolve) => signal.addEventListener("abort", () => resolve(null), { once: true }));

function entryOf(terminal, spaces, times, coordinator, question) {
	const { status, address } = terminal;
	return {
		address,
		name: terminal.name || null,
		title: terminal.title || null,
		role: roleOf(terminal),
		space: spaceName(terminal, spaces),
		machine: splitAddress(address).machine,
		agent: agentName(terminal),
		takes_text: takesText(terminal),
		state: shownState(terminal),
		kind: status?.kind ?? null,
		updated_at: times.get(address) ?? null,
		...(coordinator === null ? {} : { coordinator }),
		...(question === null ? {} : { question }),
	};
}

/**
 * The coordinator link of each terminal in `terminals`, from the snapshot alone: the live coordinator on the same
 * machine named by `labels["skill.coordinator"]`, else for a task role without that label its `parent`, else `null`.
 * An invalid `skill.coordinator` label yields `null` and does not fall back to `parent`.
 */
function coordinatorLinks(terminals) {
	const coordinators = new Set(terminals.filter((t) => roleOf(t) === "coordinator").map((t) => t.address));
	return terminals.map((terminal) => {
		const role = roleOf(terminal);
		if (role === "coordinator") return null;
		const { machine } = splitAddress(terminal.address);
		const labels = isObject(terminal.labels) ? terminal.labels : {};
		let target;
		if (Object.hasOwn(labels, "skill.coordinator")) {
			const value = labels["skill.coordinator"];
			if (typeof value !== "string" || !COORDINATOR_LABEL.test(value)) return null;
			target = machine !== null ? `${machine}/${value}` : value;
		} else if (TASK_ROLES.has(role) && typeof terminal.parent === "string") {
			target = terminal.parent;
		} else {
			return null;
		}
		if (!coordinators.has(target)) return null;
		return splitAddress(target).machine === machine ? target : null;
	});
}

/**
 * Open unanswered question records from the local request spool for local terminals that are currently blocked on a
 * question with a reported session. Reads the local folder once in Node without starting any child program.
 */
function openQuestions(terminals) {
	const waiting = new Map();
	for (const terminal of terminals) {
		if (splitAddress(terminal.address).machine !== null) continue;
		if (shownState(terminal) !== "blocked" || terminal.status?.kind !== "question") continue;
		const target = targetOf(terminal);
		if (target === null || target.session === null) continue;
		waiting.set(`${target.bare}\0${target.session}`, { address: terminal.address, harness: target.harness });
	}
	if (waiting.size === 0) return new Map();
	const folder = openRequestsFolder();
	if (folder === null) return new Map();
	let names;
	try {
		names = readdirSync(folder);
	} catch {
		return new Map();
	}
	const nowUs = BigInt(Date.now()) * 1000n;
	const byAddress = new Map();
	let readCount = 0;
	for (const fileName of names) {
		const match = REQUEST_FILE.exec(fileName);
		if (match === null) continue;
		if (readCount >= RECORDS_MAX) break;
		readCount += 1;
		const id = match[1];
		const raw = readSpoolObject(folder, fileName);
		if (raw === null) continue;
		const record = cleanQuestionRecord(raw, id, waiting, folder);
		if (record === null) continue;
		const list = byAddress.get(record.address);
		if (list === undefined) byAddress.set(record.address, [record]);
		else list.push(record);
	}
	const result = new Map();
	for (const [address, records] of byAddress) {
		// Newest first, exact spool.py ordering: a closed or expired newer record hides older records of its call.
		records.sort((a, b) =>
			b.createdUs > a.createdUs ? 1 : b.createdUs < a.createdUs ? -1 : b.id > a.id ? 1 : b.id < a.id ? -1 : 0,
		);
		const seenCalls = new Set();
		for (const record of records) {
			if (seenCalls.has(record.toolCallId)) continue;
			seenCalls.add(record.toolCallId);
			if (record.status !== "pending" || record.answered || nowUs >= record.expiresUs) continue;
			const digest = digestOf({ kind: "question", tool_call_id: record.toolCallId, questions: record.questions });
			result.set(address, {
				id: record.id,
				session: record.session,
				digest,
				summary: oneLine(record.questions[0].question),
				questions: record.questions,
				free_text: true,
			});
			break;
		}
	}
	return result;
}

/** Validates the local spool directory without following symlinks and requires user-private permissions. */
function openRequestsFolder() {
	const override = process.env.HERDR_CHAT_REQUESTS_DIR?.trim() ?? "";
	if (override !== "" && (!isAbsolute(override) || override.split("/").includes(".."))) return null;
	const parts = override !== "" ? override.split("/").filter((part) => part !== "" && part !== ".") : SPOOL_FOLDER;
	let current = override !== "" ? "/" : homedir();
	try {
		if (override === "") {
			const homeFd = openSync(current, constants.O_RDONLY | constants.O_DIRECTORY | constants.O_CLOEXEC);
			closeSync(homeFd);
		}
		if (parts.length === 0) {
			const fd = openSync(current, FOLDER_FLAGS);
			try {
				return isPrivate(fstatSync(fd)) ? current : null;
			} finally {
				closeSync(fd);
			}
		}
		for (let i = 0; i < parts.length; i += 1) {
			current = join(current, parts[i]);
			const fd = openSync(current, FOLDER_FLAGS);
			try {
				const info = fstatSync(fd);
				if (!info.isDirectory()) return null;
				if (i === parts.length - 1 && !isPrivate(info)) return null;
			} finally {
				closeSync(fd);
			}
		}
		return current;
	} catch {
		return null;
	}
}

function isPrivate(info) {
	return info.uid === process.getuid?.() && (info.mode & 0o077) === 0;
}

function readSpoolObject(folder, fileName) {
	let fd;
	try {
		fd = openSync(join(folder, fileName), FILE_FLAGS);
		const info = fstatSync(fd);
		if (!info.isFile() || !isPrivate(info) || info.size > RECORD_MAX) return null;
		const buf = Buffer.allocUnsafe(RECORD_MAX + 1);
		let total = 0;
		while (total <= RECORD_MAX) {
			const got = readSync(fd, buf, total, buf.length - total, null);
			if (got === 0) break;
			total += got;
		}
		if (total > RECORD_MAX) return null;
		const text = UTF8.decode(buf.subarray(0, total));
		if (hasDuplicateKey(text)) return null;
		const value = JSON.parse(text);
		return isObject(value) ? value : null;
	} catch {
		return null;
	} finally {
		if (fd !== undefined) closeSync(fd);
	}
}

/** True when any JSON object in `text` contains a duplicate key (matches spool.py's unique pairs hook). */
function hasDuplicateKey(text) {
	const objects = [];
	for (const [token] of text.matchAll(/"(?:[^"\\]|\\.)*"\s*:?|[{}]/g)) {
		if (token === "{") objects.push(new Set());
		else if (token === "}") objects.pop();
		else if (token.endsWith(":")) {
			const keys = objects.at(-1);
			if (keys === undefined) continue;
			const key = JSON.parse(token.slice(0, -1));
			if (keys.has(key)) return true;
			keys.add(key);
		}
	}
	return false;
}

function cleanQuestionRecord(raw, id, waiting, folder) {
	if (
		raw.v !== 1 ||
		raw.type !== "request.open" ||
		raw.kind !== "question" ||
		(raw.status !== "pending" && raw.status !== "closed") ||
		raw.id !== id ||
		typeof raw.terminal !== "string" ||
		typeof raw.session !== "string"
	) {
		return null;
	}
	const wanted = waiting.get(`${raw.terminal}\0${raw.session}`);
	if (wanted === undefined || raw.agent !== wanted.harness.kind) return null;
	const createdUs = spoolTime(raw.created_at);
	const expiresUs = spoolTime(raw.expires_at);
	if (createdUs === null || expiresUs === null) return null;
	const call = raw.tool_call_id;
	if (!isSpoolText(call, 1024, BAD_WORD)) return null;
	if (!wanted.harness.isQuestionId(id, raw)) return null;
	const questions = cleanSpoolQuestions(raw.questions);
	if (questions === null) return null;
	const answered =
		lstatSync(join(folder, `${id}.answer.json`), { throwIfNoEntry: false }) !== undefined ||
		lstatSync(join(folder, `${id}.receipt.json`), { throwIfNoEntry: false }) !== undefined;
	return {
		address: wanted.address,
		id,
		session: raw.session,
		status: raw.status,
		toolCallId: call,
		createdUs,
		expiresUs,
		questions,
		answered,
	};
}

function cleanSpoolQuestions(list) {
	if (!Array.isArray(list) || list.length < 1 || list.length > 4) return null;
	const out = [];
	for (const each of list) {
		if (!isObject(each) || !Array.isArray(each.options) || each.options.length < 1 || each.options.length > 4) {
			return null;
		}
		if (
			!isSpoolText(each.question, 2000, BAD_TEXT) ||
			(each.header !== undefined && each.header !== null && !isSpoolText(each.header, 128, BAD_TEXT)) ||
			typeof each.multi_select !== "boolean"
		) {
			return null;
		}
		const options = [];
		const labels = new Set();
		for (const option of each.options) {
			if (
				!isObject(option) ||
				!isSpoolText(option.label, 256, BAD_TEXT) ||
				(option.description !== undefined &&
					option.description !== null &&
					!isSpoolText(option.description, 1000, BAD_TEXT)) ||
				labels.has(option.label)
			) {
				return null;
			}
			labels.add(option.label);
			options.push({ label: option.label, description: option.description ?? null });
		}
		if (out.some((other) => other.question === each.question)) return null;
		out.push({ question: each.question, header: each.header ?? null, multi_select: each.multi_select, options });
	}
	return out;
}

function spoolTime(value) {
	if (typeof value !== "string") return null;
	const match = TIME_RE.exec(value);
	if (match === null) return null;
	const year = Number(match[1]);
	const month = Number(match[2]);
	const day = Number(match[3]);
	const hour = Number(match[4]);
	const minute = Number(match[5]);
	const second = Number(match[6]);
	if (month < 1 || month > 12 || day < 1 || day > 31 || hour > 23 || minute > 59 || second > 59) return null;
	const ms = Date.UTC(year, month - 1, day, hour, minute, second);
	const check = new Date(ms);
	if (check.getUTCFullYear() !== year || check.getUTCMonth() !== month - 1 || check.getUTCDate() !== day) {
		return null;
	}
	const micros = BigInt((match[7] ?? "").padEnd(6, "0"));
	return BigInt(ms) * 1000n + micros;
}

function isSpoolText(value, limit, bad) {
	return (
		typeof value === "string" &&
		value.length <= 2 * limit &&
		!bad.test(value) &&
		value.replaceAll("\ufeff", "").trim() !== "" &&
		[...value].length <= limit
	);
}
