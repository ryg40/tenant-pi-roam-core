// The panel beside the terminals: the page of another plugin, drawn by its registered app (as `pane-view.tsx` does), with
// its place in the window's address, or an artifact, drawn by a component of `tenant.artifacts` (`stored-page.ts`). It
// stays mounted while it does not show, so what the person typed in it stays too.

import { ButtonLink, EmptyState, IconButton } from "@earendil-works/elanor-react";
import {
	Apps,
	CloseIcon,
	CommandScope,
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
import { type CSSProperties, type MouseEvent, type RefObject, useEffect, useRef } from "react";
import { type Beside, type BesidePage, besideAt, ownPath, STORED_PAGES } from "./beside.ts";
import styles from "./beside-panel.module.css";
import { usePanelWidth } from "./beside-width.ts";
import { Boundary } from "./boundary.tsx";
import { ArtifactWidth, BesideShown, BesideWidth } from "./hold.ts";
import type { Keyboard } from "./keyboard.ts";
import { messages } from "./messages.ts";
import { isPlainClick, type PageAt, pageAt } from "./pane-view.tsx";
import { SplitPage } from "./stored-page.ts";

/** The panel with `page`, and the divider before it. */
export function BesidePanel({
	page,
	shown,
	inPanel,
	onPage,
	onLink,
	onClose,
}: {
	readonly page: Beside;
	/** Whether the tab in view has a coordinator, and the window room for the panel. */
	readonly shown: boolean;
	readonly inPanel: Keyboard["inPanel"];
	/** The page goes to another piece, or a link in it to another page for the panel. */
	readonly onPage: (to: BesidePage, how: "push" | "replace") => void;
	/** A link in the page to another page of this Pi. Answers whether the window takes it. */
	readonly onLink: (to: PageAt) => boolean;
	readonly onClose: () => void;
}) {
	const apps = useRegistry(Apps)?.byId;
	const app = apps?.get(page.app)?.value;
	const Artifact = useComponent(SplitPage);
	const text = useMessageText();
	const linkHref = useLinkHref();
	const { t } = useMessages(messages);
	const panel = useRef<HTMLElement>(null);
	const { width, share, moved, onPointerDown, onKeyDown } = usePanelWidth(
		panel,
		page.kind === "page" ? BesideWidth : ArtifactWidth,
	);
	useFocusByPress(panel);
	const [, setShown] = usePageSlot(BesideShown);
	useEffect(() => {
		if (!shown) return;
		setShown(page.app);
		return () => setShown(null);
	}, [shown, page.app, setShown]);
	const onClick = (event: MouseEvent) => {
		const link = event.target instanceof Element ? event.target.closest("a") : null;
		if (link === null || !isPlainClick(event) || link.target !== "" || link.hasAttribute("download")) return;
		const to = pageAt(link.href, linkHref("/"));
		if (to === undefined) return;
		const beside = besideAt(to.app, to.piece);
		if (beside !== undefined) onPage(beside, "push");
		else if (!onLink(to)) return;
		event.preventDefault();
	};
	const head = (
		<header className={styles.head}>
			<span className={styles.title}>{app && text(app.title)}</span>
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
		</header>
	);
	const missing =
		apps === undefined ? null : (
			<Instead hook="missing" text={t("noPlugin", page.app.slice(0, page.app.lastIndexOf(".")))} />
		);
	const failed = <Instead hook="failed" text={t("pageFailed")} />;
	return (
		<>
			{/* biome-ignore lint/a11y/useSemanticElements: a focusable separator is the ARIA pattern for a splitter; <hr> takes no focus. */}
			<div
				{...inPanel}
				aria-label={t("besideWidth")}
				aria-orientation="vertical"
				aria-valuemax={share.most}
				aria-valuemin={share.least}
				aria-valuenow={share.now}
				className={styles.divider}
				data-hc-beside-divider=""
				data-moved={moved === undefined ? undefined : ""}
				hidden={!shown}
				onKeyDown={onKeyDown}
				onPointerDown={onPointerDown}
				role="separator"
				style={moved === undefined ? undefined : { transform: `translateX(${moved}px)` }}
				tabIndex={0}
			/>
			<aside
				{...inPanel}
				aria-label={app && text(app.title)}
				className={styles.panel}
				data-hc-artifact={page.kind === "artifact" ? page.slug : undefined}
				data-hc-beside={page.app}
				hidden={!shown}
				ref={panel}
				style={width === undefined ? undefined : ({ "--beside-width": `${width}px` } as CSSProperties)}
			>
				{page.kind === "page" || Artifact === undefined ? head : null}
				<div className={styles.page} onClickCapture={onClick}>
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
										<Artifact
											key={page.slug}
											onBack={() => onPage(STORED_PAGES, "push")}
											onClose={onClose}
											slug={page.slug}
										/>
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
									<Hosted
										app={app}
										onPiece={(piece, how) => onPage({ ...page, piece }, how)}
										piece={page.piece}
									/>
								</Boundary>
							</CommandScope>
						</InHostedView>
					)}
				</div>
			</aside>
		</>
	);
}

/**
 * A frame in `panel` gets the focus only by a press in it or by Tab, so the keys that the person types go on to the
 * terminal. This counts for each kind of page: the list of the stored pages draws the same frame as an artifact. The page
 * never sees a press inside a frame, so what counts is whether the pointer is over it.
 */
function useFocusByPress(panel: RefObject<HTMLElement | null>): void {
	useEffect(() => {
		/**
		 * The last key, while it is a Tab that moved the focus nowhere yet. A frame of another process gets the focus some time
		 * after the key, so this waits for the next key or focus, not for a time.
		 */
		let tab: KeyboardEvent | undefined;
		const onKey = (event: KeyboardEvent) => {
			tab = event.key === "Tab" ? event : undefined;
		};
		const onFocus = () => {
			tab = undefined;
		};
		const onLeave = (event: FocusEvent) => {
			// Each element that loses the focus comes by here too.
			if (event.target !== window) return;
			// A Tab that a terminal took moves nothing.
			const isTab = tab?.defaultPrevented === false;
			tab = undefined;
			// The page knows a moment later which element has the focus. `keyboard.ts` looks one moment after that, so it never
			// takes a frame that loses the focus here for what the person used last.
			setTimeout(() => {
				const frame = document.activeElement;
				if (!(frame instanceof HTMLIFrameElement) || panel.current?.contains(frame) !== true) return;
				if (!isTab && !frame.matches(":hover")) frame.blur();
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
	}, [panel]);
}

/** Why there is no page. */
function Instead({ hook, text }: { readonly hook: "missing" | "failed"; readonly text: string }) {
	return (
		<EmptyState.Root data-hc-beside-instead={hook}>
			<EmptyState.Body>
				<EmptyState.Copy>
					<EmptyState.Title level={2}>{text}</EmptyState.Title>
				</EmptyState.Copy>
			</EmptyState.Body>
		</EmptyState.Root>
	);
}

function Hosted({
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
	return <Page focus={null} path={[]} root={null} route={route} />;
}
