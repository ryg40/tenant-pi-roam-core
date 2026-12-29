// Clipboard writes of programs in a terminal's output (OSC 52: `ESC ] 52 ; c ; <base64> BEL`, or `ESC \` at its end),
// across the pieces that the output comes in. A read (`?`) is never answered, and what is no whole, valid write is
// dropped. The terminal itself (`ghostty.ts`) tells the page of none of them.

/** The longest text of a write, in bytes, as in Herdr; a longer one is dropped. */
const TEXT_MAX = 1 << 20;

/** The longest sequence kept: the text in base64, and what is before it. */
const SEQUENCE_MAX = Math.ceil(TEXT_MAX / 3) * 4 + 32;

const BEL = 0x07;
const CAN = 0x18;
const SUB = 0x1a;
const ESC = 0x1b;
const BACKSLASH = 0x5c;
const RBRACKET = 0x5d;
/** What begins the other strings of a terminal after ESC: DCS, SOS, PM and APC. Their text is no sequence. */
const STRINGS: ReadonlySet<number> = new Set([0x50, 0x58, 0x5e, 0x5f]);

const ascii = new TextDecoder("latin1");
/** Keeps a byte order mark: it is part of the text. */
const utf8 = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true });

/** Finds the writes in the output of one terminal, and gives the text of each to `write`. */
export class Osc52 {
	readonly #write: (text: string) => void;
	#state: "text" | "escape" | "string" = "text";
	/** The open OSC sequence, as it came; `undefined` outside of one. */
	#sequence: Uint8Array[] | undefined;
	#length = 0;

	constructor(write: (text: string) => void) {
		this.#write = write;
	}

	/** Forgets a sequence under way: what follows is another screen's output. */
	reset(): void {
		this.#state = "text";
		this.#sequence = undefined;
	}

	/** Reads the next `bytes` of the output. */
	feed(bytes: Uint8Array): void {
		let at = 0;
		while (at < bytes.length) {
			switch (this.#state) {
				case "text": {
					const next = bytes.indexOf(ESC, at);
					if (next < 0) return;
					this.#state = "escape";
					at = next + 1;
					break;
				}
				case "escape":
					this.#escaped(bytes[at++]!);
					break;
				case "string": {
					let end = at;
					while (end < bytes.length && !endsString(bytes[end]!)) end++;
					this.#keep(bytes.subarray(at, end));
					if (end < bytes.length) this.#stopped(bytes[end]!);
					at = end + 1;
					break;
				}
			}
		}
	}

	/** The byte after ESC: the end of the open sequence, or a new one, which drops the open one. */
	#escaped(byte: number): void {
		if (byte === BACKSLASH) {
			this.#finish();
			return;
		}
		this.#sequence = byte === RBRACKET ? [] : undefined;
		this.#length = 0;
		if (byte === RBRACKET || STRINGS.has(byte)) this.#state = "string";
		else if (byte !== ESC) this.#state = "text";
	}

	/** A byte that can end a string: only an OSC sequence ends with BEL. */
	#stopped(byte: number): void {
		if (byte === ESC) this.#state = "escape";
		else if (byte !== BEL) this.reset();
		else if (this.#sequence !== undefined) this.#finish();
	}

	#keep(bytes: Uint8Array): void {
		if (this.#sequence === undefined) return;
		this.#length += bytes.length;
		if (this.#length > SEQUENCE_MAX) this.#sequence = [];
		else this.#sequence.push(bytes);
	}

	#finish(): void {
		const sequence = this.#sequence;
		this.reset();
		if (sequence === undefined || this.#length > SEQUENCE_MAX) return;
		const text = sequence.map((part) => ascii.decode(part)).join("");
		// To the clipboard, as in Herdr: no target, `c`, or a cut buffer; the primary selection is none.
		const encoded = /^52;(?:|[cpqs0-7]*[c0-7][cpqs0-7]*);([A-Za-z0-9+/=]*)$/.exec(text)?.[1];
		const written = encoded === undefined ? undefined : decoded(encoded);
		if (written !== undefined) this.#write(written);
	}
}

/** Whether `byte` ends or breaks off a string. */
function endsString(byte: number): boolean {
	return byte === ESC || byte === BEL || byte === CAN || byte === SUB;
}

/** The text that `encoded` is, "" for none, which empties the clipboard; `undefined` when it is no valid text. */
function decoded(encoded: string): string | undefined {
	try {
		const bytes = Uint8Array.from(atob(encoded), (character) => character.charCodeAt(0));
		return bytes.length > TEXT_MAX ? undefined : utf8.decode(bytes);
	} catch {
		return undefined;
	}
}
