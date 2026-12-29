// Stands in for `hc` in the tests of the engine: `stand-in-hc.mjs <state file> <arguments of hc>`. The state file holds
// `{ terminals, drafts }`: the terminals in the form of the core, and by address the text that a person typed and did not
// send. Each call that would type is a line of `<state file>.typed`, unless a draft holds it.

import { appendFileSync, readFileSync, watchFile } from "node:fs";

const [stateFile, command, ...args] = process.argv.slice(2);
const state = () => JSON.parse(readFileSync(stateFile, "utf8"));
const print = (value) => process.stdout.write(`${JSON.stringify(value)}\n`);
const fail = (kind, code) => {
	print({ error: { kind, message: kind } });
	process.exit(code);
};
const target = () => args[args.indexOf("--") + 1 || args.length - 1];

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
	case "send":
	case "keys":
	case "interrupt":
		if (state().drafts?.[target()] !== undefined) fail("draft_held", 12);
		appendFileSync(`${stateFile}.typed`, `${JSON.stringify([command, ...args])}\n`);
		print(
			command === "interrupt"
				? { key: "escape", outcome: "stopped" }
				: { turn: 1, status: "working", started: true },
		);
		break;
	default:
		fail("usage", 2);
}
