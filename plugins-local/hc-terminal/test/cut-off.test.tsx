// What a terminal alone on its page does with typed text around a lost link: the real page and terminal, with a stand-in
// for the socket of the server.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { afterEach, beforeEach, it, mock } from "node:test";
import { allow, constant, BACKGROUND_CONTEXT as context } from "@earendil-works/pi-roam/v1";
import { ids } from "@earendil-works/pi-roam/v1/testing";
import { type PageStandIns, pageStandIns } from "@earendil-works/pi-roam/v1/testing/page";
import { slotOf } from "@earendil-works/pi-roam/v1/web";
import { waitFor } from "@testing-library/dom";
import { ShowTypedAtOnce } from "../echo-switch.tsx";
import { HcTerminals } from "../own.ts";
import { LOST_MS, type PageMessage } from "../socket-protocol.ts";
import { spare } from "../spare.ts";
import { TerminalPage } from "../terminal-page.tsx";
import web from "../web.tsx";
import { guessLayerOf, rowsOf, standInSelection } from "./shadow-rows.ts";
import { closeSockets, StandInSocket, stopClock } from "./stand-in-socket.ts";

/** The program's input so far. */
let typed: string;
/** Whether the server says that all input arrived when the page leaves. */
let arrives: boolean;
/** The page's newest socket, once it got its first beat. */
let socket: CutOffSocket | undefined;
let page: PageStandIns;
let clock: ReturnType<typeof stopClock>;
let nextTerminal = 0;
const browserSocket = globalThis.WebSocket;

class CutOffSocket extends StandInSocket {
	/** The marks of the page that were not answered yet. */
	openMarks = 0;

	protected override get isWhole(): boolean {
		return arrives;
	}

	protected override serves(): void {
		socket = this;
	}

	protected override typed(text: string): void {
		typed += text;
	}

	protected override heard(message: PageMessage): void {
		if (message.type !== "mark") return;
		this.openMarks += 1;
		// Its answer comes behind the output that the test sent before.
		setTimeout(() => {
			this.openMarks -= 1;
			this.tell({ type: "marked", mark: message.mark });
		});
	}
}

const live = async () => {
	socket?.tell({ type: "screen", screen: 1, cols: 80, rows: 24 });
	await waitFor(() => assert.ok(document.querySelector('[data-hc-terminal-state="live"]') !== null));
};
const isCutOff = () => document.querySelector('[data-hc-terminal-notice="cut-off"]') !== null;

beforeEach(async () => {
	typed = "";
	arrives = true;
	socket = undefined;
	clock = stopClock();
	const wasm = await readFile(new URL("../engine/vendor/ghostty/ghostty-vt.wasm", import.meta.url));
	mock.method(globalThis, "fetch", async () => new Response(wasm));
	globalThis.WebSocket = CutOffSocket as unknown as typeof WebSocket;
	page = await pageStandIns(
		{
			as: { person: ids.person("anna"), name: "Anna", owner: true },
			serve: [
				{
					serve: (host) =>
						host.serve(
							HcTerminals,
							() => ({
								list: () => assert.fail("no picker"),
								attach: async () => ({ url: "/socket" }),
								spare: async () => ({ url: "/socket/~spare" }),
								file: async () => null,
								place: () => assert.fail("no file"),
								measured: () => assert.fail("no measuring"),
							}),
							{ admit: () => constant(allow({})) },
						),
				},
			],
			builtIns: ["things"],
			facets: [{ name: "tenant.hc-terminal", facet: web }],
		},
		context,
	);
	standInSelection();
	// jsdom has no fonts.
	Object.defineProperty(document, "fonts", {
		configurable: true,
		value: Object.assign(new window.EventTarget(), { check: () => true }),
	});
	// The page's own size is the 80x24 of `live`, with the cell of 8x16 that a page without fonts takes.
	mock.getter(HTMLElement.prototype, "clientWidth", () => 640);
	mock.getter(HTMLElement.prototype, "clientHeight", () => 384);
	const stay = () => {};
	page.render(
		<TerminalPage
			focus={null}
			path={[]}
			root={null}
			route={{ value: `t${++nextTerminal}`, inner: [], go: stay, replace: stay }}
		/>,
	);
	await waitFor(() => assert.ok(socket !== undefined));
	await live();
});

const lose = async () => {
	socket?.tell({ type: "lost", why: "silent", isWhole: true });
	await waitFor(() => assert.ok(document.querySelector('[data-hc-terminal-state="link-lost"]') !== null));
};

afterEach(async () => {
	spare.clear();
	closeSockets();
	await page.close(context);
	mock.restoreAll();
	globalThis.WebSocket = browserSocket;
});

it("gets nothing after input that a lost link took, also when the link is back, until a press", async () => {
	for (const [what, input] of [
		["a key", () => page.user.keyboard("echo ")],
		["a paste", () => page.user.paste("echo ")],
		["Backspace", () => page.user.keyboard("{Backspace}")],
	] as const) {
		typed = "";
		await lose();
		await input();
		await live();
		await page.user.keyboard("date{Enter}");
		await page.user.paste("date");
		assert.equal(typed, "", what);
		assert.ok(isCutOff());
		await page.user.click(page.screen.getByRole("textbox"));
		await page.user.keyboard("c");
		assert.equal(typed, "c", what);
		assert.ok(!isCutOff());
	}
	// The server is silent for too long, and the page has not heard of a loss yet.
	clearInterval(socket!.beats);
	clock.mono += LOST_MS;
	assert.ok(document.querySelector('[data-hc-terminal-state="live"]') !== null);
	await page.user.keyboard("d");
	assert.equal(typed, "c", "a key without a beat");
	assert.ok(isCutOff());
	assert.deepEqual(page.errors, []);
});

it("gets nothing after a loss shortly after typing, by whatever cause, and goes on after one without typing", async () => {
	const field = page.screen.getByRole("textbox");
	const cut = async () => {
		const old = socket!;
		old.close(1006);
		await waitFor(() => assert.notEqual(socket, old), { timeout: 5_000 });
	};
	for (const [what, loss] of [
		["the link of Pi to hc", lose],
		["the link of the page to Pi", cut],
	] as const) {
		typed = "";
		// What was typed before is no fresh input any more.
		for (let passed = 0; passed < 60_000; passed += 2_000) {
			clock.mono += 2_000;
			socket!.tell({ type: "beat", at: 0, isWhole: true });
		}
		await loss();
		await live();
		await page.user.keyboard("a");
		assert.equal(typed, "a", what);
		await loss();
		await live();
		await page.user.keyboard("date{Enter}");
		assert.equal(typed, "a", what);
		assert.ok(isCutOff(), what);
		await page.user.click(field);
		await page.user.keyboard("b");
		assert.equal(typed, "ab", what);
	}
	assert.deepEqual(page.errors, []);
});

it("gets nothing after a hidden tab when the server does not say that all input arrived, and goes on when it does", async () => {
	let shown = "visible";
	mock.getter(document, "visibilityState", () => shown);
	const show = (now: string) => {
		shown = now;
		document.dispatchEvent(new Event("visibilitychange"));
	};
	for (const [whole, expected] of [
		[true, "echo date"],
		[false, "echo "],
	] as const) {
		typed = "";
		arrives = whole;
		await page.user.click(page.screen.getByRole("textbox"));
		await page.user.keyboard("echo ");
		const old = socket;
		show("hidden");
		await waitFor(() => assert.equal(old?.readyState, 3));
		show("visible");
		await waitFor(() => assert.notEqual(socket, old));
		await live();
		await page.user.keyboard("date");
		assert.equal(typed, expected);
		assert.equal(isCutOff(), !whole);
	}
	assert.deepEqual(page.errors, []);
});

const agentBox = (text: string, cols = 80) =>
	`\x1b[?25l\x1b[2J\x1b[3;1H${"─".repeat(cols)}\x1b[4;1H> ${text}\x1b[7m \x1b[0m\x1b[5;1H${"─".repeat(cols)}`;

const observeAdded = (layer: HTMLElement) => {
	const added: string[] = [];
	const observer = new MutationObserver((records) => {
		for (const record of records) for (const node of record.addedNodes) added.push(node.textContent ?? "");
	});
	observer.observe(layer, { childList: true, subtree: true, characterData: true, attributes: true });
	return { added, stop: () => observer.disconnect() };
};

const screenRows = () =>
	[...(rowsOf()?.firstElementChild?.children ?? [])].map((row) => row.textContent?.trimEnd() ?? "");

/** Waits until the page has drawn everything so far, with the answers to its marks. `cursor`: moves it back. */
const settled = async (cursor = "") => {
	const draws = async () => {
		const text = `drawn ${++drawn}.`;
		socket!.output(`\x1b[20;1H${text}${cursor}`);
		await waitFor(() => assert.ok(screenRows().includes(text)));
	};
	// A frame can ask for a mark itself: first the frames, then the answers, then the frame behind them.
	await draws();
	await waitFor(() => assert.equal(socket?.openMarks, 0));
	await draws();
};
let drawn = 0;

const confirmBoxGuess = async (guessLayer: HTMLElement, advance: (ms: number) => void) => {
	socket!.tell({ type: "status", app: "pi", blocked: false });
	socket!.output(agentBox(""));
	await settled();
	await page.user.keyboard("a");
	advance(80);
	socket!.output(agentBox("a"));
	await waitFor(() => assert.ok(rowsOf()?.textContent?.includes("> a")));
	await page.user.keyboard("b");
	assert.equal(guessLayer.hidden, false);
	assert.equal(guessLayer.textContent, "b");
};

for (const kind of ["enter", "paste", "composition", "queued"] as const) {
	it(`never shows a guess in a shell with read -s (${kind})`, async () => {
		const field = page.screen.getByRole("textbox") as HTMLTextAreaElement;
		await page.user.click(field);
		const guessLayer = guessLayerOf();
		assert.ok(guessLayer !== null);

		// Positive control in this fresh session: bordered known-agent box shows a guess.
		await confirmBoxGuess(guessLayer, (ms) => {
			clock.mono += ms;
		});

		const spy = observeAdded(guessLayer);
		try {
			socket!.tell({ type: "status", app: "", blocked: false });
			socket!.output("\x1b[?25h\x1b[2J\x1b[H$ read -");
			await waitFor(() => assert.equal(screenRows()[0], "$ read -"));
			typed = "";

			if (kind === "enter") {
				await page.user.keyboard("s{Enter}");
				clock.mono += 10;
				await page.user.keyboard("se7");
				assert.equal(typed, "s\rse7");
				clock.mono += 70;
				socket!.output("s\r\ns");
				clock.mono += 70;
				socket!.output("e");
				await waitFor(() => {
					const rows = screenRows();
					assert.equal(rows[0], "$ read -s");
					assert.equal(rows[1], "se");
				});
			} else if (kind === "paste") {
				await page.user.paste("s");
				await page.user.keyboard("{Enter}");
				clock.mono += 10;
				await page.user.paste("s");
				await page.user.keyboard("e7");
				assert.equal(typed, "s\rse7");
				clock.mono += 70;
				socket!.output("s\r\ns");
				clock.mono += 70;
				socket!.output("e");
				await waitFor(() => {
					const rows = screenRows();
					assert.equal(rows[0], "$ read -s");
					assert.equal(rows[1], "se");
				});
			} else if (kind === "composition") {
				const compose = (text: string) => {
					field.dispatchEvent(new CompositionEvent("compositionstart", { data: "" }));
					field.value += text;
					field.dispatchEvent(new Event("input", { bubbles: true }));
					field.dispatchEvent(new CompositionEvent("compositionend", { data: text }));
				};
				compose("s");
				await page.user.keyboard("{Enter}");
				clock.mono += 10;
				compose("s");
				await page.user.keyboard("e7");
				assert.equal(typed, "s\rse7");
				clock.mono += 70;
				socket!.output("s\r\ns");
				clock.mono += 70;
				socket!.output("e");
				await waitFor(() => {
					const rows = screenRows();
					assert.equal(rows[0], "$ read -s");
					assert.equal(rows[1], "se");
				});
			} else {
				let finishRead!: (text: string) => void;
				const prevClipboard = Object.getOwnPropertyDescriptor(navigator, "clipboard");
				Object.defineProperty(navigator, "clipboard", {
					configurable: true,
					value: {
						read: undefined,
						readText: () =>
							new Promise<string>((r) => {
								finishRead = r;
							}),
					},
				});
				try {
					const pasteEv = new Event("paste", { bubbles: true, cancelable: true });
					Object.defineProperty(pasteEv, "clipboardData", { value: { files: [], types: [], getData: () => "" } });
					field.dispatchEvent(pasteEv);
					await page.user.keyboard("{Enter}");
					finishRead("s");
					await waitFor(() => assert.equal(typed, "s\r"));
					clock.mono += 10;
					await page.user.keyboard("s7");
					assert.equal(typed, "s\rs7");
					clock.mono += 70;
					socket!.output("s\r\ns");
					await waitFor(() => {
						const rows = screenRows();
						assert.equal(rows[0], "$ read -s");
						assert.equal(rows[1], "s");
					});
				} finally {
					if (prevClipboard !== undefined) Object.defineProperty(navigator, "clipboard", prevClipboard);
				}
			}
		} finally {
			spy.stop();
		}
		assert.deepEqual(spy.added, []);
		assert.equal(guessLayer.hidden, true);
		assert.deepEqual(page.errors, []);
	});
}

it("takes the mark behind the prompt of a shell from live output, and not from what a new link shows again", async () => {
	await page.user.click(page.screen.getByRole("textbox"));
	const guessLayer = guessLayerOf()!;
	const prompt = (row: number) => `\x1b[${row};1H\x1b[?2004h$ \x1b]133;B\x07`;
	/** Types `a` at the prompt in `row`, gives it back, and types `b`. */
	const guessed = async (row: number) => {
		await settled(`\x1b[${row};3H`);
		await page.user.keyboard("a");
		clock.mono += 80;
		socket!.output("a");
		await waitFor(() => assert.equal(screenRows()[row - 1], "$ a"));
		await page.user.keyboard("b");
		return guessLayer.textContent;
	};

	socket!.tell({ type: "screen", screen: 2, cols: 80, rows: 24 });
	socket!.output(prompt(1));
	await waitFor(() => assert.equal(screenRows()[0], "$"));
	assert.equal(await guessed(1), "");

	await page.user.keyboard("{Enter}");
	socket!.output(prompt(2));
	assert.equal(await guessed(2), "b");
	assert.deepEqual(page.errors, []);
});

it("bounds guesses when a known agent is killed hard leaving its borders and hidden cursor on screen", async () => {
	const field = page.screen.getByRole("textbox") as HTMLTextAreaElement;
	await page.user.click(field);
	const guessLayer = guessLayerOf();
	assert.ok(guessLayer !== null);

	await confirmBoxGuess(guessLayer, (ms) => {
		clock.mono += ms;
	});
	clock.mono += 80;
	socket!.output(agentBox("ab"));
	await waitFor(() => {
		assert.ok(rowsOf()?.textContent?.includes("> ab"));
		assert.equal(guessLayer.hidden, true);
	});

	// Hard kill leaves borders and hidden cursor (?25l) intact. After a > 1 s pause, nothing shows.
	const spy = observeAdded(guessLayer);
	try {
		typed = "";
		clock.mono += 1_200;
		socket!.output("\x1b[6;1HPassword: ");
		await waitFor(() => assert.equal(screenRows()[5], "Password:"));
		clock.mono += 20;
		await page.user.keyboard("s");
		clock.mono += 70;
		// The old box is drawn again without the key.
		socket!.output(`${agentBox("ab")}\x1b[7;1HNew panel`);
		await waitFor(() => assert.equal(screenRows()[6], "New panel"));
		await page.user.keyboard("7");
		assert.equal(typed, "s7");
	} finally {
		spy.stop();
	}
	assert.ok(screenRows().some((row) => row.includes("────")));
	assert.deepEqual(spy.added, []);
	assert.equal(guessLayer.hidden, true);

	// Within 1 s after a confirmed echo a key may show in the DOM; once the bound passes, the next key clears it.
	socket!.output(agentBox(""));
	await confirmBoxGuess(guessLayer, (ms) => {
		clock.mono += ms;
	});
	clock.mono += 80;
	socket!.output(agentBox("ab"));
	await waitFor(() => {
		assert.ok(rowsOf()?.textContent?.includes("> ab"));
		assert.equal(guessLayer.hidden, true);
	});
	clock.mono += 50;
	socket!.output("\x1b[6;1HPassword: ");
	await waitFor(() => assert.equal(screenRows()[5], "Password:"));
	typed = "";
	clock.mono += 20;
	await page.user.keyboard("7");
	assert.equal(typed, "7");
	assert.equal(guessLayer.hidden, false);
	assert.equal(guessLayer.textContent, "7");
	for (let passed = 0; passed < 5_000; passed += 1_000) {
		socket!.tell({ type: "beat", at: 0, isWhole: true });
		clock.mono += 1_000;
	}
	socket!.tell({ type: "beat", at: 0, isWhole: true });
	await page.user.keyboard("9");
	assert.equal(typed, "79");
	assert.equal(guessLayer.hidden, true);
	assert.deepEqual(page.errors, []);
});

it("takes the cursor that an agent draws out of its row while letters show before their echo, and gives it back", async () => {
	await page.user.click(page.screen.getByRole("textbox"));
	const guessLayer = guessLayerOf()!;
	// Nothing else in the rows has a background.
	const drawnCursors = () =>
		[...guessLayer.previousElementSibling!.querySelectorAll("span")].filter((box) => box.style.background !== "");
	await confirmBoxGuess(guessLayer, (ms) => {
		clock.mono += ms;
	});
	assert.equal(drawnCursors().length, 0);
	// An echo that is one letter behind draws the row anew.
	await page.user.keyboard("c");
	clock.mono += 80;
	socket!.output(agentBox("ab"));
	await waitFor(() => assert.equal(guessLayer.textContent, "c"));
	assert.equal(drawnCursors().length, 0);
	socket!.output(agentBox("abc"));
	await waitFor(() => assert.equal(guessLayer.hidden, true));
	assert.equal(drawnCursors().length, 1);
	assert.deepEqual(page.errors, []);
});

it("shows no key while another viewer has the size, until the size is its own and the mark is answered", async () => {
	await page.user.click(page.screen.getByRole("textbox"));
	const guessLayer = guessLayerOf()!;
	const advance = (ms: number) => {
		clock.mono += ms;
	};
	await confirmBoxGuess(guessLayer, advance);

	// The answers to what the person typed on the other device come here in the same way as those to the keys here.
	socket!.tell({ type: "size", cols: 60, rows: 24 });
	socket!.output(agentBox("", 60));
	await settled();
	const spy = observeAdded(guessLayer);
	try {
		await page.user.keyboard("s");
		advance(80);
		socket!.output(agentBox("s", 60));
		await settled();
		await page.user.keyboard("7");
		// The size that the key took back.
		socket!.tell({ type: "size", cols: 80, rows: 24 });
		await page.user.keyboard("8");
	} finally {
		spy.stop();
	}
	assert.deepEqual(spy.added, []);
	await confirmBoxGuess(guessLayer, advance);
	assert.deepEqual(page.errors, []);
});

it("never shows a secret when a known agent exits to a silent question while status still names it", async () => {
	const field = page.screen.getByRole("textbox");
	await page.user.click(field);
	const guessLayer = guessLayerOf();
	assert.ok(guessLayer !== null);

	// Positive control: bordered pi box shows a guess and clears on Enter.
	socket!.tell({ type: "status", app: "pi", blocked: false });
	socket!.output(agentBox(""));
	await settled();
	await page.user.keyboard("a");
	clock.mono += 80;
	socket!.output(agentBox("a"));
	await waitFor(() => assert.ok(rowsOf()?.textContent?.includes("> a")));
	await page.user.keyboard("b");
	assert.equal(guessLayer.hidden, false);
	assert.equal(guessLayer.textContent, "b");
	clock.mono += 80;
	socket!.output(agentBox("ab"));
	await waitFor(() => assert.ok(rowsOf()?.textContent?.includes("> ab")));

	const spy = observeAdded(guessLayer);
	try {
		await page.user.keyboard("{Enter}");
		assert.equal(guessLayer.hidden, false);
		// Agent ends into a silent Password prompt while hc status still says "pi".
		clock.mono += 70;
		socket!.output("\x1b[?25h\x1b[2J\x1b[HPassword: ");
		await waitFor(() => assert.equal(guessLayer.hidden, true));
		clock.mono += 10;
		await page.user.keyboard("s");
		clock.mono += 70;
		socket!.output("s");
		clock.mono += 10;
		await page.user.keyboard("7");
		await waitFor(() => assert.ok(rowsOf()?.textContent?.includes("Password: s")));
	} finally {
		spy.stop();
	}
	assert.ok(spy.added.length > 0, "expected Enter clearing nodes before agent exit");
	assert.ok(
		spy.added.every((t) => !t.includes("s") && !t.includes("7")),
		`secret appeared in added overlay nodes: ${JSON.stringify(spy.added)}`,
	);
	assert.equal(guessLayer.hidden, true);
	assert.deepEqual(page.errors, []);
});

it("clears visible local guesses immediately when the link is lost, input is dropped, or the switch is turned off", async () => {
	const field = page.screen.getByRole("textbox");
	await page.user.click(field);
	socket!.tell({ type: "status", app: "pi", blocked: false });
	socket!.output(agentBox(""));
	await settled();
	await page.user.keyboard("a");
	clock.mono += 80;
	socket!.output(agentBox("a"));
	await waitFor(() => assert.ok(rowsOf()?.textContent?.includes("> a")));
	await page.user.keyboard("b");
	const guessLayer = guessLayerOf();
	assert.ok(guessLayer !== null);
	assert.equal(guessLayer.hidden, false);
	assert.equal(guessLayer.textContent, "b");
	// Losing the link clears the guess overlay immediately.
	await lose();
	assert.equal(guessLayer.hidden, true);
	assert.equal(guessLayer.textContent, "");

	// Reconnect, choose the terminal again, and verify server "dropped" clears at once.
	await live();
	await page.user.click(field);
	socket!.tell({ type: "status", app: "pi", blocked: false });
	socket!.output(agentBox(""));
	await settled();
	await page.user.keyboard("x");
	clock.mono += 80;
	socket!.output(agentBox("x"));
	await waitFor(() => assert.ok(rowsOf()?.textContent?.includes("> x")));
	await page.user.keyboard("y");
	assert.equal(guessLayer.hidden, false);
	assert.equal(guessLayer.textContent, "y");
	socket!.tell({ type: "dropped" });
	assert.equal(guessLayer.hidden, true);
	assert.equal(guessLayer.textContent, "");
	await waitFor(() => assert.ok(isCutOff()));

	// Turning "Show typed text at once" off removes the guess layer at once; turning back on restores it.
	await page.user.click(field);
	socket!.output(agentBox(""));
	await settled();
	await page.user.keyboard("p");
	clock.mono += 80;
	socket!.output(agentBox("p"));
	await waitFor(() => assert.ok(rowsOf()?.textContent?.includes("> p")));
	await page.user.keyboard("q");
	assert.equal(guessLayer.hidden, false);
	assert.equal(guessLayer.textContent, "q");
	slotOf(page.host, ShowTypedAtOnce).set(false);
	await waitFor(() => assert.ok(guessLayerOf() === null, "no layer for guesses"));
	await page.user.keyboard("r");
	assert.ok(guessLayerOf() === null, "still no layer for guesses");
	slotOf(page.host, ShowTypedAtOnce).set(true);
	await waitFor(() => assert.ok(guessLayerOf() !== null));
	socket!.output(agentBox(""));
	await waitFor(() => {
		const text = rowsOf()?.textContent ?? "";
		assert.ok(text.includes(">") && !text.includes("> p"));
	});
	await settled();
	await page.user.keyboard("m");
	clock.mono += 80;
	socket!.output(agentBox("m"));
	await waitFor(() => assert.ok(rowsOf()?.textContent?.includes("> m")));
	await page.user.keyboard("n");
	const restoredLayer = guessLayerOf();
	assert.ok(restoredLayer !== null);
	assert.equal(restoredLayer.hidden, false);
	assert.equal(restoredLayer.textContent, "n");
	assert.deepEqual(page.errors, []);
});
