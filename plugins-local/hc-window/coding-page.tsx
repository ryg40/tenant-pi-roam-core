// A chat of Coding with a page beside it or over it, in the panel and with the divider of the window. The address has the
// page behind the chat (`codingTarget`). Both stay mounted while they do not show: the text in a box and the scroll place
// survive.

import { CodingApp } from "@earendil-works/pi-roam/v1/coding";
import { navigate, redirect, useCommand, useLinkHref, useNarrowViewport } from "@earendil-works/pi-roam/v1/web";
import {
	type ReactNode,
	type RefObject,
	useCallback,
	useEffect,
	useLayoutEffect,
	useMemo,
	useRef,
	useState,
} from "react";
import { type BesidePage, besideAt, besideOf, pageIn, withPage } from "./beside.ts";
import { BesidePanel } from "./beside-panel.tsx";
import styles from "./coding.module.css";
import { agentPath, chatPath, codingTarget } from "./coding-route.ts";
import { FoldPage } from "./commands.ts";
import { CodingHalfWidth, WindowApp } from "./hold.ts";
import type { Live, Space, Terminal } from "./own.ts";
import { CHOOSE_NOTES, NotesApp, notesPieceFor } from "./pages.ts";
import { isPlainClick, isShiftClick, type PageAt, pageAt, viewOfPage } from "./pane-view.tsx";
import { CONTENT_REM, useRem } from "./panel-width.ts";

/** The title bar, and what "Pages" opens. */
const BAR = "[data-title-bar], [data-title-bar-panel]";

/** The chat `children` at the address `chat`, and the pages that were open beside it. */
export function ChatAndPage({
	chat,
	page,
	live,
	now,
	children,
}: {
	readonly chat: readonly string[];
	readonly page: BesidePage | undefined;
	readonly live: Live | undefined;
	/** The agent of the chat, while it is there. */
	readonly now: { readonly agent: Pick<Terminal, "address" | "folder">; readonly space: Space } | undefined;
	readonly children: ReactNode;
}) {
	const row = useRef<HTMLDivElement>(null);
	const left = useRef<HTMLDivElement>(null);
	const [pages, setPages] = useState<readonly BesidePage[]>([]);
	const nextPages = page === undefined || pages.includes(page) ? pages : withPage(pages, page);
	if (nextPages !== pages) setPages(nextPages);
	/** The page that showed last: the key that folds it opens it again. */
	const [last, setLast] = useState(page);
	if (page !== undefined && page !== last) setLast(page);
	const narrow = useNarrowViewport();
	const isShort = useIsShort(row);
	const place = page !== undefined && (narrow || isShort) ? "full" : page?.place;
	const isFull = place === "full";
	/** Whether the last thing that the person used is in the page. */
	const [usesPage, setUsesPage] = useState(false);

	const open = (to: BesidePage) => {
		setUsesPage(false);
		navigate(chatPath(chat, to));
	};
	const fold = useCallback(() => navigate(chatPath(chat)), [chat]);
	const pieceNow = (app: string) =>
		app === NotesApp
			? now === undefined
				? CHOOSE_NOTES
				: notesPieceFor(now.space, now.agent, [])
			: pageIn(pages, app)?.piece;
	const reopen = last && (() => open({ ...last, piece: pieceNow(last.app) ?? last.piece }));
	useCommand(FoldPage, page === undefined ? reopen : fold);
	useBarLinks(({ app, piece }, at) => {
		const own = pieceNow(app);
		const to = besideAt(app, piece.length === 0 && own !== undefined ? own : piece, at);
		if (to !== undefined) open(to);
		return to !== undefined;
	});

	const onPage = useCallback(
		(to: BesidePage, how: "push" | "replace") => (how === "push" ? navigate : redirect)(chatPath(chat, to)),
		[chat],
	);
	// A folded page can still go to another piece of its own by itself. The address is not about it.
	const onFoldedPage = useCallback((to: BesidePage) => setPages((before) => withPage(before, to)), []);
	const linked = useRef({ live, page });
	useLayoutEffect(() => {
		linked.current = { live, page };
	});
	/** A link in the page to an agent or a project goes to its chat, and the page stays. */
	const onLink = useCallback((to: PageAt): boolean => {
		const { live, page } = linked.current;
		if (to.app === CodingApp) {
			const target = codingTarget(to.piece);
			if (target === undefined || target.page !== undefined) return false;
			navigate(chatPath(target.chat, page));
			return true;
		}
		const address = to.app === WindowApp ? to.piece.join("/") : viewOfPage(to)?.address;
		const agent = live?.terminals.find((one) => one.address === address);
		if (agent?.group == null) return false;
		navigate(agentPath(agent.address, page));
		return true;
	}, []);
	const inPanel = useMemo(
		() => ({ onPointerDownCapture: () => setUsesPage(true), onFocusCapture: () => setUsesPage(true) }),
		[],
	);
	const leavesPage = () => setUsesPage(false);
	return (
		<div className={styles.beside} ref={row}>
			<div
				className={styles.chat}
				data-hc-covered={isFull ? "" : undefined}
				onFocusCapture={leavesPage}
				onPointerDownCapture={leavesPage}
				ref={left}
			>
				{children}
			</div>
			{nextPages.map((one) => {
				const shown = one.app === page?.app;
				return (
					<BesidePanel
						halfWidth={CodingHalfWidth}
						inPanel={inPanel}
						key={one.app}
						onClose={fold}
						onLink={onLink}
						onStolen={giveBack}
						onPage={shown ? onPage : onFoldedPage}
						page={one}
						place={(shown && place) || "half"}
						shown={shown}
						terminals={left}
						used={shown && (isFull || usesPage)}
					/>
				);
			})}
		</div>
	);
}

/** Who types in the chat types on while a page loads. */
const giveBack = (from: HTMLElement) => from.focus({ preventScroll: true });

/** Whether `row` has no room for the chat and a page: each needs 20rem. */
function useIsShort(row: RefObject<HTMLElement | null>): boolean {
	const rem = useRem();
	const [isShort, setIsShort] = useState(false);
	useLayoutEffect(() => {
		const look = () => setIsShort(row.current!.clientWidth < 2 * CONTENT_REM * rem);
		look();
		const observer = new ResizeObserver(look);
		observer.observe(row.current!);
		return () => observer.disconnect();
	}, [row, rem]);
	return isShort;
}

/**
 * Hands a press on a link of the title bar or of "Pages" to `onBar`, as the right rail does it: a click for half of the
 * screen, one with Shift for all of it. `onBar` answers whether it took the link; if not, the link works as anywhere.
 */
function useBarLinks(onBar: (to: PageAt, at: "half" | "full") => boolean): void {
	const linkHref = useLinkHref();
	const latest = useRef(onBar);
	useLayoutEffect(() => {
		latest.current = onBar;
	});
	useEffect(() => {
		const onClick = (event: MouseEvent) => {
			if (event.defaultPrevented || !(isPlainClick(event) || isShiftClick(event))) return;
			// The panel of "Pages" can be gone by now: the path is that of the press.
			const path = event.composedPath().filter((one) => one instanceof Element);
			const link = path.find((one) => one instanceof HTMLAnchorElement);
			if (link === undefined || !path.some((one) => one.matches(BAR))) return;
			const to = pageAt(link.href, linkHref("/"));
			// The link to a page that can stand beside a coordinator is one to the window.
			const beside = to?.app === WindowApp ? besideOf(to.piece) : undefined;
			const asked = beside?.kind === "page" ? beside : to;
			if (asked === undefined || !latest.current(asked, isShiftClick(event) ? "full" : "half")) return;
			event.preventDefault();
			// A key looks for its command from the focus outwards, and the bar is not in the chat's view. With the focus on
			// nothing the view hears it. A click by a key has no press before it, and Tab goes on from the link.
			if (event.detail > 0 && document.activeElement instanceof HTMLElement) document.activeElement.blur();
		};
		// Below the listener of the base, which would follow the link, and after the bar's own, which closes its panel.
		document.body.addEventListener("click", onClick);
		return () => document.body.removeEventListener("click", onClick);
	}, [linkHref]);
}
