// CodeMirror 6 editor view, commands and Markdown grammar for `TextEditor` (`./text-editor.ts`): loaded on demand
// through a lazy chunk when a shared text opens, while `@codemirror/state` stays eager for `TextSession`/`TextClient`.
// No runtime imports from Pi Roam's base modules: esbuild keeps the chunk self-contained without splitting `/v1`.

import { defaultKeymap, history, historyKeymap } from "@codemirror/commands";
import { markdown } from "@codemirror/lang-markdown";
import { HighlightStyle, syntaxHighlighting } from "@codemirror/language";
import {
	Annotation,
	type ChangeSet,
	Compartment,
	EditorState,
	type Extension,
	type Range,
	StateEffect,
	StateField,
	Transaction,
} from "@codemirror/state";
import { Decoration, type DecorationSet, EditorView, keymap, WidgetType } from "@codemirror/view";
import { tags } from "@lezer/highlight";
import type { ShownCursor, TextSession } from "../../../things/text-session.ts";

/** Inputs `mountTextEditor` needs from `TextEditor`. */
export type TextEditorMount = {
	readonly element: HTMLElement;
	readonly session: TextSession;
	readonly language: "markdown" | "plain";
	readonly writable: boolean;
	readonly label: string;
	readonly nameOf: (cursor: ShownCursor) => string;
	readonly onClearRefusal: () => void;
	readonly onRefused: (error: unknown) => void;
	readonly onCursors: (cursors: readonly ShownCursor[]) => void;
};

/** A mounted CodeMirror editor over a shared text, updated in place by `TextEditor`. */
export type MountedTextEditor = {
	setWritable(writable: boolean): void;
	setLabel(label: string): void;
	drawCursors(): void;
	destroy(): void;
};

/** Marks the transactions the session made (others' edits, corrections): they are not the person's edits. */
const FromSession = Annotation.define<boolean>();

/** Whether the person may type: reconfigured as Write comes and goes. */
const READ_ONLY = new Compartment();

/** The name a screen reader gives the editor: reconfigured as it changes (the page's language), keeping the editor. */
const LABEL = new Compartment();

/** Others' cursors, as the session places them now. */
const setCursors = StateEffect.define<readonly ShownCursor[]>();

/** The colours cursors take, by client number: the design tokens' message senders'. */
const COLOURS = 6;

/** Mounts CodeMirror into `options.element`'s shadow root and binds it to `options.session`. */
export function mountTextEditor(options: TextEditorMount): MountedTextEditor {
	const { element, session, language, writable, label, nameOf, onClearRefusal, onRefused, onCursors } = options;
	// CodeMirror's styles go into a shadow root's adopted style sheets: in the document they would be an inline
	// `<style>`, which the page's CSP (`style-src 'self'`) refuses. The design tokens (custom properties) and fonts
	// still reach in.
	const shadow = element.shadowRoot ?? shadowOf(element);
	const holder = element.ownerDocument.createElement("div");
	// CSSOM, not a style attribute: the CSP allows the one, not the other (so do CodeMirror's own styles). The editor
	// fills its box and scrolls in it: a long text never grows the page.
	holder.style.height = "100%";
	shadow.append(holder);
	const view: EditorView = new EditorView({
		parent: holder,
		root: shadow,
		state: EditorState.create({
			doc: session.text,
			extensions: [
				EditorState.lineSeparator.of("\n"),
				READ_ONLY.of(readOnly(writable)),
				EditorView.lineWrapping,
				LABEL.of(labelled(label)),
				history(),
				keymap.of([...defaultKeymap, ...historyKeymap]),
				language === "markdown" ? [markdown(), syntaxHighlighting(MARKDOWN_COLOURS)] : [],
				cursorsField(nameOf),
				THEME,
				EditorView.updateListener.of((update) => {
					for (const transaction of update.transactions) {
						if (!transaction.docChanged || transaction.annotation(FromSession) === true) continue;
						onClearRefusal();
						const correction = session.edit(transaction.changes);
						// No dispatch inside an update: the correction follows on the next microtask.
						if (correction !== undefined) queueMicrotask(() => apply(view, correction));
					}
					if (update.selectionSet || update.docChanged) {
						const { anchor, head } = update.state.selection.main;
						session.select(anchor, head);
					}
				}),
			],
		}),
	});
	// Others' cursors placed now, and their agents' sessions named.
	const placeCursors = () => {
		const cursors = session.cursors();
		onCursors(cursors);
		view.dispatch({ effects: setCursors.of(cursors) });
	};
	session.listen({
		changes: (changes) => {
			apply(view, changes);
			placeCursors();
		},
		cursors: placeCursors,
		// The view shows the text as the owner kept it (the refused edit taken back); the words say why.
		refused: onRefused,
	});
	placeCursors();
	return {
		setWritable: (next) => view.dispatch({ effects: READ_ONLY.reconfigure(readOnly(next)) }),
		setLabel: (next) => view.dispatch({ effects: LABEL.reconfigure(labelled(next)) }),
		drawCursors: () => view.dispatch({ effects: setCursors.of(session.cursors()) }),
		destroy: () => {
			session.listen(undefined);
			view.destroy();
			holder.remove();
		},
	};
}

/**
 * `element`'s shadow root, made with the editor's default box: as high as its parent (`:host`, which any rule of the
 * page for the element outweighs: a class setting a height wins).
 */
function shadowOf(element: HTMLElement): ShadowRoot {
	const shadow = element.attachShadow({ mode: "open" });
	const host = new CSSStyleSheet();
	host.replaceSync(":host { display: block; height: 100%; }");
	shadow.adoptedStyleSheets = [host];
	return shadow;
}

/** The editor's name for screen readers. */
function labelled(label: string): Extension {
	return EditorView.contentAttributes.of({ "aria-label": label });
}

/** The editor's read-only state for a person who may write (`writable`) or not. */
function readOnly(writable: boolean): Extension {
	return EditorState.readOnly.of(!writable);
}

/** Applies the session's `changes` to `view`: not the person's edits, and no step of their undo history. */
function apply(view: EditorView, changes: ChangeSet): void {
	view.dispatch({ changes, annotations: [FromSession.of(true), Transaction.addToHistory.of(false)] });
}

/** Others' cursors as decorations: a selection's stretch tinted, a caret with its name (`nameOf`) above it. */
function cursorsField(nameOf: (cursor: ShownCursor) => string): StateField<DecorationSet> {
	return StateField.define<DecorationSet>({
		create: () => Decoration.none,
		update: (cursors, transaction) => {
			for (const effect of transaction.effects)
				if (effect.is(setCursors)) return decorationsOf(effect.value, nameOf);
			// The person's own edits move them until the session places them again.
			return transaction.docChanged ? cursors.map(transaction.changes) : cursors;
		},
		provide: (field) => EditorView.decorations.from(field),
	});
}

/** `cursors` as decorations, sorted as CodeMirror takes them. */
function decorationsOf(cursors: readonly ShownCursor[], nameOf: (cursor: ShownCursor) => string): DecorationSet {
	const ranges: Range<Decoration>[] = [];
	for (const cursor of cursors) {
		const colour = (cursor.client % COLOURS) + 1;
		const from = Math.min(cursor.anchor, cursor.head);
		const to = Math.max(cursor.anchor, cursor.head);
		// Classes, not style attributes: the page's CSP refuses those.
		if (to > from)
			ranges.push(Decoration.mark({ class: `pi-roam-text-tint pi-roam-text-colour-${colour}` }).range(from, to));
		ranges.push(Decoration.widget({ widget: new Caret(nameOf(cursor), colour), side: 1 }).range(cursor.head));
	}
	return Decoration.set(ranges, true);
}

/** Someone's caret: a bar in their colour (1 to `COLOURS`) with their name over it. */
class Caret extends WidgetType {
	readonly name: string;
	readonly colour: number;

	constructor(name: string, colour: number) {
		super();
		this.name = name;
		this.colour = colour;
	}

	override eq(other: Caret): boolean {
		return other.name === this.name && other.colour === this.colour;
	}

	toDOM(): HTMLElement {
		const caret = document.createElement("span");
		caret.className = `pi-roam-text-caret pi-roam-text-colour-${this.colour}`;
		caret.dataset.textCaret = this.name;
		const name = document.createElement("span");
		name.className = "pi-roam-text-caret-name";
		name.textContent = this.name;
		caret.append(name);
		return caret;
	}

	override ignoreEvent(): boolean {
		return true;
	}
}

/** The colour classes: each sets `--pi-roam-text-colour` to one of the design tokens' message senders' colours. */
const COLOUR_CLASSES = Object.fromEntries(
	Array.from({ length: COLOURS }, (_, i) => [
		`.pi-roam-text-colour-${i + 1}`,
		{ "--pi-roam-text-colour": `var(--semantic-color-text-message-sender-${i + 1})` },
	]),
);

/** Markdown's marks in the design tokens' code colours: headings and strong text bold, emphasis italic, links. */
const MARKDOWN_COLOURS = HighlightStyle.define([
	{ tag: tags.heading, fontWeight: "bold", color: "var(--semantic-color-text-code-keyword)" },
	{ tag: tags.strong, fontWeight: "bold" },
	{ tag: tags.emphasis, fontStyle: "italic" },
	{ tag: tags.strikethrough, textDecoration: "line-through" },
	{ tag: [tags.link, tags.url], color: "var(--semantic-color-text-link)" },
	{ tag: tags.monospace, color: "var(--semantic-color-text-code-string)" },
	{
		tag: [tags.processingInstruction, tags.contentSeparator, tags.list, tags.quote],
		color: "var(--semantic-color-text-code-punctuation)",
	},
	{ tag: tags.comment, color: "var(--semantic-color-text-code-comment)" },
]);

/** The editor's look: Elanor's code font and colours, the carets' names over their bars. */
const THEME: Extension = EditorView.theme({
	"&": {
		height: "100%",
		color: "var(--semantic-color-text-primary)",
		backgroundColor: "transparent",
	},
	"&.cm-focused": { outline: "none" },
	// On the content and its lines, not only the scroller: the page's own type rules reach editable elements.
	".cm-content, .cm-line": {
		fontFamily: "var(--semantic-typography-code-primary-font-family)",
		fontSize: "var(--semantic-typography-code-primary-font-size)",
		lineHeight: "var(--semantic-typography-code-primary-line-height)",
	},
	// The content fills the editor: a tap below the last line places the caret there.
	".cm-content": { caretColor: "var(--semantic-color-text-primary)", minHeight: "100%" },
	".cm-scroller": { overflow: "auto" },
	...COLOUR_CLASSES,
	".pi-roam-text-tint": { backgroundColor: "color-mix(in srgb, var(--pi-roam-text-colour) 20%, transparent)" },
	".pi-roam-text-caret": {
		position: "relative",
		borderLeft: "2px solid var(--pi-roam-text-colour)",
		marginLeft: "-1px",
		marginRight: "-1px",
	},
	".pi-roam-text-caret-name": {
		position: "absolute",
		bottom: "100%",
		left: "-2px",
		padding: "0 4px",
		borderRadius: "var(--semantic-dimension-radius-small)",
		backgroundColor: "var(--pi-roam-text-colour)",
		color: "var(--semantic-color-text-on-primary-fill)",
		fontFamily: "var(--semantic-font-family-ui)",
		fontSize: "var(--semantic-typography-ui-label-font-size)",
		lineHeight: "var(--semantic-typography-ui-label-line-height)",
		whiteSpace: "nowrap",
		pointerEvents: "none",
		userSelect: "none",
	},
});
