// The keys of the editor: one table from a key to what it does, and how a button writes its key.

/** The tools, in the order of their buttons. */
export const TOOLS = ["select", "box", "arrow", "text", "crop"] as const;
export type Tool = (typeof TOOLS)[number];

/** What a person does with the chosen rectangle or piece. */
export type Act = "cut" | "copy" | "rotate" | "mirror" | "front" | "back" | "remove";

export type Press =
	| Tool
	| Act
	/** Puts a rectangle on the picture. */
	| "rectangle"
	/** Chooses the next thing that stands on the picture. */
	| "next"
	| "undo"
	| "redo"
	/** One step back, and at last out of the editor. */
	| "leave"
	| "done";

/** The first key of each press is the one that its button shows. V, R, Z, T and C are the keys of satty. */
const KEYS: Readonly<Record<string, Press>> = {
	v: "select",
	r: "box",
	z: "arrow",
	t: "text",
	c: "crop",
	" ": "rectangle",
	n: "next",
	"mod+x": "cut",
	"mod+c": "copy",
	o: "rotate",
	m: "mirror",
	f: "front",
	b: "back",
	delete: "remove",
	backspace: "remove",
	"mod+z": "undo",
	"mod+y": "redo",
	"mod+shift+z": "redo",
	enter: "done",
	escape: "leave",
};

/** The way of each arrow key. */
const WAYS: Readonly<Record<string, readonly [number, number]>> = {
	ArrowLeft: [-1, 0],
	ArrowRight: [1, 0],
	ArrowUp: [0, -1],
	ArrowDown: [0, 1],
};

/** What a press of a key means: a press of the table, or a step with an arrow key. */
export type Meant =
	| { readonly kind: "press"; readonly press: Press }
	| { readonly kind: "step"; readonly dx: number; readonly dy: number; readonly isResize: boolean };

/** The step of an arrow key, and with Ctrl, in pixels of the picture. */
const STEP = 10;
const FINE = 1;

type Key = Pick<KeyboardEvent, "key" | "ctrlKey" | "metaKey" | "altKey" | "shiftKey">;

/** Whether the key that makes a copy of a drag is held. */
export function isMod({ ctrlKey, metaKey }: Pick<Key, "ctrlKey" | "metaKey">): boolean {
	return ctrlKey || metaKey;
}

export function meantBy(event: Key): Meant | undefined {
	if (event.altKey) return undefined;
	const way = WAYS[event.key];
	if (way !== undefined) {
		const step = isMod(event) ? FINE : STEP;
		return { kind: "step", dx: way[0] * step, dy: way[1] * step, isResize: event.shiftKey };
	}
	const name = `${isMod(event) ? "mod+" : ""}${event.shiftKey ? "shift+" : ""}${event.key.toLowerCase()}`;
	const press = Object.hasOwn(KEYS, name) ? KEYS[name] : undefined;
	return press === undefined ? undefined : { kind: "press", press };
}

const isApple = () => /^(Mac|iPhone|iPad)/.test(navigator.platform);

const NAMES: Readonly<Record<string, string>> = { delete: "Del", escape: "Esc", enter: "Enter" };

/** The key of `press` as its button writes it: `text` for a person, `aria` for `aria-keyshortcuts`. */
export function keyOf(press: Press): { readonly text: string; readonly aria: string } {
	const [key = ""] = Object.entries(KEYS).find(([, one]) => one === press) ?? [];
	const last = key.split("+").at(-1)!;
	const name = NAMES[last] ?? last.toUpperCase();
	if (last === key) return { text: name, aria: last.length === 1 ? name : last[0]!.toUpperCase() + last.slice(1) };
	return isApple() ? { text: `⌘${name}`, aria: `Meta+${name}` } : { text: `Ctrl ${name}`, aria: `Control+${name}` };
}
