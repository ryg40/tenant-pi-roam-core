// The editor over the page: its tools, its keys, and the words of a mark. What the pointer does is in `stage.tsx`, what an
// act changes in `state.ts`.

import { Modal } from "@earendil-works/elanor-react";
import { useMessages } from "@earendil-works/pi-roam/v1/web";
import { type KeyboardEvent, type RefObject, useEffect, useLayoutEffect, useRef, useState } from "react";
import { liftOut, pixelsOf } from "./draw.ts";
import styles from "./editor.module.css";
import { finish } from "./finish.ts";
import { meantBy, type Press, TOOLS, type Tool } from "./keys.ts";
import { useLive } from "./live.ts";
import { unitOf } from "./marks.ts";
import { messages } from "./messages.ts";
import { type ButtonPress, PressButton } from "./press-button.tsx";
import { type Shown, useSource } from "./source.ts";
import { Stage } from "./stage.tsx";
import {
	add,
	choose,
	chooseNext,
	chosenItem,
	crop,
	type Editing,
	isChanged,
	lift,
	type Mark,
	mirror,
	nextId,
	nudge,
	type Piece,
	type Rect,
	redo,
	remove,
	resize,
	standOf,
	start,
	toBack,
	toFront,
	turn,
	undo,
} from "./state.ts";
import { onStage, type Room, type View, viewOf } from "./view.ts";

/** What a person can do with a rectangle, with a piece, and with a mark. */
const ACTS = {
	rect: ["cut", "copy", "rotate", "mirror", "box", "crop", "remove"],
	piece: ["rotate", "mirror", "front", "back", "remove"],
	mark: ["remove"],
} as const satisfies Record<string, readonly ButtonPress[]>;

/** Draws the editor over the page for `shown`, the picture in the file `picture`. */
export function Editor({
	picture,
	shown,
	onDone,
	onClose,
}: {
	readonly picture: File;
	readonly shown: Shown;
	readonly onDone: (picture: File, note: string) => void;
	readonly onClose: () => void;
}) {
	const { t } = useMessages(messages);
	return (
		// Its owner closes it by taking it away. Escape is a key of the editor.
		<Modal.Root open>
			<Modal.Portal>
				<Modal.Popup
					className={styles.editor}
					data-mark-up=""
					finalFocus={false}
					// Here, as the look of a Pi can give each window its own edge.
					style={{ border: 0, borderRadius: 0 }}
				>
					<Modal.Title className={styles.title}>{t("title")}</Modal.Title>
					{shown === undefined ? null : shown === "unread" ? (
						<div className={styles.unread}>
							<p role="alert">{t("unread")}</p>
							<PressButton onPress={onClose} press="leave" />
						</div>
					) : (
						<Desk image={shown} onClose={onClose} onDone={onDone} picture={picture} />
					)}
				</Modal.Popup>
			</Modal.Portal>
		</Modal.Root>
	);
}

/** The hints that also name keys. A finger does not need them. */
const hasKeys = (hint: string): hint is "select" | "rect" | "item" =>
	hint === "select" || hint === "rect" || hint === "item";

/** The tools and the stage. */
function Desk({
	image,
	picture,
	onDone,
	onClose,
}: {
	readonly image: HTMLImageElement;
	readonly picture: File;
	readonly onDone: (picture: File, note: string) => void;
	readonly onClose: () => void;
}) {
	const { t } = useMessages(messages);
	const source = useSource(image, picture);
	const [editing, live] = useLive(() => start(source.w, source.h));
	const [writing, liveWriting] = useLive<Mark | undefined>(() => undefined);
	const [tool, setTool] = useState<Tool>("select");
	/** What was there when the person was asked whether to leave it: each change takes the question back. */
	const [askedFor, setAskedFor] = useState<Editing>();
	const stage = useRef<HTMLDivElement>(null);
	const place = useRef<HTMLDivElement>(null);
	const room = useRoom(place);
	const isReady = room !== undefined;
	useEffect(() => {
		if (isReady) stage.current?.focus();
	}, [isReady]);

	/** Cuts or copies the chosen rectangle, or copies the chosen piece. */
	const cut = (how: "cut" | "copy") => {
		const before = live.read();
		const { chosen, now } = before;
		const item = chosenItem(before);
		const isCut = how === "cut";
		if (chosen.kind === "rect")
			live.set(lift(before, pieceAt(chosen.rect, nextId(before), isCut, liftOut(source, now, chosen.rect))));
		else if (item?.kind === "piece" && !isCut)
			live.set(lift(before, pieceAt(standOf(item), nextId(before), false, { fill: "", pixels: pixelsOf(item) })));
	};
	const draw = (mark: Mark) => {
		live.set(choose(live.read(), { kind: "nothing" }));
		liveWriting.set(mark);
	};
	/** Keeps the mark with its words; `undefined` drops it. */
	const written = (words: string | undefined) => {
		const mark = liveWriting.read();
		liveWriting.set(undefined);
		if (mark === undefined || words === undefined || (mark.kind === "text" && words === "")) return;
		live.set(add(live.read(), { ...mark, words }));
	};
	/** Takes the tool `next`, or uses it at once on the chosen rectangle. */
	const take = (next: Tool) => {
		const before = live.read();
		const id = nextId(before);
		if (before.chosen.kind === "rect") {
			const { rect } = before.chosen;
			if (next === "box") return draw({ kind: "box", id, rect, words: "" });
			if (next === "text") return draw({ kind: "text", id, at: rect, words: "" });
			if (next === "crop") return live.set(crop(before, rect));
		}
		live.set(choose(before, { kind: "nothing" }));
		setTool(next);
	};
	const leave = () => {
		if (!isChanged(live.read()) || askedFor === live.read()) return onClose();
		setAskedFor(live.read());
	};
	const press = (what: Press) => {
		const before = live.read();
		switch (what) {
			case "cut":
			case "copy":
				return cut(what);
			case "rotate":
			case "mirror":
				if (before.chosen.kind === "rect") cut("cut");
				return live.set((what === "rotate" ? turn : mirror)(live.read()));
			case "front":
				return live.set(toFront(before));
			case "back":
				return live.set(toBack(before));
			case "remove":
				return live.set(remove(before));
			case "undo":
				return live.set(undo(before));
			case "redo":
				return live.set(redo(before));
			case "rectangle":
				setTool("select");
				return live.set(choose(before, { kind: "rect", rect: middlePartOf(before.now.crop) }));
			case "next":
				setTool("select");
				return live.set(chooseNext(before));
			case "leave":
				if (before.chosen.kind !== "nothing") return live.set(choose(before, { kind: "nothing" }));
				return leave();
			case "done": {
				if (!isChanged(before)) return onClose();
				const made = finish(source, before.now);
				return onDone(made.picture, made.note);
			}
			default:
				return take(what);
		}
	};
	const onKeyDown = (event: KeyboardEvent) => {
		const { target, nativeEvent } = event;
		const meant = nativeEvent.isComposing || target instanceof HTMLInputElement ? undefined : meantBy(nativeEvent);
		if (meant === undefined) return;
		// A held key is one press, or a held Escape would answer its own question. Only a step goes on.
		const isHeld = event.repeat && meant.kind === "press";
		// While the pointer draws or moves something, a key would change it below the pointer.
		const isIgnored = isHeld || stage.current?.dataset.busy !== undefined;
		// A button takes the keys that press it.
		if (!isIgnored && target instanceof HTMLButtonElement && (event.key === "Enter" || event.key === " ")) return;
		// Also not for the page below, and no command of it.
		event.preventDefault();
		event.stopPropagation();
		if (isIgnored) return;
		if (meant.kind === "press") return press(meant.press);
		live.set((meant.isResize ? resize : nudge)(live.read(), meant.dx, meant.dy));
	};
	/** After a press of a button, the keys work on the picture again. */
	const pressed = (what: ButtonPress) => {
		stage.current?.focus();
		press(what);
	};

	const { chosen } = editing;
	const item = chosenItem(editing);
	const acts =
		chosen.kind === "rect" ? ACTS.rect : item === undefined ? [] : ACTS[item.kind === "piece" ? "piece" : "mark"];
	const isAsked = askedFor === editing;
	const hint = isAsked ? "leave" : writing !== undefined ? "words" : chosen.kind === "nothing" ? tool : chosen.kind;
	return (
		// biome-ignore lint/a11y/noStaticElementInteractions: it hears the keys of all that is in it
		<div
			className={styles.desk}
			onKeyDown={onKeyDown}
			// A press beside the buttons leaves the focus here, so that the keys still work.
			tabIndex={-1}
		>
			<div className={styles.bar}>
				<div aria-label={t("tools")} className={styles.tools} role="toolbar">
					{TOOLS.map((one) => (
						<PressButton
							aria-description={t(`hint.${one}`)}
							aria-pressed={one === tool}
							hierarchy={one === tool ? "primary" : "secondary"}
							key={one}
							onPress={pressed}
							press={one}
						/>
					))}
				</div>
				<PressButton disabled={editing.past.length === 0} onPress={pressed} press="undo" />
				<PressButton disabled={editing.future.length === 0} onPress={pressed} press="redo" />
				<span className={styles.gap} />
				<PressButton onPress={leave} press="leave" />
				<PressButton hierarchy="primary" onPress={pressed} press="done" />
			</div>
			<div className={styles.place} ref={place}>
				{room === undefined ? null : (
					<Stage
						acts={
							acts.length === 0 ? null : (
								<div aria-label={t("acts")} className={styles.acts} role="toolbar">
									{acts.map((one) => (
										<PressButton key={one} onPress={pressed} press={one} />
									))}
								</div>
							)
						}
						editing={editing}
						label={t("stage")}
						live={live}
						onCut={cut}
						onMark={draw}
						onTool={setTool}
						source={source}
						stage={stage}
						tool={tool}
						view={viewOf(room, editing.now.crop)}
						writing={writing}
					>
						{writing === undefined ? null : (
							<Words
								crop={editing.now.crop}
								mark={writing}
								onWritten={written}
								stage={stage}
								view={viewOf(room, editing.now.crop)}
							/>
						)}
					</Stage>
				)}
			</div>
			<output className={styles.hint} data-asked={isAsked ? "" : undefined}>
				{t(`hint.${hint}`)} {hasKeys(hint) ? <span className={styles.keys}>{t(`keys.${hint}`)}</span> : null}
			</output>
		</div>
	);
}

/** The field for the words of a new mark, at its place. */
function Words({
	mark,
	crop,
	view,
	stage,
	onWritten,
}: {
	readonly mark: Mark;
	readonly crop: Rect;
	readonly view: View;
	readonly stage: RefObject<HTMLDivElement | null>;
	readonly onWritten: (words: string | undefined) => void;
}) {
	const { t } = useMessages(messages);
	const field = useRef<HTMLInputElement>(null);
	// biome-ignore lint/correctness/useExhaustiveDependencies: a mark that follows an open one takes over its field
	useLayoutEffect(() => {
		field.current!.value = "";
		field.current!.focus();
	}, [mark]);
	const at = mark.kind === "box" ? mark.rect : mark.kind === "arrow" ? mark.a : mark.at;
	const { x, y } = onStage({ ...at, w: 0, h: 0 }, crop, view);
	const top = mark.kind === "box" ? y - 23 * unitOf(crop) * view.scale : y;
	return (
		<input
			aria-label={t("words")}
			className={styles.words}
			data-over=""
			onBlur={({ currentTarget }) => {
				// The window lost the focus, not the field: the person comes back to it.
				if (document.activeElement !== currentTarget) onWritten(currentTarget.value.trim());
			}}
			onKeyDown={(event) => {
				if (event.nativeEvent.isComposing || (event.key !== "Enter" && event.key !== "Escape")) return;
				event.preventDefault();
				event.stopPropagation();
				if (event.repeat) return;
				if (event.key === "Escape") onWritten(undefined);
				// The field loses the focus, and so keeps its words.
				stage.current?.focus();
			}}
			placeholder={t("wordsHint")}
			ref={field}
			style={{ "--x": `${x}px`, "--y": `${top}px` } as Record<string, string>}
		/>
	);
}

/** The size of `place`, as it is now. */
function useRoom(place: RefObject<HTMLDivElement | null>): Room | undefined {
	const [room, setRoom] = useState<Room>();
	useLayoutEffect(() => {
		const read = () => setRoom({ w: place.current!.clientWidth, h: place.current!.clientHeight });
		read();
		const watch = new ResizeObserver(read);
		watch.observe(place.current!);
		return () => watch.disconnect();
	}, [place]);
	return room;
}

function pieceAt(from: Rect, id: number, isCut: boolean, look: Pick<Piece, "fill" | "pixels">): Piece {
	return { kind: "piece", id, from, x: from.x, y: from.y, turns: 0, isMirrored: false, isCut, ...look };
}

/** The rectangle that a key puts on the part `crop`. */
function middlePartOf({ x, y, w, h }: Rect): Rect {
	const [width, height] = [Math.ceil(w * 0.3), Math.ceil(h * 0.3)];
	return { x: Math.round(x + (w - width) / 2), y: Math.round(y + (h - height) / 2), w: width, h: height };
}
