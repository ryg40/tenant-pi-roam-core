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
	useRegistry,
} from "@earendil-works/pi-roam/v1/web";
import { type DragEvent, useEffect, useLayoutEffect, useRef, useState } from "react";
import { useClipboardRead } from "./clipboard-read.ts";
import engine from "./engine/terminal.module.css";
import type { StickyModifiers } from "./engine/typed-change.ts";
import { filesApp } from "./files-app.ts";
import { FilesStrip } from "./files-strip.tsx";
import { terminalPath, useShown } from "./hold.ts";
import { KeyRow, NONE, useTouchScreen } from "./key-row.tsx";
import { LinkStrip, useHrefOf } from "./link-strip.tsx";
import type { ShownLink } from "./links.ts";
import { messages, type Words } from "./messages.ts";
import type { HcTerminals } from "./own.ts";
import { pastedFiles, useSentFiles } from "./sent-files.ts";
import styles from "./terminal-page.module.css";
import { ownerOf, type Standing, TerminalSession } from "./terminal-session.ts";

const CONNECTING: Standing = { kind: "connecting" };

/** The terminal at `address`. */
export function TerminalView({
	address,
	terminals,
}: {
	readonly address: string;
	readonly terminals: PlainAccess<typeof HcTerminals>;
}) {
	const { t } = useMessages(messages);
	const errorText = useErrorText();
	const linkHref = useLinkHref();
	const touch = useTouchScreen();
	const shown = useShown();
	const area = useRef<HTMLDivElement>(null);
	const content = useRef<HTMLDivElement>(null);
	const field = useRef<HTMLTextAreaElement>(null);
	const session = useRef<TerminalSession | undefined>(undefined);
	const [standing, setStanding] = useState(CONNECTING);
	const [isCutOff, setCutOff] = useState(false);
	const [title, setTitle] = useState("");
	const [selected, setSelected] = useState(false);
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
	const { sent, missed, send, refuse, dismiss } = useSentFiles(address, terminals, session);
	const [dropping, setDropping] = useState(false);
	useLayoutEffect(() => {
		run.current = overlap;
		takes.current = commandTakes;
		href.current = hrefOf;
		showsFiles.current = filed;
	});
	const over = standing.kind === "ended" || standing.kind === "gone" || standing.kind === "refused";
	// A program that ended needs no new session when the tab shows again: the last screen stays.
	const attached = shown || over;
	useEffect(() => {
		// "Attach again" counts here too.
		void attempt;
		if (!attached) return;
		const started = new TerminalSession({
			address,
			attach: (ctx) => terminals.attach({ address }, ctx),
			run: () => run.current,
			area: area.current!,
			content: content.current!,
			field: field.current!,
			modifiers: () => {
				const now = held.current;
				if (now.ctrl || now.alt) {
					held.current = NONE;
					setModifiers(NONE);
				}
				return now;
			},
			takes: (event) => takes.current(event),
			onStanding: setStanding,
			onCutOff: setCutOff,
			onTitle: setTitle,
			onSelected: setSelected,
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
		});
		session.current = started;
		started.start();
		return () => {
			started.stop();
			session.current = undefined;
			setStanding(CONNECTING);
			setSelected(false);
		};
	}, [address, terminals, attached, attempt]);
	useEffect(() => {
		const input = field.current!;
		const owner = ownerOf(input);
		// An owner that has the focus itself chose this terminal before its field was there.
		const chosen = owner === null || owner === document.activeElement;
		// Not on a touch screen: its keyboard would come up. Alone on its page nobody chose it after its input was lost.
		if (chosen && !touch && (owner !== null || session.current?.isCutOff !== true))
			input.focus({ preventScroll: true });
	}, [touch]);
	/** The field has the focus again after a paste or a drop, but not when this went nowhere: the focus is a choice. */
	const refocus = () => {
		if (!touch && session.current?.isCutOff !== true) field.current?.focus({ preventScroll: true });
	};
	const live = standing.kind === "live";
	const { reading, paste } = useClipboardRead(session, {
		onRead: (read, into) => {
			setPasteNote(undefined);
			if (typeof read === "string") into.type(read);
			else send([read], into);
			refocus();
		},
		onRefused: () => setPasteNote(t(touch ? "pasteTouch" : "pasteKey")),
	});
	const isUnderWay = reading || sent.kind === "sending";
	const pasted = useRef({ send, paste });
	useLayoutEffect(() => {
		pasted.current = { send, paste };
	});
	useEffect(() => {
		const take = (event: ClipboardEvent) => {
			const data = event.clipboardData;
			if (data === null) return;
			const files = pastedFiles(data);
			// Ctrl+Shift+V pastes plain text only: for a copied picture the browser then gives nothing at all.
			const nothing = files.length === 0 && data.types.length === 0;
			if (files.length === 0 && !nothing) return;
			event.preventDefault();
			event.stopPropagation();
			if (nothing) pasted.current.paste();
			else pasted.current.send(files);
		};
		const over = area.current!;
		// Before the field, which types the text of a paste.
		over.addEventListener("paste", take, true);
		return () => over.removeEventListener("paste", take, true);
	}, []);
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
		if ([...items].some((item) => item.webkitGetAsEntry()?.isDirectory)) refuse("folder");
		else if (files.length > 0) send([...files]);
		refocus();
	};
	const focus = () => {
		const input = field.current;
		if (input === null || session.current?.menu === true || window.getSelection()?.isCollapsed === false) return;
		// Focused already, maybe with the keyboard hidden: focusing again brings it back.
		if (document.activeElement === input) input.blur();
		input.focus({ preventScroll: true });
	};
	return (
		<CommandScope keeps="control-keys">
			{/* biome-ignore lint/a11y/noStaticElementInteractions: files are dropped anywhere on the page; paste does the same with the keyboard. */}
			<div
				className={styles.page}
				data-hc-terminal={address}
				data-hc-terminal-cut-off={isCutOff && !over ? "" : undefined}
				data-hc-terminal-state={standing.kind}
				data-hc-terminal-under-way={isUnderWay ? "" : undefined}
				onDragLeave={(event) => {
					if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setDropping(false);
				}}
				onDragOver={drag}
				onDrop={drop}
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
							{standing.kind === "failed" ? errorText(standing.error) : textOf(standing, t)}{" "}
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
						{/* biome-ignore lint/a11y/noStaticElementInteractions lint/a11y/useKeyWithClickEvents: a click only moves the focus into the field, which takes the keys. */}
						<div
							className={`${engine.screen} ${styles.screen}`}
							data-old={live ? undefined : ""}
							onClick={focus}
							ref={area}
						>
							<div className={engine.content} data-hc-terminal-screen="" ref={content} />
							<textarea
								aria-label={t("input")}
								autoCapitalize="off"
								autoComplete="off"
								autoCorrect="off"
								className={engine.field}
								ref={field}
								spellCheck={false}
							/>
						</div>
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
						{selected ? (
							// At the top, but at the bottom while a strip about a link is at the top.
							<output className={styles.strip} data-copy="" data-top={link?.low && !isUnderWay ? undefined : ""}>
								<Button
									data-hc-terminal-copy=""
									density="compact"
									hierarchy="secondary"
									onClick={() => session.current?.copy()}
									onPointerDown={(event) => event.preventDefault()}
								>
									{t("copy")}
								</Button>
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

/** What is wrong, in words. */
function textOf(standing: Exclude<Standing, { readonly kind: "failed" | "live" | "connecting" }>, t: Words): string {
	switch (standing.kind) {
		case "page-lost":
			return t("pageLost");
		case "link-lost":
			return `${t("linkLost")} ${t(standing.why)}`;
		case "ended":
			return standing.exitCode === null ? t("programEnded") : t("programEndedCode", standing.exitCode);
		case "gone":
		case "refused":
			return t("gone");
	}
}
