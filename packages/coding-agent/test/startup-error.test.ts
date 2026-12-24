import { afterEach, describe, expect, it, vi } from "vitest";
import { endWithError } from "../src/cli/startup-error.ts";
import { cleanTerminalText } from "../src/utils/shell.ts";

describe("endWithError", () => {
	const listeners = process.listeners("uncaughtException");
	afterEach(() => {
		vi.restoreAllMocks();
		process.removeAllListeners("uncaughtException");
		for (const listener of listeners) process.on("uncaughtException", listener);
	});

	it("prints the error without control sequences and ends with 1", () => {
		process.removeAllListeners("uncaughtException");
		const printed = vi.spyOn(console, "error").mockImplementation(() => {});
		vi.spyOn(process, "exit").mockImplementation((code) => {
			throw new Error(`exit ${code}`);
		});
		expect(() => endWithError(new Error("one\x1b]0;title\x07\rtwo"))).toThrow("exit 1");
		expect(printed.mock.calls[0][0]).toMatch(/^Error: one\ntwo\n/);
	});

	it("leaves the error to a handler for uncaught errors", () => {
		process.on("uncaughtException", () => {});
		const printed = vi.spyOn(console, "error").mockImplementation(() => {});
		const error = new Error("one");
		expect(() => endWithError(error)).toThrow(error);
		expect(printed).not.toHaveBeenCalled();
	});
});

describe("cleanTerminalText", () => {
	it("ends a line at a carriage return", () => {
		expect(cleanTerminalText("one\r\ntwo\rthree\x1b[2K")).toBe("one\ntwo\nthree");
	});
});
