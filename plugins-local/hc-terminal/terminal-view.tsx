// One terminal on the page: a head with its address and title, the screen with what is told over it, what is wrong, and
// on a touch screen the keys that its keyboard lacks. A hidden tab detaches, so it holds no size, and attaches again
// when shown.

import { Button, ButtonLink, Notice } from "@earendil-works/elanor-react";
import {
	Apps,
	CommandScope,
	type PlainAccess,
	useAction,
	useCommandTakes,
	useErrorText,
	useLinkHref,
	useMessages,
	usePageSlot,
	usePopup,
	useRegistry,
} from "@earendil-works/pi-roam/v1/web";
import { type DragEvent, useEffect, useLayoutEffect, useRef, useState } from "react";
import { useClipboardRead } from "./clipboard-read.ts";
import { CopyOnSelect, ProgramsCopy } from "./copy-switch.tsx";
import { ShowTypedAtOnce } from "./echo-switch.tsx";
import engine from "./engine/terminal.module.css";
import type { StickyModifiers } from "./engine/typed-change.ts";
import { filesApp } from "./files-app.ts";
import { FilesStrip } from "./files-strip.tsx";
import { terminalPath, useShown } from "./hold.ts";
import { type Kept, kept, pageKeyNow, stopKept } from "./kept.ts";
import { KeyRow, NONE, useTouchScreen } from "./key-row.tsx";
import { LinkStrip, useHrefOf } from "./link-strip.tsx";
import type { ShownLink } from "./links.ts";
import { messages, type Words } from "./messages.ts";
import type { HcTerminals } from "./own.ts";
import { pastedFiles, useSentFiles } from "./sent-files.ts";
import { MENU_EVENT, type MenuRequest, TerminalMenu } from "./terminal-menu.tsx";
import styles from "./terminal-page.module.css";
import {
	COPY_NONE,
	type CopyStatus,
	isAddressCutOff,
	ownerOf,
	type Standing,
	TerminalSession,
	type TerminalViewSink,
} from "./terminal-session.ts";

const CONNECTING: Standing = { kind: "connecting" };

/** The terminal at `address`. */
export function TerminalView({
	address,
	terminals,
	drawer,
}: {
	readonly address: string;
	readonly terminals: PlainAccess<typeof HcTerminals>;
	/** A drawer shows the selection action above the screen and keeps no hidden viewer. */
	readonly drawer?: (selection: TerminalSession | undefined) => void;
}) {
	const { t } = useMessages(messages);
	const errorText = useErrorText();
	const linkHref = useLinkHref();
	const touch = useTouchScreen();
	const shown = useShown();
	const page = useRef<HTMLDivElement>(null);
	const host = useRef<HTMLDivElement>(null);
	const field = useRef<HTMLTextAreaElement>(null);
	const session = useRef<TerminalSession | undefined>(undefined);
	// As a kept terminal stands, so that its return draws the view one time. The marks on the page do not come from here.
	const [standing, setStanding] = useState<Standing>(() => kept.peek(address)?.standing ?? CONNECTING);
	const [isCutOff, setCutOff] = useState(() => isAddressCutOff(address));
	const [title, setTitle] = useState(() => kept.peek(address)?.title ?? "");
	const [selected, setSelected] = useState(false);
	const [offersCopy, setOffersCopy] = useState(false);
	const [copyStatus, setCopyStatus] = useState<CopyStatus>(COPY_NONE);
	const [copyOnSelect] = usePageSlot(CopyOnSelect);
	const copyOnSelectRef = useRef(copyOnSelect);
	const [programsCopy] = usePageSlot(ProgramsCopy);
	const programsCopyRef = useRef(programsCopy);
	const [menu, setMenu] = useState<MenuRequest>();
	const menuPopup = usePopup();
	const { onOpenChange: showMenu } = menuPopup;
	const [showTyped] = usePageSlot(ShowTypedAtOnce);
	const showTypedRef = useRef(showTyped);
	const [pasteNote, setPasteNote] = useState<string>();
	/** Counts "Attach again": each is a new session. */
	const [attempt, setAttempt] = useState(0);
	const [modifiers, setModifiers] = useState<StickyModifiers>(NONE);
	// Read when a key comes, and taken then.
	const held = useRef(modifiers);
	const { overlap } = useAction(terminals);
	const run = useRef(overlap);
	const commandTakes = useCommandTakes();
	const takes = useRef(commandTakes);
	const [link, setLink] = useState<ShownLink>();
	const hrefOf = useHrefOf(address);
	const href = useRef(hrefOf);
	// The page of the files knows only the terminals of this machine.
	const filed = useRegistry(Apps)?.byId.has(filesApp) === true && !address.includes("/");
	const showsFiles = useRef(filed);
	const { sent, missed, send, sendWithoutFolder, refuse, dismiss } = useSentFiles(address, terminals, session);
	const [dropping, setDropping] = useState(false);
	const label = t("input");
	const labelRef = useRef(label);
	const focusRef = useRef(() => {});
	const pasted = useRef<{
		readonly send: typeof send;
		readonly paste: () => void;
		readonly pressCtrlV: (bytes: Uint8Array, app: string) => boolean;
		readonly openMenu: (at: { readonly x: number; readonly y: number }) => void;
	}>({ send, paste: () => {}, pressCtrlV: () => false, openMenu: () => {} });
	useLayoutEffect(() => {
		run.current = overlap;
		takes.current = commandTakes;
		copyOnSelectRef.current = copyOnSelect;
		programsCopyRef.current = programsCopy;
		showTypedRef.current = showTyped;
		session.current?.setShowTyped(showTyped);
		href.current = hrefOf;
		showsFiles.current = filed;
		labelRef.current = label;
		field.current?.setAttribute("aria-label", label);
	});
	const over = isOver(standing);
	// A program that ended needs no new session when the tab shows again: the last screen stays.
	const attached = shown || over;
	// Clear copy notices when switching to another terminal; keep a hidden-page notice across a visibility detach.
	useLayoutEffect(() => {
		void address;
		setCopyStatus(COPY_NONE);
	}, [address]);
	// Layout effect: the screen and its field must be in the DOM before paint and before `hc-window` gives focus.
	useLayoutEffect(() => {
		// "Attach again" counts here too.
		void attempt;
		if (!attached) {
			field.current = null;
			session.current = undefined;
			return;
		}
		const marked = page.current!;
		const container = host.current!;
		let now = CONNECTING;
		const mark = () => markPage(marked, now, isAddressCutOff(address));
		const stand = (next: Standing) => {
			now = next;
			mark();
			setStanding(next);
		};
		const showCutOff = (isCutOff: boolean) => {
			mark();
			setCutOff(isCutOff);
		};
		const expected = createdOf(container);
		const view: TerminalViewSink = {
			attach: (ctx) => terminals.attach({ address }, ctx),
			run: () => run.current,
			modifiers: () => {
				const now = held.current;
				if (now.ctrl || now.alt) {
					held.current = NONE;
					setModifiers(NONE);
				}
				return now;
			},
			takes: (event) => takes.current(event),
			copyOnSelect: () => copyOnSelectRef.current,
			programsCopy: () => programsCopyRef.current,
			readsClipboard: (bytes, app) => pasted.current.pressCtrlV(bytes, app),
			onMenu: (at) => pasted.current.openMenu(at),
			showTyped: () => showTypedRef.current,
			onStanding: stand,
			onCutOff: showCutOff,
			onTitle: setTitle,
			onSelected: (active) => {
				setSelected(active);
				drawer?.(active ? session.current : undefined);
			},
			onCopyOffered: setOffersCopy,
			onCopyStatus: setCopyStatus,
			file: async (names) => {
				if (!showsFiles.current) return undefined;
				const found = await run.current((ctx) => terminals.file({ address, names: [...names] }, ctx));
				return found.kind === "done" ? (found.value ?? undefined) : undefined;
			},
			onLink: setLink,
			onOpenLink: (link) => {
				const target = href.current(link);
				if (target !== undefined) window.open(target, "_blank", "noopener,noreferrer");
			},
		};
		const saved = kept.take(address, expected);
		let entry: Kept | undefined;
		if (saved !== undefined) {
			const candidate: Kept = { ...saved, page: pageKeyNow() };
			candidate.field.setAttribute("aria-label", labelRef.current);
			container.append(candidate.area);
			if (candidate.session.show(view, expected)) {
				entry = candidate;
				field.current = entry.field;
				session.current = entry.session;
				// `take` and `show` checked its start and its link.
				stand(entry.session.standing);
				setTitle(entry.session.title);
				showCutOff(entry.session.isCutOff);
			} else stopKept(candidate);
		}
		if (entry === undefined) {
			const elements = makeScreen(labelRef.current);
			container.append(elements.area);
			field.current = elements.field;
			stand(CONNECTING);
			setTitle("");
			showCutOff(isAddressCutOff(address));
			const started = new TerminalSession(
				// No function made here: it would hold this page element for as long as the session is kept.
				{ address, expected, ...elements, onHiddenLeave: kept.drop },
				view,
			);
			entry = { address, ...elements, session: started, page: pageKeyNow() };
			session.current = started;
			started.start();
		}
		const onPaste = (event: ClipboardEvent) => {
			const data = event.clipboardData;
			if (data === null) return;
			const files = pastedFiles(data);
			const isKey = session.current?.pastesByKey === true;
			// Ctrl+Shift+V pastes plain text only: for a copied picture the browser then gives nothing at all.
			const nothing = files.length === 0 && data.types.length === 0 && !isKey;
			if (files.length === 0 && !nothing) return;
			event.preventDefault();
			event.stopPropagation();
			if (nothing) {
				pasted.current.paste();
				return;
			}
			if (isKey) session.current?.takePasteKey();
			pasted.current.send(files);
		};
		const onClick = () => focusRef.current();
		// Before the field, which types the text of a paste.
		entry.area.addEventListener("paste", onPaste, true);
		entry.area.addEventListener("click", onClick);
		return () => {
			entry.area.removeEventListener("paste", onPaste, true);
			entry.area.removeEventListener("click", onClick);
			if (drawer) {
				if (document.activeElement === entry.field) ownerOf(entry.field)?.focus({ preventScroll: true });
				drawer(undefined);
				stopKept(entry);
			} else kept.park(entry);
			field.current = null;
			session.current = undefined;
			stand(CONNECTING);
			setSelected(false);
			setOffersCopy(false);
			showMenu(false);
			setLink(undefined);
			// Clear refused text and notice with the detached session; keep only a hidden-page block notice.
			setCopyStatus((now) => (now.kind === "blocked" && now.why === "hidden" ? now : COPY_NONE));
		};
	}, [address, terminals, attached, attempt, showMenu, drawer]);
	useEffect(() => {
		void attempt;
		const input = field.current;
		if (input === null || !attached) return;
		if (session.current !== undefined && isOver(session.current.standing)) return;
		const owner = ownerOf(input);
		// An owner that has the focus itself chose this terminal before its field was there.
		const chosen = owner === null || owner === document.activeElement;
		// Not on a touch screen: its keyboard would come up. Alone on its page nobody chose it after its input was lost.
		if (chosen && !touch && (owner !== null || session.current?.isCutOff !== true))
			input.focus({ preventScroll: true });
	}, [touch, attached, attempt]);
	/** The field has the focus again after a paste or a drop, but not when this went nowhere: the focus is a choice. */
	const refocus = () => {
		if (!touch && session.current?.isCutOff !== true) field.current?.focus({ preventScroll: true });
	};
	const live = standing.kind === "live";
	const { reading, paste, pressCtrlV } = useClipboardRead(session, {
		onRead: (read, into) => {
			setPasteNote(undefined);
			if (typeof read === "string") into.type(read);
			else send([read], into);
			refocus();
		},
		onRefused: () => setPasteNote(t(touch ? "pasteTouch" : "pasteKey")),
	});
	const isUnderWay = reading || sent.kind === "sending";
	const focus = () => {
		const input = field.current;
		if (input === null || session.current?.menu === true || session.current?.browserSelects === true) return;
		if (window.getSelection()?.isCollapsed === false) return;
		if (document.activeElement === input) {
			if (!touch) return;
			// The keyboard may be hidden: focusing again brings it back.
			input.blur();
		}
		input.focus({ preventScroll: true });
	};
	const openMenu = (at: { readonly x: number; readonly y: number }) => {
		const copy = selected ? () => session.current?.copySelection() : undefined;
		const detail: MenuRequest = { ...at, copy, paste };
		const event = new CustomEvent(MENU_EVENT, { bubbles: true, cancelable: true, detail });
		if (page.current?.dispatchEvent(event) !== true) return;
		setMenu(detail);
		showMenu(true);
	};
	useLayoutEffect(() => {
		pasted.current = { send, paste, pressCtrlV, openMenu };
		focusRef.current = focus;
	});
	const drag = (event: DragEvent) => {
		if (!event.dataTransfer.types.includes("Files")) return;
		// Without this the browser opens the file in place of the page.
		event.preventDefault();
		event.stopPropagation();
		// Without a link the drop is taken too, to say that it went nowhere: with "none" the browser tells nobody of it.
		event.dataTransfer.dropEffect = over ? "none" : "copy";
		setDropping(live && !isCutOff);
	};
	const drop = (event: DragEvent) => {
		if (!event.dataTransfer.types.includes("Files")) return;
		event.preventDefault();
		event.stopPropagation();
		setDropping(false);
		const { items, files } = event.dataTransfer;
		// Each file and each folder is one of `items` and one of `files`, in the same order.
		const isFolder = [...items]
			.filter(({ kind }) => kind === "file")
			.map((item) => item.webkitGetAsEntry()?.isDirectory === true);
		const only = [...files].filter((_file, index) => isFolder[index] !== true);
		if (!isFolder.includes(true)) {
			if (only.length > 0) send(only);
		} else if (only.length > 0) sendWithoutFolder(only);
		else refuse("folder");
		refocus();
	};
	return (
		<CommandScope keeps="control-keys">
			{/* biome-ignore lint/a11y/noStaticElementInteractions: files are dropped anywhere on the page; paste does the same with the keyboard. */}
			<div
				className={styles.page}
				data-hc-terminal={address}
				// Only at first: `markPage` sets it and the mark of a cut-off, in the moment of each change.
				data-hc-terminal-state="connecting"
				data-hc-terminal-under-way={isUnderWay ? "" : undefined}
				// With `tenant.torch-light` a terminal keeps Pi's own dark colours.
				data-tenant-pi-dark=""
				onDragLeave={(event) => {
					if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setDropping(false);
				}}
				onDragOver={drag}
				onDrop={drop}
				ref={page}
			>
				<div className={styles.head} data-hc-terminal-head="">
					<ButtonLink density="compact" hierarchy="tertiary" href={linkHref(terminalPath())}>
						{t("all")}
					</ButtonLink>
					<span className={styles.address}>{address}</span>
					<span className={styles.title}>{title}</span>
				</div>
				{live || standing.kind === "connecting" ? null : (
					<Notice.Root
						data-hc-terminal-notice={standing.kind}
						role="status"
						semantic={standing.kind === "ended" ? "information" : "warning"}
					>
						<Notice.Title>
							{standing.kind === "failed" ? errorText(standing.error) : textOf(standing, address, t)}{" "}
							{standing.kind === "ended" || standing.kind === "gone" ? (
								<Button
									density="compact"
									hierarchy="tertiary"
									onClick={() => {
										session.current?.choose();
										setAttempt(attempt + 1);
									}}
								>
									{t("again")}
								</Button>
							) : null}
						</Notice.Title>
					</Notice.Root>
				)}
				{isCutOff && !over ? (
					<Notice.Root data-hc-terminal-notice="cut-off" role="status" semantic="warning">
						<Notice.Title>{t("cutOff")}</Notice.Title>
					</Notice.Root>
				) : null}
				<div className={engine.terminal}>
					<div className={styles.stage}>
						<div className={styles.host} ref={host} />
						{menu === undefined ? null : (
							<TerminalMenu finalFocus={() => field.current ?? true} popup={menuPopup} request={menu} />
						)}
						{link === undefined || isUnderWay ? null : (
							<LinkStrip href={hrefOf(link.link)} onDone={() => session.current?.clearLink()} shown={link} />
						)}
						{isUnderWay || (link === undefined && (dropping || missed || sent.kind !== "none")) ? (
							<FilesStrip
								missed={missed}
								onCancel={() => session.current?.inputLost()}
								onDone={dismiss}
								reading={reading}
								sent={dropping ? "drop" : sent}
							/>
						) : null}
						{(offersCopy && copyStatus.kind !== "refused") || copyStatus.kind === "copied" ? (
							// At the top, but at the bottom while a strip about a link is at the top.
							<output className={styles.strip} data-copy="" data-top={link?.low && !isUnderWay ? undefined : ""}>
								{copyStatus.kind === "copied" ? (
									<span className={styles.copied} data-hc-terminal-copied="">
										{t("copied")}
									</span>
								) : null}
								{offersCopy ? (
									<Button
										data-hc-terminal-copy=""
										density="compact"
										hierarchy="secondary"
										onClick={() => session.current?.copySelection()}
										onPointerDown={(event) => event.preventDefault()}
									>
										{t("copy")}
									</Button>
								) : null}
							</output>
						) : null}
						{copyStatus.kind === "refused" || copyStatus.kind === "blocked" ? (
							<output
								className={styles.strip}
								data-hc-terminal-copy-note={copyStatus.kind === "refused" ? "refused" : copyStatus.why}
							>
								<span className={styles.stripWords}>
									{copyStatus.kind === "refused" ? t("copyRefused") : blockedCopyWords(copyStatus.why, t)}
								</span>
								<span className={styles.stripKeys}>
									{copyStatus.kind === "refused" ? (
										<Button
											data-hc-terminal-copy-retry=""
											density="compact"
											hierarchy="secondary"
											onClick={() => session.current?.retryCopy()}
											onPointerDown={(event) => event.preventDefault()}
										>
											{t("copy")}
										</Button>
									) : null}
									<Button
										density="compact"
										hierarchy="tertiary"
										onClick={() => {
											session.current?.clearCopyStatus();
											setCopyStatus(COPY_NONE);
										}}
										onPointerDown={(event) => event.preventDefault()}
									>
										{t("dismiss")}
									</Button>
								</span>
							</output>
						) : null}
					</div>
					{pasteNote === undefined ? null : <output className={styles.note}>{pasteNote}</output>}
					{/* While it connects too, with its keys off: a row that came later would change the size a second time. */}
					{touch && (live || standing.kind === "connecting") ? (
						<KeyRow
							disabled={!live}
							modifiers={modifiers}
							onKey={(input) => session.current?.key(input)}
							onModifiers={(next) => {
								held.current = next;
								setModifiers(next);
							}}
							onPaste={paste}
						/>
					) : null}
				</div>
			</div>
		</CommandScope>
	);
}

/** Whether the terminal takes no input any more in this session. */
function isOver({ kind }: Standing): boolean {
	return kind === "ended" || kind === "gone" || kind === "refused";
}

/**
 * Sets the marks by which other plugins know the terminal, both in one moment and only when they change: `hc-window` types
 * into the terminal in the frame that shows it as live, and takes a first change for the end of the first attach.
 */
function markPage(page: HTMLElement, standing: Standing, isCutOff: boolean): void {
	page.toggleAttribute("data-hc-terminal-cut-off", isCutOff && !isOver(standing));
	if (page.dataset.hcTerminalState !== standing.kind) page.dataset.hcTerminalState = standing.kind;
}

/** The DOM of one terminal screen, detached and reattached across kept visits without rebuilding its rows. */
function makeScreen(label: string): {
	readonly area: HTMLDivElement;
	readonly content: HTMLDivElement;
	readonly field: HTMLTextAreaElement;
} {
	const area = document.createElement("div");
	area.className = `${engine.screen} ${styles.screen}`;
	area.dataset.old = "";
	const content = document.createElement("div");
	content.className = engine.content!;
	content.dataset.hcTerminalScreen = "";
	const field = document.createElement("textarea");
	field.className = engine.field!;
	field.setAttribute("aria-label", label);
	field.setAttribute("autocapitalize", "off");
	field.setAttribute("autocomplete", "off");
	field.setAttribute("autocorrect", "off");
	field.spellcheck = false;
	// For the cursor, which is a frame without the focus (`engine/row-sheet.ts`).
	field.addEventListener("focus", () => content.toggleAttribute("data-focus", true));
	field.addEventListener("blur", () => content.toggleAttribute("data-focus", false));
	area.append(content, field);
	return { area, content, field };
}

/** The start time (`created_ms`) the pane around `element` expects, when an outer page (`hc-window`) gives it. */
function createdOf(element: Element): number | undefined {
	const raw = element.closest("[data-hc-pane]")?.getAttribute("data-hc-created");
	if (raw === null || raw === undefined) return undefined;
	const value = Number(raw);
	return Number.isFinite(value) && value > 0 ? value : undefined;
}

/** Why an OSC 52 write was not copied, in words. */
function blockedCopyWords(why: "hidden" | "large", t: Words): string {
	return t(why === "hidden" ? "copyBlockedHidden" : "copyBlockedLarge");
}

/** What is wrong, in words. */
function textOf(
	standing: Exclude<Standing, { readonly kind: "failed" | "live" | "connecting" }>,
	address: string,
	t: Words,
): string {
	switch (standing.kind) {
		case "page-lost":
			return t("pageLost");
		case "link-lost":
			// No machine is between Pi and a terminal of this computer: hc has no program for it now.
			return `${t("linkLost")} ${t(standing.why === "machine" && !address.includes("/") ? "notReady" : standing.why)}`;
		case "ended":
			return standing.exitCode === null ? t("programEnded") : t("programEndedCode", standing.exitCode);
		case "gone":
		case "refused":
			return t("gone");
	}
}
