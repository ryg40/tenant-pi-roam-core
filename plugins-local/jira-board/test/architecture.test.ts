// The check of an architecture before a person sees it: each quote has to stand in its ticket.

import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { checkedArchitecture, sourcesOf } from "../architecture.ts";

describe("an architecture", () => {
	it("loses a requirement whose quote is not in its ticket, and names it", () => {
		const tickets = new Map([
			["TIDE-1", "A change until 24 hours before the sailing is free."],
			["TIDE-2", "The seats are held for 48 hours without payment."],
		]);
		const of = (id: string, key: string, quote: string) => ({ id, key, says: "Something to check.", quote });
		const answer = {
			title: "Change of a booking",
			requirements: [
				of("R1", "TIDE-1", "until 24 hours before the sailing is free"),
				of("R2", "TIDE-2", "held for 24 hours without payment"),
				of("R3", "TIDE-1", "held for 48 hours without payment"),
			],
			...{ conflicts: [], known: [], design: "One rule.", assumptions: [], steps: [], open: [] },
			decisions: [{ chosen: "One rule", instead_of: "Two", because: "R1 decided.", for: ["R1", "R2"] }],
		};
		const read = checkedArchitecture(JSON.stringify(answer), sourcesOf(tickets, [], []));
		assert.equal(read.kind, "fits");
		if (read.kind !== "fits") return;
		const { requirements, dropped, decisions } = read.value;
		assert.deepEqual(
			requirements.map(({ id }) => id),
			["R1"],
		);
		assert.deepEqual(dropped, [
			{ id: "R2", from: "TIDE-2", quote: "held for 24 hours without payment" },
			{ id: "R3", from: "TIDE-1", quote: "held for 48 hours without payment" },
		]);
		assert.deepEqual(decisions[0]?.for, ["R1"]);
	});
});
