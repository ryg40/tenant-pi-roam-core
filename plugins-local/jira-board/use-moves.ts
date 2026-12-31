// Optimistic card moves: overlays, notes, phases, choose-way state, remote move tracking, and sendMove.

import { useAction, useMessages } from "@earendil-works/pi-roam/v1/web";
import { type RefObject, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import type { CardOverlay } from "./board-logic.ts";
import type { CardNote, CardPhase, ChooseState } from "./card-view.tsx";
import type { MoveRequest } from "./carry.ts";
import type { HeldBoard } from "./hold.ts";
import { messages } from "./messages.ts";
import { type FlightKind, measureCardRects } from "./motion.ts";
import type { Board, Outcome } from "./own.ts";
import { type Ended, siteSeen, useWrite, whyNot } from "./use-write.ts";

/** Move state and handlers returned by `useMoves`. */
export type MovesState = {
	readonly overlays: ReadonlyMap<string, CardOverlay>;
	readonly notes: ReadonlyMap<string, CardNote>;
	readonly phases: ReadonlyMap<string, CardPhase>;
	readonly choosing: ReadonlyMap<string, ChooseState>;
	readonly prevRectsRef: RefObject<Map<string, DOMRect> | null>;
	readonly pendingFlightsRef: RefObject<Map<string, FlightKind>>;
	/** Moves a card. The card says what became of it; the answer is for one who sent it from elsewhere, as the chat. */
	readonly sendMove: (args: MoveRequest) => Promise<Ended<Outcome>>;
	readonly dismissNote: (key: string) => void;
	readonly chooseWay: (key: string, wayId: string) => void;
	readonly closeChoose: (key: string) => void;
	/** Takes the choice off the card and says nothing: the person has to choose elsewhere, as in the chat. */
	readonly moveChoose: (key: string) => void;
};

const TAKEN_MS = 250;
const REMOTE_MS = 6000;
const OWN_GRACE_MS = 3500;

/** Manages optimistic board moves, failure notes, multi-status choices, and remote move highlights. */
export function useMoves({
	held,
	board,
	at,
	online,
	rootRef,
	schedule,
	setLiveText,
}: {
	readonly held: HeldBoard;
	readonly board: Board;
	/** When the board was read. */
	readonly at: number;
	readonly online: boolean;
	readonly rootRef: RefObject<HTMLDivElement | null>;
	readonly schedule: (fn: () => void, ms: number) => void;
	readonly setLiveText: (text: string) => void;
}): MovesState {
	const { t } = useMessages(messages);
	const { send } = useWrite(held);
	const { overlap: readAgain } = useAction(held);
	const boardRef = useRef(board);
	const atRef = useRef(at);
	/** The time of the board when it was asked for again after a lost link; `null`: it was not. */
	const askedAtRef = useRef<number | null>(null);
	const overlaysRef = useRef<ReadonlyMap<string, CardOverlay>>(new Map());
	const prevRectsRef = useRef<Map<string, DOMRect> | null>(null);
	const pendingFlightsRef = useRef<Map<string, FlightKind>>(new Map());
	const serverColumnsRef = useRef<Map<string, string> | null>(null);
	const ownMovedRef = useRef<Map<string, number>>(new Map());
	const seqRef = useRef(0);
	const keySeqRef = useRef<Map<string, number>>(new Map());

	const [overlays, setOverlays] = useState<ReadonlyMap<string, CardOverlay>>(() => new Map());
	const [takenKeys, setTakenKeys] = useState<ReadonlySet<string>>(() => new Set());
	const [remoteKeys, setRemoteKeys] = useState<ReadonlySet<string>>(() => new Set());
	const [notes, setNotes] = useState<ReadonlyMap<string, CardNote>>(() => new Map());

	useLayoutEffect(() => {
		boardRef.current = board;
		atRef.current = at;
	}, [board, at]);

	useLayoutEffect(() => {
		overlaysRef.current = overlays;
	}, [overlays]);

	const columnNameOf = useCallback(
		(id: string) => boardRef.current.columns.find((col) => col.id === id)?.name ?? id,
		[],
	);

	// Track server-side column changes to fly cards and mark moves made outside this page as "Moved in Jira".
	useLayoutEffect(() => {
		const next = new Map<string, string>();
		const now = Date.now();
		for (const [key, until] of ownMovedRef.current) {
			if (until < now) ownMovedRef.current.delete(key);
		}
		const prev = serverColumnsRef.current;
		if (prev !== null) {
			const newlyRemote: string[] = [];
			for (const ticket of board.tickets) {
				next.set(ticket.key, ticket.column);
				const before = prev.get(ticket.key);
				if (before === undefined || before === ticket.column) continue;
				if (ownMovedRef.current.has(ticket.key) || overlays.has(ticket.key)) continue;
				newlyRemote.push(ticket.key);
				pendingFlightsRef.current.set(ticket.key, "remote");
			}
			if (newlyRemote.length > 0) {
				setRemoteKeys((current) => {
					const copy = new Set(current);
					for (const key of newlyRemote) copy.add(key);
					return copy;
				});
				const first = newlyRemote[0];
				const ticket = board.tickets.find((item) => item.key === first);
				if (first !== undefined && ticket !== undefined) {
					setLiveText(t("liveMovedRemote", first, columnNameOf(ticket.column)));
				}
				schedule(() => {
					setRemoteKeys((current) => {
						const copy = new Set(current);
						for (const key of newlyRemote) copy.delete(key);
						return copy;
					});
				}, REMOTE_MS);
			}
		} else {
			for (const ticket of board.tickets) next.set(ticket.key, ticket.column);
		}
		serverColumnsRef.current = next;
	}, [board.tickets, overlays, schedule, setLiveText, t, columnNameOf]);

	// A move whose answer went with the link: the board is read again, and then the card stands where Jira has it.
	const hasLost = useMemo(() => [...notes.values()].some((note) => note.isLost), [notes]);
	useEffect(() => {
		if (!hasLost || !online) return;
		void readAgain((ctx) => held.plain.again(ctx)).then(({ kind }) => {
			if (kind === "done") askedAtRef.current = atRef.current;
		});
	}, [hasLost, online, held, readAgain]);
	useEffect(() => {
		if (askedAtRef.current === null || askedAtRef.current === at) return;
		askedAtRef.current = null;
		setNotes((current) => new Map([...current].filter(([, note]) => !note.isLost)));
	}, [at]);

	const phases = useMemo(() => {
		const map = new Map<string, CardPhase>();
		for (const key of remoteKeys) map.set(key, "remote");
		for (const key of takenKeys) map.set(key, "taken");
		for (const [key, overlay] of overlays) {
			if (overlay.kind === "pending") map.set(key, "pending");
		}
		return map;
	}, [overlays, takenKeys, remoteKeys]);

	const choosing = useMemo(() => {
		const map = new Map<string, ChooseState>();
		for (const [key, overlay] of overlays) {
			if (overlay.kind === "choose") {
				map.set(key, { columnName: columnNameOf(overlay.toColumn), ways: overlay.ways });
			}
		}
		return map;
	}, [overlays, columnNameOf]);

	const captureRectsNow = useCallback(() => {
		if (rootRef.current !== null) prevRectsRef.current = measureCardRects(rootRef.current);
	}, [rootRef]);

	/** Ends a move that needs words: the card goes where the board has it, and carries `note`. */
	const endWith = useCallback((key: string, flight: FlightKind, note: CardNote) => {
		ownMovedRef.current.set(key, Date.now() + OWN_GRACE_MS);
		pendingFlightsRef.current.set(key, flight);
		setOverlays((current) => {
			const copy = new Map(current);
			copy.delete(key);
			return copy;
		});
		setNotes((current) => {
			const copy = new Map(current);
			copy.set(key, note);
			return copy;
		});
	}, []);

	const bringBack = useCallback(
		(key: string, note: CardNote) => {
			endWith(key, "revert", note);
			setLiveText(`${key}: ${note.text}`);
		},
		[endWith, setLiveText],
	);

	const sendMove = useCallback(
		async (args: MoveRequest) => {
			const seq = ++seqRef.current;
			keySeqRef.current.set(args.key, seq);
			ownMovedRef.current.set(args.key, Date.now() + 60_000);
			if (args.releaseRect !== undefined) {
				if (prevRectsRef.current === null) prevRectsRef.current = new Map();
				prevRectsRef.current.set(args.key, args.releaseRect);
			} else {
				captureRectsNow();
			}
			pendingFlightsRef.current.set(args.key, "settle");

			// Clear any previous note on this card as a new attempt starts.
			setNotes((current) => {
				if (!current.has(args.key)) return current;
				const copy = new Map(current);
				copy.delete(args.key);
				return copy;
			});
			setOverlays((current) => {
				const copy = new Map(current);
				copy.set(args.key, {
					kind: "pending",
					seq,
					toColumn: args.column,
					beside: args.beside,
					seen: args.seen,
				});
				return copy;
			});

			const { key, column, seen, way, beside } = args;
			const move = { key, column, seen, way, beside };
			const ended = await send((ctx) => held.plain.move({ site: siteSeen(held), move }, ctx));

			// Ignore answers from an older overlapping move on the same card.
			if (keySeqRef.current.get(args.key) !== seq) return ended;
			captureRectsNow();

			if (ended.kind !== "done") {
				const isLost = ended.kind === "lost";
				bringBack(key, { tone: isLost ? "warning" : "negative", text: whyNot(ended, t) ?? "", isLost });
				return ended;
			}

			const outcome = ended.value;
			switch (outcome.kind) {
				case "done": {
					ownMovedRef.current.set(args.key, Date.now() + OWN_GRACE_MS);
					setOverlays((current) => {
						const copy = new Map(current);
						copy.delete(args.key);
						return copy;
					});
					setTakenKeys((current) => {
						const copy = new Set(current);
						copy.add(args.key);
						return copy;
					});
					setLiveText(t("liveMoved", args.key, columnNameOf(args.column)));
					schedule(() => {
						setTakenKeys((current) => {
							const copy = new Set(current);
							copy.delete(args.key);
							return copy;
						});
					}, TAKEN_MS);
					break;
				}
				case "choose": {
					setOverlays((current) => {
						const copy = new Map(current);
						copy.set(args.key, {
							kind: "choose",
							seq,
							toColumn: args.column,
							beside: args.beside,
							seen: args.seen,
							ways: outcome.ways,
						});
						return copy;
					});
					setLiveText(t("liveChoose", args.key, columnNameOf(args.column)));
					break;
				}
				case "refused":
					bringBack(args.key, {
						tone: "negative",
						text: t("trouble", outcome.trouble.why, outcome.trouble.detail),
						isLost: false,
					});
					break;
				case "needs":
					bringBack(args.key, { tone: "warning", text: t("noteNeeds", outcome.fields), isLost: false });
					break;
				case "changed":
					bringBack(args.key, { tone: "warning", text: t("noteChanged"), isLost: false });
					break;
				case "unplaced": {
					// The move itself is done: the card stays in the new column.
					const text = t("noteUnplaced", outcome.trouble.why, outcome.trouble.detail);
					endWith(args.key, "settle", { tone: "warning", text, isLost: false });
					setLiveText(`${t("liveMoved", args.key, columnNameOf(args.column))} ${text}`);
					break;
				}
				case "unknown":
					bringBack(args.key, { tone: "warning", text: t("noteUnknown"), isLost: false });
					break;
				case "made":
				case "moved":
					// Only a new ticket and a comment end so.
					break;
				default:
					outcome satisfies never;
			}
			return ended;
		},
		[held, send, captureRectsNow, bringBack, endWith, schedule, setLiveText, t, columnNameOf],
	);

	const dismissNote = useCallback((key: string) => {
		setNotes((current) => {
			if (!current.has(key)) return current;
			const copy = new Map(current);
			copy.delete(key);
			return copy;
		});
	}, []);

	const chooseWay = useCallback(
		(key: string, wayId: string) => {
			const existing = overlaysRef.current.get(key);
			if (existing === undefined || existing.kind !== "choose") return;
			void sendMove({
				key,
				column: existing.toColumn,
				seen: existing.seen,
				way: wayId,
				beside: existing.beside,
			});
		},
		[sendMove],
	);

	const moveChoose = useCallback(
		(key: string) => {
			captureRectsNow();
			pendingFlightsRef.current.set(key, "revert");
			setOverlays((current) => {
				const existing = current.get(key);
				if (existing === undefined || existing.kind !== "choose") return current;
				const copy = new Map(current);
				copy.delete(key);
				return copy;
			});
		},
		[captureRectsNow],
	);

	const closeChoose = useCallback(
		(key: string) => {
			moveChoose(key);
			setLiveText(t("liveReturned", key));
		},
		[moveChoose, setLiveText, t],
	);

	return {
		overlays,
		notes,
		phases,
		choosing,
		prevRectsRef,
		pendingFlightsRef,
		sendMove,
		dismissNote,
		chooseWay,
		closeChoose,
		moveChoose,
	};
}
