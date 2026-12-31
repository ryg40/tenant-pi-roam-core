// Safety and correctness cases for local echo in the box of a known agent and at the prompt of a shell, and Enter clearing.
// Every case uses a fresh instance and pairs negative checks with a positive control showing a guess (N11).
// `marked` stands for the server: it answers the newest mark, behind the output that the test fed before.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { before, describe, it } from "node:test";
import { type Cell, type Frame, Ghostty, INVERSE, type VtTerminal } from "../engine/ghostty.ts";
import { TypedGuess } from "../engine/typed-guess.ts";

const enc = new TextEncoder();
let ghostty: Ghostty;

before(async () => {
	const wasm = await readFile(new URL("../engine/vendor/ghostty/ghostty-vt.wasm", import.meta.url));
	ghostty = await Ghostty.load(wasm);
});

function withGuess<T>(cols: number, rows: number, fn: (t: ReturnType<typeof create>) => T): T {
	const t = create(cols, rows);
	try {
		return fn(t);
	} finally {
		t.vt.free();
	}
}

function create(cols = 60, rows = 8) {
	const vt: VtTerminal = ghostty.terminal({ cols, rows, scrollback: 100 });
	let asked = 0;
	const guess = new TypedGuess(() => ++asked);
	const marked = (mark = asked) => guess.onMarked(mark);
	const screen: (readonly Cell[] | undefined)[] = [];
	let screenCursor: Frame["cursor"];
	const feed = (out: string, now: number, all = false): Frame => {
		if (out !== "") vt.write(enc.encode(out));
		const frame = vt.frame(all);
		for (const { y, cells } of frame.changed) screen[y] = cells;
		screenCursor = frame.cursor;
		guess.onFrame(frame, { altScreen: vt.alternateScreen(), paste: vt.mode(2004) }, now);
		return frame;
	};
	const text = (ch: string, now: number) => guess.onTyped({ kind: "text", text: ch }, now);
	const bs = (now: number) => guess.onTyped({ kind: "backspace" }, now);
	const enter = (now: number, modified = false) => guess.onTyped({ kind: "enter", modified }, now);
	const other = (now: number) => guess.onTyped({ kind: "other" }, now);
	const overlayText = () =>
		guess
			.overlay()
			?.cells.map((c) => (c.clear ? "_" : c.text))
			.join("");
	const shownRow = (y: number) => {
		const chars = (screen[y] ?? []).map((c) => (c.text === "" || c.text === "\u00a0" ? " " : c.text));
		for (const cell of guess.overlay()?.cells ?? []) if (cell.y === y) chars[cell.x] = cell.clear ? " " : cell.text;
		return chars.join("").trimEnd();
	};
	const shownCursorX = (y: number) =>
		guess.overlay()?.cursor.x ?? screenCursor?.x ?? screen[y]?.findIndex((c) => (c.flags & INVERSE) !== 0);
	/** An agent with `screen` before it, known as it stands. */
	const start = (screen: string, app = "pi") => {
		guess.setStatus({ app, blocked: false });
		feed(screen, 0, true);
		marked();
	};
	return { vt, guess, feed, text, bs, enter, other, overlayText, shownRow, shownCursorX, marked, start };
}

const tuiBox = (body: string, cols = 60, prompt = "> ", extra = "") =>
	`\x1b[?25l\x1b[2J\x1b[3;1H${"─".repeat(cols)}\x1b[4;1H${prompt}${body}\x1b[7m \x1b[0m\x1b[5;1H${"─".repeat(cols)}${extra}`;

const wrappedBox = (lines: readonly string[], cols = 60) => {
	const top = 3;
	const bot = top + lines.length + 1;
	const body = lines
		.map((line, i) => `\x1b[${top + 1 + i};1H${line}${i === lines.length - 1 ? "\x1b[7m \x1b[0m" : ""}`)
		.join("");
	return `\x1b[?25l\x1b[2J\x1b[${top};1H${"─".repeat(cols)}${body}\x1b[${bot};1H${"─".repeat(cols)}`;
};

const confirmOne = (t: ReturnType<typeof create>, cols = 60, app = "pi", prompt = "> ") => {
	t.start(tuiBox("", cols, prompt), app);
	t.text("a", 10);
	t.feed(tuiBox("a", cols, prompt), 80);
};

describe("TypedGuess", () => {
	it("guesses only inside a bordered known-agent box, never in a shell without a mark, blocked agent, or after exit to a silent prompt", () => {
		// Control: bordered known agent predicts immediately after one clean echo.
		withGuess(60, 8, (c) => {
			confirmOne(c);
			c.text("b", 90);
			assert.equal(c.overlayText(), "b");
		});

		// Shell, unknown app (even with borders), and blocked agent never guess.
		for (const [app, blocked, draw] of [
			["", false, (s: string) => `$ ${s}`],
			["unknown-tool", false, (s: string) => tuiBox(s)],
			["pi", true, (s: string) => tuiBox(s)],
		] as const) {
			withGuess(60, 8, (t) => {
				t.guess.setStatus({ app, blocked });
				t.feed(draw(""), 0, true);
				t.marked();
				t.text("a", 10);
				t.feed(draw("a"), 80);
				t.text("b", 90);
				assert.equal(t.guess.overlay(), undefined);
			});
		}

		// Agent exits to a borderless prompt or silent question while status still names it.
		for (const screen of ["\x1b[?25h\x1b[2J\x1b[HPassword: ", "\x1b[?25h\x1b[2J\x1b[H$ "] as const) {
			withGuess(60, 8, (t) => {
				confirmOne(t);
				t.enter(100);
				assert.equal(t.overlayText(), "_");
				t.feed(screen, 160);
				t.marked();
				assert.equal(t.guess.overlay(), undefined);
				t.text("s", 200);
				t.feed("s", 270);
				t.text("7", 280);
				assert.equal(t.guess.overlay(), undefined);
			});
		}
	});

	it("never confirms masked, concealed, faint, same-colour, space-only echo, concealing redraws, or text right of cursor", () => {
		withGuess(60, 8, (c) => {
			confirmOne(c);
			c.text("b", 90);
			assert.equal(c.overlayText(), "b");
		});

		for (const [typed, echo] of [
			[".", "."],
			["*", "*"],
			[" ", " "],
			["a", "\x1b[8ma\x1b[0m"],
			["a", "\x1b[2ma\x1b[0m"],
			["a", "\x1b[30;40ma\x1b[0m"],
		] as const) {
			withGuess(60, 8, (t) => {
				t.start(tuiBox(""));
				t.text(typed, 10);
				t.feed(tuiBox(echo), 80);
				t.text("7", 90);
				assert.equal(t.guess.overlay(), undefined);
			});
		}

		// Redraw concealing confirmed text, or coalesced deletion into a mask char, revokes guessing.
		withGuess(60, 8, (t) => {
			confirmOne(t);
			t.text("b", 90);
			assert.equal(t.overlayText(), "b");
			t.feed(tuiBox("\x1b[8ma\x1b[0m"), 110);
			assert.equal(t.guess.overlay(), undefined);
			t.text("7", 120);
			assert.equal(t.guess.overlay(), undefined);
		});
		withGuess(60, 8, (t) => {
			confirmOne(t);
			t.bs(90);
			t.text(".", 100);
			t.text("7", 110);
			t.feed(tuiBox("."), 170);
			assert.equal(t.guess.overlay(), undefined);
		});

		// Visible or faint text to the right of the cursor suppresses guessing.
		for (const tail of ["ghost", "\x1b[2mghost\x1b[0m"] as const) {
			withGuess(60, 8, (t) => {
				confirmOne(t);
				t.feed(
					`\x1b[?25l\x1b[2J\x1b[3;1H${"─".repeat(60)}\x1b[4;1H> a\x1b[7m \x1b[0m${tail}\x1b[5;1H${"─".repeat(60)}`,
					90,
				);
				t.text("b", 100);
				assert.equal(t.guess.overlay(), undefined);
			});
		}
	});

	it("shows nothing of the next line until the mark behind Enter is answered, then goes on in the same line", () => {
		withGuess(60, 8, (t) => {
			confirmOne(t);
			t.enter(100);
			t.text("h", 110);
			t.text("i", 120);
			assert.equal(t.overlayText(), "_");
			t.feed(tuiBox(""), 170);
			t.feed(tuiBox("h"), 180);
			assert.equal(t.guess.overlay(), undefined);
			t.marked();
			t.text("j", 190);
			assert.equal(t.guess.overlay(), undefined);
			t.feed(tuiBox("hi"), 240);
			assert.equal(t.overlayText(), "j");
		});

		// Nothing typed before the answer: the next line starts from its empty box, and is covered at its Enter.
		withGuess(60, 8, (t) => {
			confirmOne(t);
			t.enter(100);
			t.feed(tuiBox(""), 170);
			t.marked();
			t.text("h", 400);
			t.feed(tuiBox("h"), 460);
			t.text("i", 470);
			assert.equal(t.overlayText(), "i");
			t.enter(480);
			assert.equal(t.overlayText(), "__");
		});

		// An answer that shows a text of the old line keeps the cover, and shows no key of the new one.
		withGuess(60, 8, (t) => {
			confirmOne(t);
			t.text("b", 90);
			t.enter(100);
			t.text("a", 110);
			t.text("7", 120);
			for (const text of ["a", "ab"]) {
				t.feed(tuiBox(text), 160);
				assert.equal(t.overlayText(), "__");
			}
		});
	});

	it("N6: clears on Enter for shown corrections in split and coalesced replies, also over confirmed text", () => {
		// Shown `b BS c` clears immediately on Enter and holds across both split and coalesced replies.
		for (const replies of [["ab", "a", "ac"], ["ac"]] as const) {
			withGuess(60, 8, (t) => {
				confirmOne(t);
				t.text("b", 90);
				t.bs(100);
				t.text("c", 110);
				assert.equal(t.overlayText(), "c");
				t.enter(120);
				assert.equal(t.overlayText(), "__");
				let now = 150;
				for (const reply of replies) {
					t.feed(tuiBox(reply), now);
					assert.equal(t.overlayText(), "__");
					now += 15;
				}
				t.feed(tuiBox(""), now);
				assert.equal(t.guess.overlay(), undefined);
			});
		}

		// A Backspace over confirmed text shows at once, and so does the letter behind it: Enter clears.
		withGuess(60, 8, (t) => {
			confirmOne(t);
			t.text("b", 90);
			t.feed(tuiBox("ab"), 160);
			t.bs(170);
			assert.equal(t.overlayText(), "_");
			assert.deepEqual(t.guess.overlay()?.cursor, { x: 3, y: 3, drawnAt: 4 });
			t.text("c", 180);
			assert.equal(t.overlayText(), "c");
			assert.equal(t.guess.overlay()?.cells[0]?.x, 3);
			t.enter(190);
			assert.equal(t.overlayText(), "__");
		});
	});

	it("N7: blocks Enter clearing when an unshown mask character waits", () => {
		// Control: confirmed visible char clears on Enter.
		withGuess(60, 8, (c) => {
			confirmOne(c);
			c.enter(100);
			assert.equal(c.overlayText(), "_");
		});

		// Deleting back to empty resets confirmation so `.` + unshown `*` never clears.
		withGuess(60, 8, (t) => {
			confirmOne(t);
			t.bs(90);
			t.feed(tuiBox(""), 160);
			t.text(".", 170);
			t.feed(tuiBox("."), 240);
			t.text("*", 250);
			assert.equal(t.guess.overlay(), undefined);
			t.enter(260);
			assert.equal(t.guess.overlay(), undefined);
		});

		// A dot behind a Backspace over confirmed text shows. The box is empty in between, so Enter does not clear.
		withGuess(60, 8, (t) => {
			confirmOne(t);
			t.bs(90);
			t.text(".", 100);
			assert.equal(t.overlayText(), ".");
			t.enter(110);
			assert.equal(t.guess.overlay(), undefined);
			for (const [i, reply] of ["", ".", ""].entries()) {
				t.feed(tuiBox(reply), 160 + 20 * i);
				assert.equal(t.guess.overlay(), undefined);
			}
		});
	});

	it("N8: uncovers at once when a highlighted or marker menu opens below before or during Enter clearing", () => {
		// Control: without a menu below (even with a conversation marker row above), Enter clears.
		withGuess(60, 10, (c) => {
			confirmOne(c);
			c.feed(tuiBox("a", 60, "> ", "\x1b[2;1H● Done."), 90);
			c.enter(100);
			assert.equal(c.overlayText(), "_");
		});

		for (const menu of ["\x1b[44mNo\x1b[0m", "\x1b[36m→ #2983\x1b[0m"] as const) {
			// Menu already open at Enter blocks clearing.
			withGuess(60, 10, (t) => {
				confirmOne(t);
				t.feed(tuiBox("a", 60, "> ", `\x1b[6;1H${menu}`), 90);
				t.enter(100);
				assert.equal(t.guess.overlay(), undefined);
			});

			// Menu arriving in the pending echo during clearing uncovers immediately.
			withGuess(60, 10, (t) => {
				confirmOne(t);
				t.text("b", 90);
				t.enter(100);
				assert.equal(t.overlayText(), "__");
				t.feed(tuiBox("ab", 60, "> ", `\x1b[6;1H${menu}`), 150);
				assert.equal(t.guess.overlay(), undefined);
			});
		}
	});

	it("N9: ends tracking on unrequested replacement text while keeping tracking across footer repaints", () => {
		// Control: footer repaint keeps tracking and Enter clears.
		withGuess(60, 10, (c) => {
			c.start(tuiBox("", 60, "> ", "\x1b[7;1H0/500k"));
			c.text("a", 10);
			c.feed(tuiBox("a", 60, "> ", "\x1b[7;1H1/500k"), 80);
			c.text("b", 90);
			assert.equal(c.overlayText(), "b");
			c.enter(100);
			assert.equal(c.overlayText(), "__");
		});

		// Unrequested replacement text drops tracking so Enter never hides program-supplied text.
		withGuess(60, 10, (t) => {
			confirmOne(t);
			t.feed(tuiBox("prefill"), 100);
			t.enter(120);
			assert.equal(t.guess.overlay(), undefined);
		});
	});

	it("N10: compares persistent highlighted rows by cell value across redraws", () => {
		const status = (mid: string) => `\x1b[6;1H\x1b[44m${mid}\x1b[0m\x1b[7;1H\x1b[42mstat\x1b[0m`;

		// Identical repaints as fresh cell objects still allow Enter clearing.
		withGuess(60, 10, (t) => {
			t.start(tuiBox("", 60, "> ", status("bar")));
			t.text("a", 10);
			t.feed(tuiBox("a", 60, "> ", status("bar")), 80);
			t.enter(100);
			assert.equal(t.overlayText(), "_");
		});

		// Changing the non-bottom highlighted row counts as an open menu and blocks clearing.
		withGuess(60, 10, (t) => {
			t.start(tuiBox("", 60, "> ", status("bar")));
			t.text("a", 10);
			t.feed(tuiBox("a", 60, "> ", status("sel")), 80);
			t.enter(100);
			assert.equal(t.guess.overlay(), undefined);
		});
	});

	it("keeps guessing across multi-row wraps in Pi and Claude layouts", () => {
		// Pi layout (no prompt, 0-col continuation) and Claude layout (prompt + 2-space continuation).
		for (const [app, prompt, indent] of [
			["pi", "", ""],
			["codex", "❯ ", "  "],
		] as const) {
			withGuess(24, 10, (t) => {
				t.start(wrappedBox([prompt], 24), app);
				const first = "hello world wrapping";
				let now = 10;
				t.text(first[0]!, now);
				now += 70;
				t.feed(wrappedBox([prompt + first[0]!], 24), now);
				for (const ch of first.slice(1)) {
					now += 10;
					t.text(ch, now);
				}
				now += 70;
				t.feed(wrappedBox([`${prompt}hello world`, `${indent}wrapping`], 24), now);
				now += 10;
				t.text("!", now);
				const ov = t.guess.overlay();
				assert.ok(ov !== undefined, `expected row-2 guess for ${app}`);
				assert.equal(ov.cells[0]?.text, "!");
				assert.equal(ov.cells[0]?.y, 4);
				// Backspace unwrap back to row 1 stays tracked.
				for (let i = 0; i < 11; i++) {
					now += 10;
					t.bs(now);
				}
				now += 70;
				t.feed(wrappedBox([`${prompt}hello worl`], 24), now);
				now += 10;
				t.text("d", now);
				assert.equal(t.overlayText(), "d");
			});
		}
	});

	it("hides nothing of the prompt or of the row above when Backspace reaches the start of the row", () => {
		withGuess(60, 8, (t) => {
			confirmOne(t);
			// A held Backspace goes on in the empty line: the erased cells stay.
			for (const now of [90, 120, 150]) {
				t.bs(now);
				assert.equal(t.overlayText(), "_");
				assert.deepEqual(
					t.guess.overlay()?.cells.map((c) => c.x),
					[2],
				);
			}
		});
		withGuess(24, 10, (t) => {
			t.start(wrappedBox(["❯ "], 24), "codex");
			for (const ch of "hello world wrapping") t.text(ch, 10);
			t.feed(wrappedBox(["❯ hello world", "  wrapping"], 24), 80);
			// The last one takes the space at the end of the row above.
			for (let i = 0; i < 9; i++) t.bs(90);
			const ov = t.guess.overlay();
			assert.equal(t.overlayText(), "________");
			assert.ok(ov?.cells.every((c) => c.y === 4 && c.x >= 2));
			assert.deepEqual(ov?.cursor, { x: 2, y: 4, drawnAt: 10 });
		});
	});

	it("guesses in a draft of 20 rows", () => {
		withGuess(24, 26, (t) => {
			const rows = Array.from({ length: 20 }, (_, i) => `row ${i}`);
			t.start(wrappedBox(rows, 24));
			t.text("x", 10);
			rows[19] += "x";
			t.feed(wrappedBox(rows, 24), 80);
			t.text("y", 90);
			assert.equal(t.overlayText(), "y");
		});
	});

	it("goes on behind a paste when its mark is answered, with and without keys typed meanwhile", () => {
		// Without keys the box as it stands is the known start; its text was no part of the list, so Enter covers nothing.
		withGuess(60, 8, (t) => {
			confirmOne(t);
			t.guess.onNonText();
			t.feed(tuiBox("a pasted "), 150);
			t.marked();
			t.text("x", 500);
			assert.equal(t.guess.overlay(), undefined);
			t.feed(tuiBox("a pasted x"), 570);
			t.text("y", 580);
			assert.equal(t.overlayText(), "y");
			t.enter(590);
			assert.equal(t.guess.overlay(), undefined);
		});

		// With keys, one of which can be there already: the text must grow behind the answer.
		withGuess(60, 8, (t) => {
			confirmOne(t);
			t.guess.onNonText();
			t.text("b", 100);
			t.text("c", 110);
			t.feed(tuiBox("a pasted b"), 150);
			t.marked();
			t.text("d", 180);
			assert.equal(t.guess.overlay(), undefined);
			t.feed(tuiBox("a pasted bc"), 240);
			assert.equal(t.overlayText(), "d");
		});
	});

	it("guesses in ordinary lines again after an edit in the middle of a line", () => {
		withGuess(60, 8, (t) => {
			confirmOne(t);
			t.other(100);
			for (const ch of "yes no ") t.text(ch, 110);
			t.other(120);
			t.feed(tuiBox("yes no a"), 180);
			t.marked();
			let now = 200;
			for (let line = 0; line < 10; line++) {
				t.enter(now);
				t.feed(tuiBox(""), now + 60);
				t.marked();
				now += 3_000;
				t.guess.expire(now);
				let text = "";
				for (const ch of line % 2 === 0 ? "yes" : "no") {
					t.text(ch, now);
					assert.equal(t.overlayText(), text === "" ? undefined : ch, `line ${line}: ${text}${ch}`);
					text += ch;
					t.feed(tuiBox(text), now + 60);
					now += 100;
				}
			}
		});
	});

	it("guesses and clears on Enter from an empty box with a grey suggestion once echo clears the rest", () => {
		const ghostBox = (cols = 60) =>
			`\x1b[?25l\x1b[2J\x1b[3;1H${"─".repeat(cols)}\x1b[4;1H❯ \x1b[7mr\x1b[0m\x1b[2mun the tests\x1b[0m\x1b[5;1H${"─".repeat(cols)}`;
		withGuess(60, 8, (t) => {
			t.start(ghostBox(), "codex");
			t.text("p", 1000);
			assert.equal(t.guess.overlay(), undefined);
			t.text("l", 1050);
			assert.equal(t.guess.overlay(), undefined);
			t.feed(tuiBox("p", 60, "❯ "), 1120);
			assert.equal(t.overlayText(), "l");
			t.feed(tuiBox("pl", 60, "❯ "), 1180);
			t.enter(1220);
			assert.equal(t.overlayText(), "__");
		});

		withGuess(60, 8, (t) => {
			t.start(ghostBox(), "codex");
			t.text("p", 1000);
			t.text("7", 1050);
			t.feed(
				`\x1b[?25l\x1b[2J\x1b[3;1H${"─".repeat(60)}\x1b[4;1H❯ p\x1b[7m \x1b[0m\x1b[2mghost\x1b[0m\x1b[5;1H${"─".repeat(60)}`,
				1120,
			);
			assert.equal(t.guess.overlay(), undefined);
		});
	});

	it("never takes an answer to old input for the answer to a new key on a stalled way back", () => {
		type Guess = ReturnType<typeof create>;
		const quit = (t: Guess, from: number) => {
			for (const [i, ch] of [..."/quit"].entries()) t.text(ch, from + 40 * i);
			t.enter(from + 200);
		};
		// Each trace ends with old answers, in order. The mark behind the input is not answered before them.
		const traces: readonly (readonly [string, (t: Guess) => void, readonly string[], number?])[] = [
			[
				"Ctrl+U before /quit",
				(t) => {
					t.other(90);
					quit(t, 380);
					t.text("/", 625);
					t.text("7", 670);
				},
				["", "/"],
			],
			[
				"a paste, then a pause",
				(t) => {
					t.guess.onNonText();
					t.text("b", 1200);
					t.text("7", 1240);
				},
				["ab"],
			],
			[
				"a composition, then a pause",
				(t) => {
					t.guess.onNonText();
					t.other(90);
					t.text("b", 1200);
					t.text("7", 1240);
				},
				["ab"],
			],
			[
				"Backspace before /quit",
				(t) => {
					t.bs(90);
					quit(t, 100);
					t.text("/", 330);
					t.text("7", 345);
				},
				["", "/"],
			],
			[
				"a pause with a pending key",
				(t) => {
					t.text("b", 90);
					t.guess.expire(1_100);
					t.text("b", 1200);
					t.text("7", 1240);
				},
				["ab"],
			],
			[
				"a time limit, then a pause",
				(t) => {
					t.text("b", 90);
					t.guess.expire(5_100);
					t.text("b", 5_200);
					t.text("7", 5_240);
				},
				["ab"],
				5_300,
			],
		];
		for (const [name, input, old, startNow = 1_300] of traces) {
			withGuess(60, 8, (t) => {
				confirmOne(t);
				input(t);
				let now = startNow;
				for (const text of old) {
					t.feed(tuiBox(text), now);
					assert.ok(!t.overlayText()?.match(/[^_]/), `${name}: ${text}`);
					now += 30;
				}
				// Behind the answer the silent reader brings nothing back: the text does not grow, and nothing shows.
				t.marked();
				t.feed(tuiBox(old.at(-1)!, 60, "> ", "\x1b[7;1Hspinner"), now);
				t.text("8", now + 20);
				assert.ok(!t.overlayText()?.match(/[^_]/), `${name}: marked`);
			});
		}
	});

	it("draws no double text after a paste that wraps across rows", () => {
		withGuess(24, 10, (t) => {
			confirmOne(t, 24, "pi", "");
			t.other(90);
			t.feed(wrappedBox(["p".repeat(22)], 24), 150);
			t.marked();
			for (let i = 0; i < 4; i++) t.text("l", 170 + 50 * i);
			t.feed(wrappedBox([`${"p".repeat(22)}l`, "lll"], 24), 400);
			assert.equal(t.guess.overlay(), undefined);
			// Control: the next key guesses.
			t.text("m", 550);
			assert.equal(t.overlayText(), "m");
		});
	});

	it("shows nothing after any input or change that makes the box unclear, until the newest mark is answered", () => {
		type Guess = ReturnType<typeof create>;
		const events: readonly (readonly [string, (t: Guess) => void])[] = [
			["nothing", () => {}],
			["a paste, a composition or queued input", (t) => t.guess.onNonText()],
			["an arrow, Tab or a control key", (t) => t.other(100)],
			[
				"Enter on a line that was not tracked",
				(t) => {
					t.other(100);
					t.enter(100);
				},
			],
			["a line break", (t) => t.enter(100, true)],
			["a limit that passed", (t) => t.guess.expire(5_100)],
			[
				"more keys than the limit",
				(t) => {
					for (let i = 0; i < 64; i++) t.text("x", 100);
				},
			],
			[
				"a change of the status",
				(t) => {
					t.guess.setStatus({ app: "pi", blocked: true });
					t.guess.setStatus({ app: "pi", blocked: false });
				},
			],
			["a new link, or the return of a hidden page", (t) => t.guess.reset()],
			["a resize", (t) => t.vt.resize(50, 8, 8, 16)],
		];
		for (const [name, event] of events) {
			withGuess(60, 8, (t) => {
				const cols = name === "a resize" ? 50 : 60;
				const base = name === "a limit that passed" ? 5_100 : 100;
				confirmOne(t);
				t.text("s", 90);
				event(t);
				t.feed(tuiBox("a", cols), base + 10, true);
				t.text("s", base + 20);
				t.text("7", base + 30);
				t.feed(tuiBox("as", cols), base + 80);
				assert.equal(t.overlayText(), name === "nothing" ? "s7" : undefined, name);
				if (name === "nothing") return;
				// An answer to an older mark says nothing.
				t.marked(1);
				t.feed(tuiBox("ass", cols), base + 90);
				assert.equal(t.guess.overlay(), undefined, name);
				t.marked();
				t.feed(tuiBox("ass7", cols), base + 100);
				t.text("t", base + 110);
				assert.equal(t.overlayText(), "t", `${name}: answered`);
			});
		}
	});

	/** A shell with its prompt on the screen. Its line editor turns bracketed paste on, and off again at Enter. */
	const shell = (t: ReturnType<typeof create>, prompt = "\x1b[?2004h$ ") => {
		t.feed("", 0, true);
		t.enter(0);
		t.guess.onPrompt();
		t.feed(prompt, 5);
		t.marked();
	};

	it("shows letters at once behind the prompt of a shell, up to the last column, and covers nothing at Enter", () => {
		withGuess(8, 4, (t) => {
			shell(t);
			t.text("a", 10);
			assert.equal(t.guess.overlay(), undefined);
			t.feed("a", 80);
			t.text("b", 90);
			t.text("c", 100);
			assert.equal(t.overlayText(), "bc");
			// A second mark for the same prompt changes nothing.
			t.guess.onPrompt();
			assert.equal(t.overlayText(), "bc");
			t.text("d", 110);
			t.text("e", 120);
			t.text("f", 130);
			assert.equal(t.overlayText(), "bcde");
			t.enter(140);
			assert.equal(t.guess.overlay(), undefined);
		});
	});

	it("shows a held Backspace at once behind the prompt of a shell, and keeps the line erased", () => {
		withGuess(60, 8, (t) => {
			shell(t);
			t.text("a", 10);
			t.feed("a", 80);
			t.text("b", 90);
			t.feed("b", 160);
			for (const [now, shown] of [
				[170, "_"],
				[180, "__"],
				[190, "__"],
			] as const) {
				t.bs(now);
				assert.equal(t.overlayText(), shown);
			}
			t.feed("\b\x1b[K\b\x1b[K", 240);
			assert.equal(t.guess.overlay(), undefined);
		});
		// A list that starts in the middle of the line: a Backspace over its start is no Backspace at the prompt.
		withGuess(60, 8, (t) => {
			shell(t);
			t.text("a", 10);
			t.feed("a", 80);
			t.guess.onNonText();
			t.guess.onPrompt();
			t.marked();
			t.text("b", 90);
			t.feed("b", 160);
			t.bs(170);
			assert.equal(t.overlayText(), "_");
			t.bs(180);
			t.text("c", 190);
			assert.equal(t.guess.overlay(), undefined);
		});
	});

	it("shows letters at once behind a prompt with characters of two cells or two parts, also typed before the mark", () => {
		withGuess(60, 8, (t) => {
			t.feed("", 0, true);
			t.guess.onPrompt();
			t.feed("\x1b[?2004h\u{1f680} e\u0301 $ ", 5);
			t.text("a", 10);
			t.feed("", 20, true);
			t.marked();
			t.feed("a", 80);
			t.text("b", 90);
			t.feed("b", 160);
			t.text("c", 170);
			assert.equal(t.overlayText(), "c");
			assert.equal(t.guess.overlay()?.cells[0]?.x, 9);
		});
	});

	it("ends the prompt of a shell when its line editor stops without a key from here, until the next mark", () => {
		withGuess(60, 8, (t) => {
			shell(t);
			t.text("a", 10);
			t.feed("a", 80);
			t.text("b", 90);
			assert.equal(t.overlayText(), "b");
			// Another viewer sent Enter: the terminal echoes letters until the program asks its hidden question.
			t.feed("\x1b[?2004l\r\n", 100);
			assert.equal(t.guess.overlay(), undefined);
			t.text("s", 110);
			t.feed("s", 180);
			t.text("7", 190);
			assert.equal(t.guess.overlay(), undefined);
			// The program has a line editor of its own.
			t.feed("\x1b[?2004h", 200);
			t.text("8", 210);
			t.feed("8", 280);
			t.text("9", 290);
			assert.equal(t.guess.overlay(), undefined);
			// The next prompt comes in two parts: its line editor starts behind the mark.
			t.feed("\x1b[?2004l\r\n", 300);
			t.guess.onPrompt();
			t.feed("$ ", 310);
			t.feed("\x1b[?2004h", 320);
			t.marked();
			t.text("c", 330);
			t.feed("c", 400);
			t.text("d", 410);
			assert.equal(t.overlayText(), "d");
		});
	});

	it("shows nothing in a shell after Enter, a control key or a paste, without a mark, and on the alternate screen", () => {
		type Guess = ReturnType<typeof create>;
		const events: readonly (readonly [string, (t: Guess) => void])[] = [
			["nothing", () => {}],
			["Enter", (t) => t.enter(100)],
			["an arrow, Tab or a control key", (t) => t.other(100)],
			["a paste", (t) => t.guess.onNonText()],
			["a new link", (t) => t.guess.reset()],
			["the alternate screen", (t) => t.feed("\x1b[?1049h", 100)],
			["another program in front", (t) => t.guess.setStatus({ app: "vim", blocked: false })],
		];
		for (const [name, event] of events) {
			withGuess(60, 8, (t) => {
				shell(t);
				t.text("a", 10);
				t.feed("a", 80);
				event(t);
				t.feed("", 110, true);
				t.marked();
				// Even when the first letter of a hidden answer came back.
				t.text("s", 120);
				t.feed("s", 180);
				t.text("7", 190);
				assert.equal(t.overlayText(), name === "nothing" ? "7" : undefined, name);
			});
		}
	});

	it("takes no mark of a prompt for one that counts while a program runs", () => {
		// The mark of the prompt before crossed the Enter of `ssh` on its way; the terminal still echoes the first letter.
		withGuess(60, 8, (t) => {
			shell(t);
			t.enter(100);
			t.guess.onPrompt();
			t.feed("ssh x\x1b[?2004l\r\n", 160);
			t.marked();
			// The program has a line editor of its own.
			t.feed("\x1b[?2004h", 165);
			t.text("s", 170);
			t.feed("s", 230);
			t.text("7", 240);
			assert.equal(t.guess.overlay(), undefined);
		});
	});

	it("never lets a pre-pause echo prove post-pause keys in a scrolled box, even across repaints", () => {
		// Control: ordinary scrolled typing and a held repeated letter still guess across row scrolls.
		withGuess(14, 8, (c) => {
			c.start(wrappedBox([""], 14), "pi");
			const full = "a".repeat(14);
			let now = 10;
			for (let i = 0; i < 27; i++) {
				c.text("a", now);
				now += 10;
			}
			c.feed(wrappedBox([full, "a".repeat(13)], 14), 320);
			now = 330;
			for (let i = 0; i < 2; i++) {
				c.text("a", now);
				now += 10;
			}
			c.feed(wrappedBox([full, "a"], 14), 380);
			c.text("a", 400);
			c.text("a", 420);
			assert.equal(c.overlayText(), "aa");
			c.feed(wrappedBox([full, "aa"], 14), 480);
			assert.equal(c.overlayText(), "a");
			// Scroll one more row while holding the same letter down.
			for (let i = 0; i < 13; i++) c.text("a", 500 + i * 10);
			c.feed(wrappedBox([full, "a"], 14), 680);
			assert.equal(c.overlayText(), "a");
		});

		for (const repaintAt of [undefined, 500, 1_650] as const) {
			withGuess(14, 8, (t) => {
				t.start(wrappedBox([""], 14), "pi");
				const first = "first row text";
				const second = "second line a";
				let now = 10;
				for (const ch of `${first} ${second}`) {
					t.text(ch, now);
					now += 10;
				}
				t.feed(wrappedBox([first, second], 14), 300);
				now = 310;
				for (const ch of " next") {
					t.text(ch, now);
					now += 10;
				}
				t.feed(wrappedBox([second, "next"], 14), 400);
				// Pre-pause edit that returns to the same text, then pause, then retype + secret.
				t.text("b", 410);
				t.bs(420);
				if (repaintAt === 500) t.feed(`${wrappedBox([second, "next"], 14)}\x1b[1;1Htick`, 500);
				t.text("b", 1_600);
				t.text("7", 1_640);
				if (repaintAt === 1_650) t.feed(`${wrappedBox([second, "next"], 14)}\x1b[1;1Htick`, 1_650);
				// Delayed pre-pause echo of `b` must not cross the pause boundary, flash `b`, or reveal `7`.
				t.feed(wrappedBox([second, "nextb"], 14), 1_700);
				assert.equal(t.shownRow(4), "next", `repaintAt=${String(repaintAt)}`);
				assert.equal(t.shownCursorX(4), 4, `repaintAt=${String(repaintAt)}`);
			});
		}
	});

	it("keeps already shown letters across a pause while new keys and Backspace wait for a proof", () => {
		// Pause with predicted letters still open: old letters stay, post-pause keys stay hidden until a new proof.
		withGuess(60, 8, (t) => {
			confirmOne(t);
			t.text("b", 200);
			t.text("c", 240);
			assert.equal(t.overlayText(), "bc");
			t.text("s", 1_500);
			assert.equal(t.overlayText(), "bc");
			assert.equal(t.guess.overlay()?.cursor.x, 5);
			assert.equal(t.guess.hasPending, true);
			t.feed(tuiBox("ab"), 1_600);
			assert.equal(t.overlayText(), "c");
			assert.equal(t.guess.overlay()?.cursor.x, 5);
			t.feed(tuiBox("abc"), 1_700);
			assert.equal(t.guess.overlay(), undefined);
			assert.equal(t.guess.hasPending, false);
			t.feed(tuiBox("abcs"), 1_800);
			t.text("d", 1_820);
			assert.equal(t.overlayText(), "d");
		});

		// Backspace after a pause holds the old display through older echoes and lets the real deletion replace it.
		withGuess(60, 8, (t) => {
			confirmOne(t);
			t.text("b", 200);
			t.text("c", 240);
			t.bs(1_500);
			assert.equal(t.overlayText(), "bc");
			t.feed(tuiBox("ab"), 1_600);
			assert.equal(t.overlayText(), "c");
			t.feed(tuiBox("abc"), 1_700);
			assert.equal(t.guess.overlay(), undefined);
			t.feed(tuiBox("ab"), 1_800);
			assert.equal(t.guess.overlay(), undefined);
		});

		// A clipped pre-pause letter that never showed stays hidden after the pause, even after the row wraps.
		withGuess(6, 8, (t) => {
			t.start(wrappedBox([""], 6), "pi");
			t.text("a", 10);
			t.feed(wrappedBox(["a"], 6), 80);
			for (const [i, ch] of [..."bcdef"].entries()) t.text(ch, 200 + i * 20);
			assert.equal(t.overlayText(), "bcde");
			t.text("s", 1_500);
			assert.equal(t.overlayText(), "bcde");
			t.feed(wrappedBox(["abcde", ""], 6), 1_600);
			assert.equal(t.guess.overlay(), undefined);
		});
	});

	it("keeps a retyped letter across a pause when the late Backspace answer arrives", () => {
		withGuess(60, 8, (t) => {
			confirmOne(t);
			t.text("b", 100);
			t.feed(tuiBox("ab"), 170);
			t.bs(200);
			t.text("b", 300);
			assert.equal(t.shownRow(3), "> ab");
			assert.equal(t.shownCursorX(3), 4);
			t.text("s", 1_500);
			assert.equal(t.shownRow(3), "> ab");
			assert.equal(t.shownCursorX(3), 4);
			t.feed(tuiBox("a"), 1_700);
			assert.equal(t.shownRow(3), "> ab");
			assert.equal(t.shownCursorX(3), 4);
			t.feed(tuiBox("ab"), 1_800);
			assert.equal(t.shownRow(3), "> ab");
			assert.equal(t.shownCursorX(3), 4);
			assert.equal(t.guess.overlay(), undefined);
			t.feed(tuiBox("abs"), 1_900);
			t.text("d", 1_920);
			assert.equal(t.overlayText(), "d");
		});
	});

	it("covers a late taken-back letter with an empty cell across a pause", () => {
		withGuess(60, 8, (t) => {
			confirmOne(t);
			t.text("b", 100);
			t.feed(tuiBox("ab"), 170);
			t.text("x", 200);
			t.bs(300);
			assert.equal(t.shownRow(3), "> ab");
			assert.equal(t.shownCursorX(3), 4);
			t.text("s", 1_500);
			assert.equal(t.shownRow(3), "> ab");
			assert.equal(t.shownCursorX(3), 4);
			t.feed(tuiBox("abx"), 1_700);
			assert.equal(t.shownRow(3), "> ab");
			assert.equal(t.shownCursorX(3), 4);
			t.feed(tuiBox("ab"), 1_800);
			assert.equal(t.shownRow(3), "> ab");
			assert.equal(t.shownCursorX(3), 4);
			assert.equal(t.guess.overlay(), undefined);
			t.feed(tuiBox("abs"), 1_900);
			t.text("d", 1_920);
			assert.equal(t.overlayText(), "d");
		});
	});

	it("never draws a letter hidden under an Enter cover for the first time after a pause", () => {
		for (const afterPause of ["bs", "text-then-bs"] as const) {
			withGuess(60, 8, (t) => {
				confirmOne(t);
				t.text("b", 100);
				t.enter(120);
				t.text("a", 180);
				t.feed(tuiBox("a"), 350);
				t.marked();
				t.text("b", 390);
				t.feed(tuiBox("ab"), 500);
				t.text("x", 550);
				assert.equal(t.overlayText(), "__", afterPause);
				if (afterPause === "bs") t.bs(1_800);
				else {
					t.text("y", 1_800);
					t.bs(1_850);
				}
				assert.equal(t.guess.overlay(), undefined, afterPause);
			});
		}
	});

	it("never exposes keys from a first pause on a second pause", () => {
		withGuess(60, 8, (t) => {
			confirmOne(t);
			t.text("b", 200);
			assert.equal(t.overlayText(), "b");
			t.text("s", 1_500);
			assert.equal(t.overlayText(), "b");
			t.text("7", 3_000);
			assert.equal(t.overlayText(), "b");
			t.feed(tuiBox("ab"), 3_100);
			assert.equal(t.guess.overlay(), undefined);
			t.feed(tuiBox("abs"), 3_200);
			assert.equal(t.guess.overlay(), undefined);
			t.feed(tuiBox("abs7"), 3_300);
			t.text("x", 3_350);
			assert.equal(t.overlayText(), "x");
		});
	});

	it("covers a shown single-row line on Enter after a pause, but never a partial line behind a post-pause edit", () => {
		// Echoed line followed by a reading pause covers on Enter.
		withGuess(60, 8, (t) => {
			t.start(tuiBox("", 60, ""), "pi");
			t.text("h", 10);
			t.text("i", 20);
			t.feed(tuiBox("hi", 60, ""), 80);
			t.enter(2_100);
			assert.equal(t.overlayText(), "__");
		});

		// Predicted line shown in full followed by a pause covers on Enter.
		withGuess(60, 8, (t) => {
			confirmOne(t);
			t.text("b", 200);
			assert.equal(t.overlayText(), "b");
			t.enter(1_500);
			assert.equal(t.overlayText(), "__");
		});

		// Held pre-pause prefix behind a post-pause edit never counts as shown in full, even with the same length.
		withGuess(60, 8, (t) => {
			confirmOne(t);
			t.text("b", 200);
			t.bs(1_500);
			t.text("c", 1_520);
			assert.equal(t.overlayText(), "b");
			t.enter(1_550);
			assert.equal(t.guess.overlay(), undefined);
		});
	});

	/** Advances the expiry clock up to `until` in the same way TerminalSession's timer does. */
	const runTimers = (t: ReturnType<typeof create>, from: number, until: number) => {
		let now = from;
		while (true) {
			const wait = t.guess.nextExpiry(now);
			if (wait === undefined || now + wait > until) return;
			now += wait;
			t.guess.expire(now);
			if (wait === 0 && t.guess.nextExpiry(now) === 0) return;
		}
	};

	it("keeps typed letters, cursor and Enter cover up to 5 s in a slow agent", () => {
		// Steady 3 s per-key lag over 30 keys (5.8 s of typing > 5 s): each echo moves the 5 s limit on to the next key.
		withGuess(60, 8, (t) => {
			t.start(tuiBox("", 60, "❯ "), "codex");
			t.text("a", 10);
			t.feed(tuiBox("a", 60, "❯ "), 50);
			const chars = "bcdefghijklmnopqrstuvwxyz01234";
			const events: { readonly at: number; readonly kind: "key" | "echo"; readonly i: number }[] = [];
			for (let i = 0; i < chars.length; i++) {
				events.push({ at: 200 + i * 200, kind: "key", i });
				events.push({ at: 3_200 + i * 200, kind: "echo", i });
			}
			events.sort((a, b) => a.at - b.at || (a.kind === "echo" ? -1 : 1));
			let now = 50;
			let typed = 0;
			let echoed = 0;
			for (const ev of events) {
				runTimers(t, now, ev.at);
				now = ev.at;
				if (ev.kind === "key") {
					typed = ev.i + 1;
					t.text(chars[ev.i]!, now);
					assert.equal(t.overlayText(), chars.slice(echoed, typed));
				} else {
					echoed = ev.i + 1;
					t.feed(tuiBox(`a${chars.slice(0, echoed)}`, 60, "❯ "), now);
					const left = chars.slice(echoed, typed);
					assert.equal(t.overlayText(), left === "" ? undefined : left);
					if (left !== "") assert.equal(t.guess.overlay()?.cursor.x, 3 + typed);
				}
			}
		});

		// Enter cover stays across a 3 s submit delay and expires by 5 s if ignored.
		withGuess(60, 8, (t) => {
			t.start(tuiBox("", 60, "❯ "), "codex");
			t.text("h", 10);
			t.feed(tuiBox("h", 60, "❯ "), 50);
			t.enter(200);
			runTimers(t, 200, 3_200);
			assert.equal(t.overlayText(), "_");
			runTimers(t, 3_200, 5_200);
			assert.equal(t.guess.overlay(), undefined);
		});
	});

	it("bounds unanswered bursts to 5 s in an agent and 1 s in a shell from the oldest unanswered key", () => {
		// Without an answer, new keys (and Backspace) never push the 5 s agent bound away from the oldest unanswered key.
		withGuess(60, 8, (t) => {
			confirmOne(t);
			t.text("7", 200);
			t.bs(800);
			t.text("8", 900);
			runTimers(t, 900, 5_200);
			assert.equal(t.guess.overlay(), undefined);
		});

		// In a shell, the bound stays at most 1 s from the oldest unanswered key even when more keys arrive.
		withGuess(60, 8, (t) => {
			shell(t);
			t.text("a", 10);
			t.feed("a", 80);
			t.text("7", 200);
			t.text("8", 900);
			runTimers(t, 900, 1_200);
			assert.equal(t.guess.overlay(), undefined);
		});
	});

	it("never covers lines that start with ! on Enter", () => {
		for (const cmd of ["!x", "!!x", " !x"] as const) {
			withGuess(60, 8, (t) => {
				t.start(tuiBox("", 60, ""), "pi");
				let now = 10;
				for (const ch of cmd) {
					t.text(ch, now);
					now += 10;
				}
				t.feed(tuiBox(cmd, 60, ""), 80);
				t.enter(100);
				assert.equal(t.guess.overlay(), undefined, cmd);
			});
		}
	});

	it("ends a pending guess at once on a menu right below the box or removed borders, not on footer updates", () => {
		const contradictions: readonly (readonly [string, (t: ReturnType<typeof create>) => void])[] = [
			["highlighted menu below the box", (t) => t.feed(tuiBox("a", 60, "> ", "\x1b[6;1H\x1b[44mYes\x1b[0m"), 150)],
			["marker menu below the box", (t) => t.feed(tuiBox("a", 60, "> ", "\x1b[6;1H\x1b[36m→ #1\x1b[0m"), 150)],
			["borders removed", (t) => t.feed("\x1b[?25h\x1b[2J\x1b[4;1H> a", 150)],
		];
		for (const [name, contradict] of contradictions) {
			withGuess(60, 10, (t) => {
				confirmOne(t);
				t.text("b", 90);
				assert.equal(t.overlayText(), "b", `${name}: before`);
				contradict(t);
				assert.equal(t.guess.overlay(), undefined, `${name}: cleared at once`);
			});
		}

		// Control: pending guess stays past 1.5 s, across a coloured diff row above, and across Pi's lower footer rows.
		withGuess(60, 10, (c) => {
			c.start(tuiBox("", 60, "> ", "\x1b[8;1HReady"));
			c.text("a", 10);
			c.feed(tuiBox("a", 60, "> ", "\x1b[8;1HReady"), 80);
			c.text("b", 90);
			assert.equal(c.overlayText(), "b");
			const extra =
				"\x1b[2;1H\x1b[42m+ added\x1b[0m\x1b[7;1H\x1b[44m1/500k\x1b[0m\x1b[8;1H\x1b[36m●\x1b[0m Turn 2...";
			c.feed(tuiBox("a", 60, "> ", extra), 1_500);
			assert.equal(c.guess.expire(1_600), false);
			assert.equal(c.overlayText(), "b");
		});
	});
});
