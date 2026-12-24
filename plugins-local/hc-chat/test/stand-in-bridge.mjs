// A stand-in of the chat engine: one agent `t1` with a short chat, which accepts each command. The other chats show their
// matter only after the first snapshot is live: `unreadable` cannot be read any more, `guess` is a guess whose file
// starts again, and `asks` has a permission request that another one with the same name replaces. `dies` ends at a
// command without an answer, and `slow` answers one after 1.5 seconds. `killed` starts a program that does not end with it,
// writes its process ID into the file `left`, and dies as by the kernel. It writes the start and the end of each of its streams into the file `streams` beside it,
// and whatever comes on its standard input into the file `input`.

import { spawn } from "node:child_process";
import { appendFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const [mode, address] = process.argv.slice(2);
const say = (value) => process.stdout.write(`${JSON.stringify(value)}\n`);

if (mode === "list") {
	const terminal = { address: "t1", name: "worker-1", space: "demo", agent: "pi", state: "working" };
	say({ v: 1, terminals: [terminal, { address: "t2", agent: null }] });
} else if (mode === "stream") {
	const note = (word) => appendFileSync(join(here, "streams"), `${word} ${process.pid}\n`);
	const end = () => {
		note("end");
		process.exit(0);
	};
	note("start");
	process.on("SIGTERM", end);
	process.stdin.setEncoding("utf8").on("data", (data) => {
		appendFileSync(join(here, "input"), data);
		if (address === "dies") process.exit(1);
		for (const line of data.trim().split("\n")) {
			const { id, type } = JSON.parse(line);
			const accept = () => say({ type: "command.result", id, command: type, result: "accepted", reason: null });
			if (address === "slow") setTimeout(accept, 1500);
			else accept();
		}
	});
	process.stdin.on("end", end);
	const session = address === "guess" ? null : "s1";
	const reason = address === "guess" ? "guessed" : null;
	const chat = (text) => {
		say({ type: "session.snapshot", session, state: "working", kind: null, turns_total: 1, turns_sent: 1 });
		say({ type: "turn.start", turn: 1, at: 1000, user: { text, from: "owner" }, notice: null });
		say({ type: "message", turn: 1, item: "a", role: "assistant", text: "Hi", at: 2000 });
		if (address === "asks") ask("make test");
		say({ type: "session.ready", session });
	};
	const ask = (arg) =>
		say({
			type: "request.open",
			id: "r1",
			session,
			kind: "permission",
			method: "hook",
			summary: "Permission requested for Bash",
			tool: "Bash",
			arg,
			arg_truncated: false,
			questions: [],
			respond: { decisions: ["accept", "decline"], free_text: false },
		});
	say({ type: "hello", v: 1, address, agent: "pi", can_send: reason === null, read_only_reason: reason });
	chat("Hello");
	if (address === "killed") {
		const { pid } = spawn("sleep", ["60"], { stdio: "ignore" });
		appendFileSync(join(here, "left"), `${pid}\n`);
		process.kill(process.pid, "SIGKILL");
	}
	setTimeout(() => {
		if (address === "unreadable") {
			say({ type: "error", code: "read_failed", text: "", fatal: false });
			// The state comes from the terminal, also while the chat cannot be read.
			say({ type: "session.state", state: "done", kind: null, msg: null, core_turn: 2 });
		} else if (address === "guess") {
			say({ type: "session.changed", session });
			chat("Hello again");
		} else if (address === "asks") ask("make release");
	}, 300);
}
