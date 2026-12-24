import type { AssistantMessage, ImageContent } from "@earendil-works/pi-ai";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { SessionShutdownEvent } from "../src/index.ts";
import { runPrintMode } from "../src/modes/print-mode.ts";

type EmitEvent = SessionShutdownEvent;

type FakeExtensionRunner = {
	hasHandlers: (eventType: string) => boolean;
	emit: ReturnType<typeof vi.fn<(event: EmitEvent) => Promise<void>>>;
};

type FakeSession = {
	sessionManager: { getHeader: () => object | undefined };
	agent: { waitForIdle: () => Promise<void>; subscribe: ReturnType<typeof vi.fn> };
	state: { messages: AssistantMessage[] };
	extensionRunner: FakeExtensionRunner;
	bindExtensions: ReturnType<typeof vi.fn>;
	subscribe: ReturnType<typeof vi.fn>;
	prompt: ReturnType<typeof vi.fn>;
	reload: ReturnType<typeof vi.fn>;
};

type FakeRuntimeHost = {
	session: FakeSession;
	newSession: ReturnType<typeof vi.fn>;
	fork: ReturnType<typeof vi.fn>;
	switchSession: ReturnType<typeof vi.fn>;
	dispose: ReturnType<typeof vi.fn>;
	setRebindSession: ReturnType<typeof vi.fn>;
};

function createAssistantMessage(options?: {
	text?: string;
	stopReason?: AssistantMessage["stopReason"];
	errorMessage?: string;
}): AssistantMessage {
	return {
		role: "assistant",
		content: options?.text ? [{ type: "text", text: options.text }] : [],
		api: "openai-responses",
		provider: "openai",
		model: "gpt-4o-mini",
		usage: {
			input: 0,
			output: 0,
			cacheRead: 0,
			cacheWrite: 0,
			totalTokens: 0,
			cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, total: 0 },
		},
		stopReason: options?.stopReason ?? "stop",
		errorMessage: options?.errorMessage,
		timestamp: Date.now(),
	};
}

function createRuntimeHost(assistantMessage: AssistantMessage): FakeRuntimeHost {
	const extensionRunner: FakeExtensionRunner = {
		hasHandlers: (eventType: string) => eventType === "session_shutdown",
		emit: vi.fn(async () => {}),
	};

	const state = { messages: [assistantMessage] };

	const session: FakeSession = {
		sessionManager: { getHeader: () => undefined },
		agent: { waitForIdle: async () => {}, subscribe: vi.fn(() => () => {}) },
		state,
		extensionRunner,
		bindExtensions: vi.fn(async () => {}),
		subscribe: vi.fn(() => () => {}),
		prompt: vi.fn(async () => {}),
		reload: vi.fn(async () => {}),
	};

	return {
		session,
		newSession: vi.fn(async () => undefined),
		fork: vi.fn(async () => ({ selectedText: "" })),
		switchSession: vi.fn(async () => undefined),
		dispose: vi.fn(async () => {
			await session.extensionRunner.emit({ type: "session_shutdown", reason: "quit" });
		}),
		setRebindSession: vi.fn(),
	};
}

afterEach(() => {
	vi.restoreAllMocks();
});

describe("runPrintMode", () => {
	describe("the answer on stdout", () => {
		const answer = "\x1b[31mred\x1b[0m \x1b]0;title\x07\u009b1mone\r\ntwo\tthree";
		const isTTY = Object.getOwnPropertyDescriptor(process.stdout, "isTTY");

		afterEach(() => {
			if (isTTY) Object.defineProperty(process.stdout, "isTTY", isTTY);
			else delete (process.stdout as { isTTY?: boolean }).isTTY;
		});

		async function printed(mode: "text" | "json", terminal: boolean): Promise<string> {
			Object.defineProperty(process.stdout, "isTTY", { value: terminal, configurable: true });
			let out = "";
			vi.spyOn(process.stdout, "write").mockImplementation(((chunk: unknown, ...rest: unknown[]) => {
				out += String(chunk);
				const done = rest.find((value) => typeof value === "function") as (() => void) | undefined;
				done?.();
				return true;
			}) as typeof process.stdout.write);
			const runtimeHost = createRuntimeHost(createAssistantMessage({ text: answer }));
			const { session } = runtimeHost;
			session.subscribe.mockImplementation(((listener: (event: unknown) => void) => {
				session.prompt.mockImplementation((async () => listener({ type: "message_end", text: answer })) as never);
				return () => {};
			}) as never);
			await runPrintMode(runtimeHost as unknown as Parameters<typeof runPrintMode>[0], {
				mode,
				initialMessage: "hello",
			});
			vi.restoreAllMocks();
			return out;
		}

		it("is shown on a terminal as a message shows it", async () => {
			expect(await printed("text", true)).toBe("red one\ntwo\tthree\n");
		});

		it("keeps its bytes in a pipe or a file", async () => {
			expect(await printed("text", false)).toBe(`${answer}\n`);
		});

		it.each([true, false])("keeps its bytes as JSON (terminal: %s)", async (terminal) => {
			expect(await printed("json", terminal)).toBe(`${JSON.stringify({ type: "message_end", text: answer })}\n`);
		});
	});

	describe("an error that nothing caught", () => {
		const isTTY = Object.getOwnPropertyDescriptor(process.stderr, "isTTY");

		afterEach(() => {
			if (isTTY) Object.defineProperty(process.stderr, "isTTY", isTTY);
			else delete (process.stderr as { isTTY?: boolean }).isTTY;
		});

		/** The listeners that a run adds, called with an error. */
		async function failed(terminal: boolean, other?: () => void) {
			Object.defineProperty(process.stderr, "isTTY", { value: terminal, configurable: true });
			const before = process.listeners("uncaughtException");
			process.removeAllListeners("uncaughtException");
			// A listener that goes after one error, as an extension can set it at its start.
			if (other) process.once("uncaughtException", other);
			const error = vi.spyOn(console, "error").mockImplementation(() => {});
			const exit = vi.spyOn(process, "exit").mockImplementation((() => undefined) as never);
			const runtimeHost = createRuntimeHost(createAssistantMessage({ text: "" }));
			let added = 0;
			runtimeHost.session.prompt.mockImplementation(async () => {
				added = process.listenerCount("uncaughtException");
				process.emit("uncaughtException", new Error("a\x1b[2Jb"));
			});
			try {
				await runPrintMode(runtimeHost as unknown as Parameters<typeof runPrintMode>[0], {
					mode: "text",
					initialMessage: "hello",
				});
				return {
					added,
					left: process.listenerCount("uncaughtException"),
					text: error.mock.calls,
					exit: exit.mock.calls,
				};
			} finally {
				process.removeAllListeners("uncaughtException");
				for (const listener of before) process.on("uncaughtException", listener);
			}
		}

		it("is printed without control characters on a terminal", async () => {
			const { added, left, text, exit } = await failed(true);
			expect([added, left]).toEqual([1, 0]);
			expect(text).toHaveLength(1);
			expect(text[0][0]).toMatch(/^Error: ab\n/);
			expect(exit).toEqual([[1]]);
		});

		it("is left to Node elsewhere, and to the listener of an extension", async () => {
			expect((await failed(false)).added).toBe(0);
			vi.restoreAllMocks();
			const other = vi.fn();
			const { text, exit } = await failed(true, other);
			expect(other).toHaveBeenCalledOnce();
			expect([text, exit]).toEqual([[], []]);
		});
	});

	it("emits session_shutdown in text mode", async () => {
		const runtimeHost = createRuntimeHost(createAssistantMessage({ text: "done" }));
		const { session } = runtimeHost;
		const images: ImageContent[] = [{ type: "image", mimeType: "image/png", data: "abc" }];

		const exitCode = await runPrintMode(runtimeHost as unknown as Parameters<typeof runPrintMode>[0], {
			mode: "text",
			initialMessage: "Say done",
			initialImages: images,
		});

		expect(exitCode).toBe(0);
		expect(session.prompt).toHaveBeenCalledWith("Say done", { images });
		expect(session.extensionRunner.emit).toHaveBeenCalledTimes(1);
		expect(session.extensionRunner.emit).toHaveBeenCalledWith({ type: "session_shutdown", reason: "quit" });
	});

	it("emits session_shutdown in json mode", async () => {
		const runtimeHost = createRuntimeHost(createAssistantMessage({ text: "done" }));
		const { session } = runtimeHost;

		const exitCode = await runPrintMode(runtimeHost as unknown as Parameters<typeof runPrintMode>[0], {
			mode: "json",
			messages: ["hello"],
		});

		expect(exitCode).toBe(0);
		expect(session.prompt).toHaveBeenCalledWith("hello");
		expect(session.extensionRunner.emit).toHaveBeenCalledTimes(1);
		expect(session.extensionRunner.emit).toHaveBeenCalledWith({ type: "session_shutdown", reason: "quit" });
	});

	it("emits session_shutdown and returns non-zero on assistant error", async () => {
		const runtimeHost = createRuntimeHost(
			createAssistantMessage({ stopReason: "error", errorMessage: "provider failure" }),
		);
		const { session } = runtimeHost;
		const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});

		const exitCode = await runPrintMode(runtimeHost as unknown as Parameters<typeof runPrintMode>[0], {
			mode: "text",
		});

		expect(exitCode).toBe(1);
		expect(errorSpy).toHaveBeenCalledWith("provider failure");
		expect(session.extensionRunner.emit).toHaveBeenCalledTimes(1);
		expect(session.extensionRunner.emit).toHaveBeenCalledWith({ type: "session_shutdown", reason: "quit" });
	});

	// #10799
	it("warns on stderr and returns non-zero when the response was truncated", async () => {
		const runtimeHost = createRuntimeHost(createAssistantMessage({ stopReason: "length" }));
		const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});

		const exitCode = await runPrintMode(runtimeHost as unknown as Parameters<typeof runPrintMode>[0], {
			mode: "text",
		});

		expect(exitCode).toBe(1);
		expect(errorSpy).toHaveBeenCalled();
	});

	// A signal during the final disposal used to hit no handler and kill pi mid-dispose.
	it("waits for the final disposal when SIGTERM arrives during it, and exits on a repeated SIGTERM", async () => {
		const exitSpy = vi.spyOn(process, "exit").mockImplementation((() => undefined) as never);
		const runtimeHost = createRuntimeHost(createAssistantMessage({ text: "done" }));
		let finishDispose = () => {};
		runtimeHost.dispose.mockImplementation(
			() =>
				new Promise<void>((resolve) => {
					finishDispose = resolve;
				}),
		);
		const listenersBefore = process.listenerCount("SIGTERM");

		const run = runPrintMode(runtimeHost as unknown as Parameters<typeof runPrintMode>[0], {
			mode: "text",
			initialMessage: "Say done",
		});
		await vi.waitFor(() => expect(runtimeHost.dispose).toHaveBeenCalledTimes(1));
		expect(process.listenerCount("SIGTERM")).toBe(listenersBefore + 1);

		process.emit("SIGTERM");
		await new Promise((resolve) => setTimeout(resolve, 10));
		expect(exitSpy).not.toHaveBeenCalled();
		expect(runtimeHost.dispose).toHaveBeenCalledTimes(1);

		process.emit("SIGTERM");
		expect(exitSpy).toHaveBeenCalledWith(143);

		finishDispose();
		await run;
		expect(process.listenerCount("SIGTERM")).toBe(listenersBefore);
	});

	// Windows emits SIGHUP when the console window is closed. pi used to listen for it only on POSIX,
	// so closing the window skipped session_shutdown and left the bash tool's processes running.
	it("disposes and exits on SIGHUP on Windows", async () => {
		const platformDescriptor = Object.getOwnPropertyDescriptor(process, "platform");
		Object.defineProperty(process, "platform", { configurable: true, value: "win32" });
		try {
			const exitSpy = vi.spyOn(process, "exit").mockImplementation((() => undefined) as never);
			const runtimeHost = createRuntimeHost(createAssistantMessage({ text: "done" }));
			let finishPrompt = () => {};
			runtimeHost.session.prompt.mockImplementation(
				() =>
					new Promise<void>((resolve) => {
						finishPrompt = resolve;
					}),
			);
			const listenersBefore = process.listenerCount("SIGHUP");

			const run = runPrintMode(runtimeHost as unknown as Parameters<typeof runPrintMode>[0], {
				mode: "text",
				initialMessage: "Say done",
			});
			await vi.waitFor(() => expect(runtimeHost.session.prompt).toHaveBeenCalledTimes(1));
			expect(process.listenerCount("SIGHUP")).toBe(listenersBefore + 1);

			process.emit("SIGHUP");
			await vi.waitFor(() => expect(exitSpy).toHaveBeenCalledWith(129));
			expect(runtimeHost.session.extensionRunner.emit).toHaveBeenCalledWith({
				type: "session_shutdown",
				reason: "quit",
			});

			finishPrompt();
			await run;
			expect(process.listenerCount("SIGHUP")).toBe(listenersBefore);
		} finally {
			if (platformDescriptor) Object.defineProperty(process, "platform", platformDescriptor);
		}
	});
});
