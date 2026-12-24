// Which targets of a terminal's text go to the browser.

import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { markedLink, webLink } from "../link-target.ts";

describe("a target", () => {
	it("opens as http or https only, and without characters that nobody sees", () => {
		assert.deepEqual(webLink("https://pi.example/a?b=1#c"), { kind: "web", href: "https://pi.example/a?b=1#c" });
		for (const target of [
			"javascript:alert(1)",
			"JavaScript://pi.example/%0aalert(1)",
			"data:text/html,x",
			"file:///etc/passwd",
			"vscode://open",
			"java\nscript:alert(1)",
			"https://pi.example/\u0007",
			"https://pi.example/\u202egpj.exe",
			"/relative",
			"",
		])
			assert.equal(webLink(target).kind, "refused", JSON.stringify(target));
	});

	it("does not open when its text or its user name shows another host", () => {
		assert.equal(webLink("https://bank.example@evil.example/").kind, "refused");
		for (const shown of [
			"https://bank.example/login",
			"see https://bank.example/login now",
			"bank.example",
			"(www.bank.example)",
			"bank.rs/login",
			"192.0.2.1",
			"https://bank\u3002example",
			"bank.exam\u200bple",
		])
			assert.equal(markedLink("https://evil.example/", shown).kind, "refused", shown);
		for (const shown of [
			"click here",
			"https://pi.example",
			"www.pi.example/x",
			"Update README.md",
			"main.rs:12",
			"a.tar.gz",
			"1.2.3.4",
			"use Object.is",
		])
			assert.equal(markedLink("https://pi.example/o/r/v1.2.3.4", shown).kind, "web", shown);
	});
});
