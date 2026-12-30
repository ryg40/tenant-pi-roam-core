// Stands in for `hc` in the tests of the engine: `stand-in-hc.mjs <state file> <arguments of hc>`. The state file holds
// `{ terminals, drafts }`: the terminals in the form of the core, and by address the text that a person typed and did not
// send, with its last key time. `screen` there is the whole text of the screen; a read waits while it is empty. Each
// typing attempt is a line of `<state file>.typed`.

import { appendFileSync, existsSync, readFileSync, renameSync, rmSync, watchFile, writeFileSync } from "node:fs";

const [stateFile, command, ...args] = process.argv.slice(2);
const state = () => JSON.parse(readFileSync(stateFile, "utf8"));
const print = (value) => process.stdout.write(`${JSON.stringify(value)}\n`);
const fail = (kind, code) => {
	print({ error: { kind, message: kind } });
	process.exit(code);
};
const target = () => args[args.indexOf("--") + 1 || args.length - 1];

const list = `${stateFile}.model-list`;
const refreshing = `${list}.refreshing`;

switch (command) {
	case "events": {
		let seq = 1;
		print({ seq, terminals: state().terminals });
		watchFile(stateFile, { interval: 20 }, () => {
			seq += 1;
			print({ method: "missed", params: { seq, terminals: state().terminals } });
		});
		break;
	}
	case "get": {
		const terminal = state().terminals.find(({ address }) => address === target());
		if (terminal === undefined) fail("not_found", 3);
		print(terminal);
		break;
	}
	case "connect":
		process.stdin.once("data", () => {
			const unnamed = { id: "unnamed", name: "", folder: "/work/commandr" };
			print({ id: 1, result: { value: { spaces: [{ id: "s1", name: "Garden" }, unnamed] } } });
		});
		break;
	case "read": {
		while (state().screen === "") await new Promise((resolve) => setTimeout(resolve, 20));
		const { drafts, prompt = "", screen, terminals } = state();
		const line = prompt + (drafts?.[target()]?.text ?? "");
		const rule = "─".repeat(80);
		const { app, state: its } = terminals.find(({ address }) => address === target())?.status ?? {};
		// The usual editor of Pi writes its status into the upper border.
		const upper = app === "pi" && its === "working" ? "── ⠋ Working ".padEnd(80, "─") : rule;
		const input = existsSync(list) ? readFileSync(list, "utf8") : line;
		print({ how: "screen", complete: true, text: screen ?? `${upper}\n${input}\n${rule}` });
		// The first read after a miss still sees the empty editor.
		if (existsSync(refreshing)) renameSync(refreshing, list);
		break;
	}
	case "send":
	case "keys":
	case "interrupt": {
		const { mismatch, drafts, terminals } = state();
		if (mismatch) fail("status_mismatch", 10);
		const draft = drafts?.[target()];
		if (draft && command === "send") {
			const wait = draft.lastKey + 60_000 - Date.now();
			if (wait > 0) await new Promise((resolve) => setTimeout(resolve, wait));
		}
		appendFileSync(`${stateFile}.typed`, `${JSON.stringify([command, ...args])}\n`);
		const text = args.at(-1);
		if (command === "keys" && text === "esc") {
			if (readFileSync(list, "utf8").startsWith("> test/stuck\n")) fail("status_mismatch", 10);
			rmSync(list);
		}
		if (command === "send" && text.startsWith("/model ")) {
			if (text === "/model test/second") {
				const file = terminals.find(({ address }) => address === target()).records["desktop-chat"].msg;
				appendFileSync(file, '{"type":"model_change","provider":"test","modelId":"second"}\n');
			} else {
				writeFileSync(
					text === "/model test/late" ? refreshing : list,
					`> ${text.slice(7)}\nNo matching models\nEnter to select · Ctrl+S to set as default · Escape to cancel`,
				);
			}
		}
		const started = !existsSync(list) && !text.startsWith("/model ");
		print(command === "interrupt" ? { key: "escape", outcome: "stopped" } : { turn: 1, started });
		break;
	}
	default:
		fail("usage", 2);
}
