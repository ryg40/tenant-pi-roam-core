// A page that an agent wrote as HTML, drawn in its place in the chat: as high as its content up to a limit, with a switch
// to its code, copy, and a larger view. What it may do, and which browser shows its code until a person asks for the
// page, is in `html-frame.ts`: it is HTML and CSS only.

import type { MarkdownCodeBlockProps } from "@earendil-works/elanor-markdown/react";
import { Modal } from "@earendil-works/elanor-react";
import { useMessages, useSheet } from "@earendil-works/pi-roam/v1/web";
import { type ReactNode, type RefObject, useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from "react";
import { CopyButton } from "./copy-button.tsx";
import {
	type ChatLook,
	drawsAtOnce,
	FRAME_SANDBOX,
	type FrameFit,
	frameDocument,
	heightIn,
	pageNonce,
} from "./html-frame.ts";
import styles from "./html-page.module.css";
import { type PageTree, pageTree } from "./html-tree.ts";
import look from "./look.module.css";
import { messages } from "./messages.ts";

/** Whether a block of code is a page to draw: HTML, and written to its end. */
export function isHtmlPage({ language, open }: MarkdownCodeBlockProps): boolean {
	return language === "html" && !open;
}

/**
 * An answer that is a whole HTML document and nothing else, as a block of code: `open` until its end is there. `undefined`
 * for any other answer.
 */
export function htmlAnswer(text: string): MarkdownCodeBlockProps | undefined {
	if (!/^\s*(?:<!doctype html\b[^>]*>\s*)?<html[\s>]/i.test(text)) return undefined;
	return { code: text.trim(), language: "html", open: !/<\/html>\s*$/i.test(text) };
}

/** The page of `html`. `children` is its code, as the chat shows code. */
export function HtmlPage({ html, children }: { readonly html: string; readonly children: ReactNode }) {
	const { t } = useMessages(messages);
	const box = useRef<HTMLDivElement>(null);
	const [isAsked, setIsAsked] = useState(drawsAtOnce);
	const [showsCode, setShowsCode] = useState(false);
	const wasSeen = useWasSeen(box);
	const isDrawn = isAsked && wasSeen;
	const chat = useChatLook(box, isDrawn);
	const nonce = pageNonce();
	// Read once it is in view, and not at each new word of the answer.
	const page = useMemo(() => (isDrawn ? pageTree(html) : undefined), [isDrawn, html]);
	const sheet = useSheet();
	const name = useId();
	if (nonce === undefined) return children;
	const isTooMuch = isDrawn && page === undefined;
	const isCode = !isAsked || isTooMuch || showsCode;
	/** Whether the button changes between the page and its code, and not asks for the page. */
	const isSwitch = isAsked && !isTooMuch;
	const title = t(isTooMuch ? "htmlTooMuch" : page?.hasScripts ? "htmlNoScripts" : "htmlPage");
	const shown = page === undefined || chat === undefined ? undefined : { page, chat, nonce };
	return (
		<div className={styles.block} data-hc-html={isCode ? "code" : "page"} ref={box}>
			<div className={styles.head}>
				<span className={styles.kind}>{title}</span>
				{/* One button for both, so that the keyboard is still on it after the press. */}
				<button
					aria-disabled={isTooMuch || undefined}
					aria-pressed={isSwitch ? showsCode : undefined}
					className={isSwitch ? `${look.button} ${look.quiet}` : look.button}
					data-hc-fold=""
					data-hc-html-code={isSwitch ? "" : undefined}
					data-hc-html-draw={isSwitch ? undefined : ""}
					onClick={() => (isSwitch ? setShowsCode(!showsCode) : setIsAsked(true))}
					type="button"
				>
					{t(isSwitch ? "htmlCode" : "htmlDraw")}
				</button>
				{shown === undefined ? null : (
					<>
						{/* The code has a button of its own to copy it. */}
						{showsCode ? null : <CopyButton className={look.quiet} compact label={t("htmlCopy")} value={html} />}
						<button
							className={`${look.button} ${look.quiet}`}
							data-hc-html-larger=""
							onClick={() => sheet.open(name)}
							type="button"
						>
							{t("htmlLarger")}
						</button>
					</>
				)}
			</div>
			{isCode ? children : null}
			{/* Hidden and not gone: what the person opened in the page stays open. */}
			<div className={styles.place} hidden={isCode}>
				{shown === undefined ? null : <Frame {...shown} fit="inline" />}
			</div>
			{shown === undefined ? null : (
				<Modal.Root onOpenChange={(next) => (next ? sheet.open(name) : sheet.close())} open={sheet.isOpen(name)}>
					<Modal.Portal>
						<Modal.Backdrop />
						<Modal.Viewport>
							<Modal.Popup
								className={`${look.look} ${styles.large}`}
								data-hc-html-large=""
								// It stands outside of the chat, which can be light on a dark page.
								style={{ colorScheme: shown.chat.dark ? "dark" : "light" }}
							>
								<div className={styles.head}>
									<Modal.Title className={styles.kind}>{title}</Modal.Title>
									<Modal.Close className={`${look.button} ${look.quiet}`}>{t("dismiss")}</Modal.Close>
								</div>
								<Frame {...shown} fit="large" />
							</Modal.Popup>
						</Modal.Viewport>
					</Modal.Portal>
				</Modal.Root>
			)}
		</div>
	);
}

function Frame({
	page,
	chat,
	nonce,
	fit,
}: {
	readonly page: PageTree;
	readonly chat: ChatLook;
	readonly nonce: string;
	readonly fit: FrameFit;
}) {
	const { t } = useMessages(messages);
	const frame = useRef<HTMLIFrameElement>(null);
	const [height, setHeight] = useState<number>();
	// Before the browser runs the frame's script: it tells the height of a page that does not change one time only.
	useLayoutEffect(() => {
		const heard = ({ source, data }: MessageEvent) => {
			if (source === null || source !== frame.current?.contentWindow) return;
			const told = heightIn(data);
			if (told !== undefined) setHeight(told);
		};
		window.addEventListener("message", heard);
		return () => window.removeEventListener("message", heard);
	}, []);
	const text = useMemo(() => frameDocument(page, chat, fit, nonce), [page, chat, fit, nonce]);
	return (
		<iframe
			className={styles.frame}
			data-hc-html-frame={fit}
			ref={frame}
			referrerPolicy="no-referrer"
			sandbox={FRAME_SANDBOX}
			srcDoc={text}
			style={fit === "inline" ? { blockSize: height } : undefined}
			title={t("htmlPage")}
		/>
	);
}

/** Whether `box` was in view at some time. */
function useWasSeen(box: RefObject<HTMLElement | null>): boolean {
	const [wasSeen, setWasSeen] = useState(false);
	useEffect(() => {
		if (wasSeen || box.current === null) return;
		const watch = new IntersectionObserver((entries) => {
			if (entries.some(({ isIntersecting }) => isIntersecting)) setWasSeen(true);
		});
		watch.observe(box.current);
		return () => watch.disconnect();
	}, [box, wasSeen]);
	return wasSeen;
}

/** The colours and the type of the chat at `box`, read once it `isNeeded` and again when the person changes the theme. */
function useChatLook(box: RefObject<HTMLElement | null>, isNeeded: boolean): ChatLook | undefined {
	const [chat, setChat] = useState<ChatLook>();
	useLayoutEffect(() => {
		if (!isNeeded) return;
		const read = () => {
			if (box.current === null) return;
			const { backgroundColor, color, fontFamily, outlineColor } = getComputedStyle(box.current);
			// The style sheet gives the outline a colour only to tell this.
			setChat({ dark: outlineColor === "rgb(0, 0, 0)", background: backgroundColor, color, font: fontFamily });
		};
		read();
		const system = matchMedia("(prefers-color-scheme: dark)");
		const theme = new MutationObserver(read);
		system.addEventListener("change", read);
		theme.observe(document.documentElement, { attributeFilter: ["data-color-scheme"] });
		return () => {
			system.removeEventListener("change", read);
			theme.disconnect();
		};
	}, [box, isNeeded]);
	return chat;
}
