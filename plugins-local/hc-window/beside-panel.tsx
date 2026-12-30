// The panel beside or over the terminals: the page of another plugin, drawn by its registered app (as `pane-view.tsx`
// does), with its place in the window's address, or an artifact, drawn by a component of `tenant.artifacts`
// (`stored-page.ts`). It stays mounted while it does not show, so what the person typed in it stays too.

import { Button, ButtonLink, EmptyState, IconButton } from "@earendil-works/elanor-react";
import {
	Apps,
	CloseIcon,
	CommandScope,
	DockToRightIcon,
	OpenInNewIcon,
	type RegisteredApp,
	useComponent,
	useHostedRoute,
	useLinkHref,
	useMessages,
	useMessageText,
	usePageSlot,
	useRegistry,
} from "@earendil-works/pi-roam/v1/web";
import { InHostedView } from "@earendil-works/pi-roam/v1/web/kit";
import {
	type CSSProperties,
	type MouseEvent,
	memo,
	type RefObject,
	useCallback,
	useEffect,
	useRef,
	useState,
} from "react";
import { type Beside, type BesidePage, besideAt, ownPath, type PagePlace, STORED_PAGES } from "./beside.ts";
import styles from "./beside-panel.module.css";
import { Boundary } from "./boundary.tsx";
import { Divider } from "./divider.tsx";
import { HeadPlace } from "./head-place.ts";
import { ArtifactWidth, BesideShown, BesideWidth, HalfWidth } from "./hold.ts";
import type { Keyboard } from "./keyboard.ts";
import { messages } from "./messages.ts";
import { isPlainClick, type PageAt, pageAt } from "./pane-view.tsx";
import { CONTENT_REM, usePanelWidth } from "./panel-width.ts";
import { SplitPage } from "./stored-page.ts";

/** Shared empty path so `Hosted` never passes a fresh array to a memoized hosted page. */
const EMPTY_PATH: readonly never[] = [];

/** The panel with `page`, and the divider before it. */
export const BesidePanel = memo(function BesidePanel({
	page,
	place,
	shown,
	used,
	inPanel,
	terminals,
	halfWidth = HalfWidth,
	onPage,
	onLink,
	onClose,
	onStolen,
}: {
	readonly page: Beside;
	/** Where it stands now: a page for half of the screen is over all terminals in a window without the room. */
	readonly place: PagePlace;
	/** Whether the panel shows now. */
	readonly shown: boolean;
	/** Whether the last thing that the person used is in the panel. */
	readonly used: boolean;
	readonly inPanel: Keyboard["inPanel"];
	/** What gives the panel its room. */
	readonly terminals: RefObject<HTMLElement | null>;
	/** Where the width of a page at half of the screen is kept. */
	readonly halfWidth?: typeof HalfWidth;
	/** The page goes to another piece, or a link in it to another page for the panel. */
	readonly onPage: (to: BesidePage, how: "push" | "replace") => void;
	/** A link in the page to another page of this Pi. Answers whether the window takes it. */
	readonly onLink: (to: PageAt) => boolean;
	readonly onClose: () => void;
	/** A frame in the page took the focus from `from` by itself, and has it no more. The window has its own rule. */
	readonly onStolen?: (from: HTMLElement) => void;
}) {
	const apps = useRegistry(Apps)?.byId;
	const app = apps?.get(page.app)?.value;
	const Artifact = useComponent(SplitPage);
	const text = useMessageText();
	const linkHref = useLinkHref();
	const { t } = useMessages(messages);
	const panel = useRef<HTMLElement>(null);
	const [headPlace, setHeadPlace] = useState<HTMLElement | null>(null);
	const slot = page.kind === "artifact" ? ArtifactWidth : place === "half" ? halfWidth : BesideWidth;
	const width = usePanelWidth(panel, slot, {
		at: "end",
		giver: terminals,
		keeps: CONTENT_REM,
		least: CONTENT_REM,
		most: Number.POSITIVE_INFINITY,
	});
	useFocusByPress(panel, onStolen);
	const [, setShown] = usePageSlot(BesideShown);
	useEffect(() => {
		if (!shown) return;
		setShown(page.app);
		return () => setShown(null);
	}, [shown, page.app, setShown]);
	const onClick = useCallback(
		(event: MouseEvent) => {
			const link = event.target instanceof Element ? event.target.closest("a") : null;
			if (link === null || !isPlainClick(event) || link.target !== "" || link.hasAttribute("download")) return;
			const to = pageAt(link.href, linkHref("/"));
			if (to === undefined) return;
			const beside = besideAt(to.app, to.piece, page.kind === "page" ? page.place : place);
			if (beside !== undefined) onPage(beside, "push");
			else if (!onLink(to)) return;
			event.preventDefault();
		},
		[linkHref, page, place, onPage, onLink],
	);
	const onBack = useCallback(() => onPage(STORED_PAGES, "push"), [onPage]);
	const onPiece = useCallback(
		(piece: readonly string[], how: "push" | "replace") => {
			if (page.kind === "page") onPage({ ...page, piece }, how);
		},
		[onPage, page],
	);
	const head = (
		<header className={styles.head} data-tenant-page="">
			<span className={styles.title} data-tenant-title="">
				{app && text(app.title)}
			</span>
			<span className={styles.own} ref={setHeadPlace} />
			{app === undefined ? null : (
				<ButtonLink
					aria-label={t("openAlone")}
					data-hc-beside-alone=""
					density="compact"
					hierarchy="tertiary"
					href={linkHref(ownPath(page))}
					iconStart={<OpenInNewIcon />}
					title={t("openAlone")}
				/>
			)}
			{place === "beside" ? (
				<IconButton
					aria-label={t("closeBeside")}
					data-hc-beside-close=""
					density="compact"
					hierarchy="tertiary"
					onClick={onClose}
					title={t("closeBeside")}
				>
					<CloseIcon />
				</IconButton>
			) : (
				<Button
					data-hc-beside-close=""
					density="compact"
					hierarchy="secondary"
					iconStart={<DockToRightIcon />}
					onClick={onClose}
					title={t("foldBack")}
				>
					{t("fold")}
				</Button>
			)}
		</header>
	);
	const missing =
		apps === undefined ? null : (
			<Instead hook="missing" text={t("noPlugin", page.app.slice(0, page.app.lastIndexOf(".")))} />
		);
	const failed = <Instead hook="failed" text={t("pageFailed")} />;
	return (
		<>
			<Divider
				hidden={!shown || place === "full"}
				inPanel={inPanel}
				label={t("besideWidth")}
				of="beside"
				width={width}
			/>
			<aside
				{...inPanel}
				aria-label={app && text(app.title)}
				className={styles.panel}
				data-hc-artifact={page.kind === "artifact" ? page.slug : undefined}
				data-hc-beside={page.app}
				// A page that acts by itself, for example after an answer, reads it: the person may be typing in a terminal.
				data-hc-beside-used={shown && used ? "" : undefined}
				data-hc-place={place}
				hidden={!shown}
				ref={panel}
				style={width.width === undefined ? undefined : ({ "--beside-width": `${width.width}px` } as CSSProperties)}
			>
				{page.kind === "page" || Artifact === undefined ? head : null}
				<div
					className={styles.page}
					data-hc-beside-page=""
					onClickCapture={onClick}
					// It gets the focus when it opens over the terminals, and the keys of the browser then scroll it.
					tabIndex={place === "beside" ? undefined : -1}
				>
					{page.kind === "artifact" ? (
						Artifact === undefined ? (
							missing
						) : (
							<InHostedView>
								<CommandScope>
									<Boundary
										at={page.slug}
										instead={
											<>
												{head}
												{failed}
											</>
										}
										what="an artifact"
									>
										<Artifact key={page.slug} onBack={onBack} onClose={onClose} slug={page.slug} />
									</Boundary>
								</CommandScope>
							</InHostedView>
						)
					) : app === undefined ? (
						missing
					) : (
						<InHostedView>
							<CommandScope>
								<Boundary at={page} instead={failed} what={`the page ${page.app}`}>
									<HeadPlace.Provider value={headPlace}>
										<Hosted app={app} onPiece={onPiece} piece={page.piece} />
									</HeadPlace.Provider>
								</Boundary>
							</CommandScope>
						</InHostedView>
					)}
				</div>
			</aside>
		</>
	);
});

/**
 * A frame in `panel` gets the focus only by a press in it or by Tab, so the keys that the person types go on to the
 * terminal. This counts for each kind of page: the list of the stored pages draws the same frame as an artifact. The page
 * never sees a press inside a frame, so what counts is whether the pointer is over it.
 */
function useFocusByPress(panel: RefObject<HTMLElement | null>, onStolen?: (from: HTMLElement) => void): void {
	useEffect(() => {
		/**
		 * The last key, while it is a Tab that moved the focus nowhere yet. A frame of another process gets the focus some time
		 * after the key, so this waits for the next key or focus, not for a time.
		 */
		let tab: KeyboardEvent | undefined;
		/** What lost the focus, until something of this page gets it. */
		let from: EventTarget | null = null;
		const onKey = (event: KeyboardEvent) => {
			tab = event.key === "Tab" ? event : undefined;
		};
		const onFocus = () => {
			tab = undefined;
			from = null;
		};
		const onLeave = (event: FocusEvent) => {
			// Each element that loses the focus comes by here too.
			if (event.target !== window) {
				from = event.target;
				return;
			}
			// A Tab that a terminal took moves nothing.
			const isTab = tab?.defaultPrevented === false;
			tab = undefined;
			// The page knows a moment later which element has the focus. `keyboard.ts` looks one moment after that, so it never
			// takes a frame that loses the focus here for what the person used last.
			setTimeout(() => {
				const frame = document.activeElement;
				if (!(frame instanceof HTMLIFrameElement) || panel.current?.contains(frame) !== true) return;
				if (isTab || frame.matches(":hover")) return;
				frame.blur();
				if (from instanceof HTMLElement) onStolen?.(from);
			});
		};
		window.addEventListener("keydown", onKey, true);
		window.addEventListener("focusin", onFocus, true);
		window.addEventListener("blur", onLeave, true);
		return () => {
			window.removeEventListener("keydown", onKey, true);
			window.removeEventListener("focusin", onFocus, true);
			window.removeEventListener("blur", onLeave, true);
		};
	}, [panel, onStolen]);
}

/** Why there is no page. */
const Instead = memo(function Instead({ hook, text }: { readonly hook: "missing" | "failed"; readonly text: string }) {
	return (
		<EmptyState.Root data-hc-beside-instead={hook} data-tenant-empty="">
			<EmptyState.Body>
				<EmptyState.Copy>
					<EmptyState.Title level={2}>{text}</EmptyState.Title>
				</EmptyState.Copy>
			</EmptyState.Body>
		</EmptyState.Root>
	);
});

const Hosted = memo(function Hosted({
	app,
	piece,
	onPiece,
}: {
	readonly app: RegisteredApp;
	readonly piece: readonly string[];
	readonly onPiece: (piece: readonly string[], how: "push" | "replace") => void;
}) {
	const route = useHostedRoute(app.route, piece, onPiece);
	const { component: Page } = app;
	return <Page focus={null} path={EMPTY_PATH} root={null} route={route} />;
});
