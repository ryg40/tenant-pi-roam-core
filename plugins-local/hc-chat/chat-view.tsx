// The page: servr's split layout (rail beside thread, or rail beside inbox card stage). In a narrow box only one shows,
// by CSS alone (`chat-view.module.css` and `rail-view.module.css`): typed text and scroll place survive width changes.
//
// At its start address the page shows one thread (Commandr) or the inbox, decided by the first good list. It changes by
// itself only when nothing of the person is in it: no field inside this page has focus, no answer sent from here is on
// its way or has an unclosed failure notice, and for a thread no text, picture, unsettled send, or kept typed answer.

import { Button, Notice } from "@earendil-works/elanor-react";
import { str } from "@earendil-works/pi-roam/v1";
import {
	type AppProps,
	NotAvailable,
	plugin,
	useHeld,
	useHost,
	useLinks,
	useMe,
	useMessages,
	usePageSlot,
} from "@earendil-works/pi-roam/v1/web";
import { type MouseEvent, type RefObject, useCallback, useLayoutEffect, useRef, useState } from "react";
import { chatStore, useChatStore } from "./chat-store.ts";
import styles from "./chat-view.module.css";
import { isCommandr } from "./commandr.ts";
import { dropChat, isBlank, partsOf } from "./draft.ts";
import { offersChat } from "./harnesses.ts";
import { LIST_READ, useOnline, useOwner } from "./hold.ts";
import { InboxView } from "./inbox-view.tsx";
import light from "./light-page.module.css";
import look from "./look.module.css";
import { messages } from "./messages.ts";
import { HcList, HcThread, type ListedAgent } from "./own.ts";
import {
	AnswerSlot,
	activeTypedOf,
	clearPicks,
	hasKeptAnswers,
	hasUnsettledAnswer,
	PicksSlot,
	unsentOf,
} from "./picks.ts";
import { hcChatPlugin } from "./plugin.ts";
import { PopOut } from "./pop-out.tsx";
import { ChatApp, type ChatRoute, type NavOrigin, onServr } from "./route.ts";
import { ThreadView } from "./thread-view.tsx";
import { UnsentAnswers, UnsentBlock, UnsentInNotice } from "./unsent-answers.tsx";

/** Where a thing that is opened inside this app goes: to its own page. */
const DEFAULTS = { kind: "default" } as const;

type PageHost = ReturnType<typeof useHost>;

/**
 * The address of the terminal that the start address shows, or `""`. Kept on this device: a page that is loaded again
 * finds the message that waits in the box of an earlier Commandr.
 */
const CommandrSlot = plugin(hcChatPlugin.name).pageSlot<string>("commandr", {
	initial: "",
	stored: { version: 1, schema: str() },
});

/** What the line above the page shows at the start address. */
type StartBanner =
	| { readonly kind: "line"; readonly tag: "reading" | "noList" | "noCommandr" | "twoCommandrs" }
	| { readonly kind: "next"; readonly next: string }
	| { readonly kind: "left"; readonly address: string; readonly next: string | undefined; readonly listed: boolean };

/** The page. */
export function ChatView({ focus, route }: AppProps<ChatRoute>) {
	const links = useLinks();
	const me = useMe();
	const owner = useOwner();
	useLayoutEffect(() => {
		if (focus !== null) links.replace(focus, DEFAULTS);
	}, [focus, links]);
	return (
		<div className={`${light.light} ${styles.ground}`} data-servr-page="">
			{focus !== null || me === undefined ? null : owner && me.kind === "person" ? (
				<ChatShell person={me.person} route={route.value} />
			) : (
				<NotAvailable />
			)}
		</div>
	);
}

/** Keeps the rail and thread at stable tree slots across `home`, `list`, and `thread` and decides `home` in one render. */
function ChatShell({ person, route }: { readonly person: string; readonly route: ChatRoute }) {
	const rootRef = useRef<HTMLDivElement>(null);
	const { address, banner, open } = useStart(person, route, rootRef);
	const [drawerOpen, setDrawerOpen] = useState(false);
	const [focusToken, setFocusToken] = useState(0);
	const openDrawer = useCallback(() => setDrawerOpen(true), []);
	const closeDrawer = useCallback(() => setDrawerOpen(false), []);
	const lastOriginRef = useRef<NavOrigin | null>(null);
	const pendingThreadFocusRef = useRef(false);
	const prevRef = useRef<{ readonly routeKind: ChatRoute["kind"]; readonly address: string | null | undefined }>({
		routeKind: route.kind,
		address,
	});
	const prev = prevRef.current;
	const addressChanged = prev.address !== address;
	// Only a real Back (leaving a thread for the inbox, never an automatic home poll) restores focus.
	const isRealBack =
		typeof prev.address === "string" && address === null && !(prev.routeKind === "home" && route.kind === "home");
	const returnOrigin: NavOrigin | null = isRealBack
		? lastOriginRef.current?.address === prev.address
			? lastOriginRef.current
			: { kind: "agent", address: prev.address }
		: null;
	useLayoutEffect(() => {
		prevRef.current = { routeKind: route.kind, address };
		if (isRealBack) lastOriginRef.current = null;
		else if (addressChanged && typeof address === "string" && lastOriginRef.current?.address !== address) {
			lastOriginRef.current = null;
		}
	}, [route.kind, address, isRealBack, addressChanged]);
	const onNavigate = useCallback((origin: NavOrigin, event: MouseEvent<HTMLAnchorElement>) => {
		const modified = event.metaKey || event.ctrlKey || event.shiftKey || event.altKey;
		if (event.defaultPrevented || event.button !== 0 || modified) return;
		lastOriginRef.current = origin;
		pendingThreadFocusRef.current = true;
		setFocusToken((count) => count + 1);
	}, []);
	const takeThreadFocus = useCallback(() => {
		if (!pendingThreadFocusRef.current) return false;
		pendingThreadFocusRef.current = false;
		return true;
	}, []);
	return (
		<div
			className={`${look.look} ${styles.page}`}
			data-hc-chat={typeof address === "string" ? "thread" : address === null ? "inbox" : "pending"}
			ref={rootRef}
		>
			<PopOut app={ChatApp} path={onServr(address)} />
			{banner !== undefined ? <StartLine banner={banner} onOpen={open} person={person} /> : null}
			<div className={styles.views}>
				<InboxView
					drawerOpen={drawerOpen}
					onCloseDrawer={closeDrawer}
					onNavigate={onNavigate}
					onOpenDrawer={openDrawer}
					open={address}
					person={person}
					returnOrigin={returnOrigin}
				/>
				{/* A thread of its own for each address: nothing of one shows in another. */}
				{typeof address === "string" ? (
					<UnsentInNotice value={banner?.kind === "left"}>
						<ThreadView
							address={address}
							focusToken={focusToken}
							key={address}
							onOpenDrawer={openDrawer}
							takeFocus={takeThreadFocus}
						/>
					</UnsentInNotice>
				) : null}
			</div>
		</div>
	);
}

type StartSnap = {
	readonly active: boolean;
	readonly list?: readonly ListedAgent[];
	readonly listAt?: number;
	readonly stored: string;
	readonly pickedSeq: number;
	readonly address: string;
	readonly decided: boolean;
	readonly fromThread?: string;
	readonly shown: string | null | undefined;
};

/** Follows the list and shared slot by one rule: changes automatically only while nothing of the person is in it. */
function useStart(person: string, route: ChatRoute, rootRef: RefObject<HTMLElement | null>) {
	const active = route.kind === "home";
	const held = useHeld(HcList, {}, LIST_READ);
	const ready = held.kind === "ready" ? held.held.data : undefined;
	const agents = ready?.agents.rows;
	const listFailed = held.kind === "failed" || held.kind === "unavailable" || ready?.meta.kind === "failed";
	const listAt = ready !== undefined && ready.meta.kind === "list" ? ready.meta.at : undefined;
	const list = listAt !== undefined ? agents : undefined;
	const found = active && list !== undefined ? commandrsOf(list) : undefined;
	const host = useHost();
	const [stored, setStored] = usePageSlot(CommandrSlot);
	const [picked, setPicked] = useState({ seq: 0, address: "" });
	// Updated only in `useLayoutEffect` so StrictMode renders stay pure while deciding synchronously in one commit.
	const lastRef = useRef<StartSnap>({
		active: false,
		stored,
		pickedSeq: 0,
		address: stored,
		decided: false,
		fromThread: route.kind === "thread" ? route.address : undefined,
		shown: undefined,
	});

	const last = lastRef.current;
	let { address, decided, fromThread } = last;
	let writeStored = false;
	if (!active) {
		decided = false;
		fromThread = route.kind === "thread" ? route.address : undefined;
	} else if (picked.seq !== last.pickedSeq) {
		address = picked.address;
		decided = true;
		writeStored = address !== stored;
	} else if (found !== undefined) {
		const arrived = !last.active || !last.decided;
		if (arrived || last.list !== list || last.listAt !== listAt) {
			const shownBefore = last.active && !last.decided ? last.shown : undefined;
			const base = arrived ? stored : address;
			const keptShown =
				shownBefore !== undefined && staysOn(shownBefore ?? "", found, host, person, rootRef.current);
			const next = keptShown
				? (shownBefore ?? "")
				: staysOn(base, found, host, person, arrived ? null : rootRef.current)
					? base
					: found.length === 1
						? found[0]!
						: "";
			writeStored = (keptShown ? found.includes(next) : next !== base) && next !== stored;
			address = next;
			decided = true;
		} else if (last.stored !== stored && !isHeld(address, host, person, rootRef.current)) {
			address = stored;
		}
	}
	const shown = !active
		? route.kind === "thread"
			? route.address
			: null
		: !decided
			? (fromThread ?? (listFailed ? null : undefined))
			: address || null;
	const snapshot: StartSnap = {
		active,
		list,
		listAt,
		stored,
		pickedSeq: picked.seq,
		address,
		decided,
		fromThread,
		shown,
	};
	useLayoutEffect(() => {
		lastRef.current = snapshot;
		if (active && decided && writeStored) setStored(address);
	});
	const open = useCallback((next: string) => setPicked((before) => ({ seq: before.seq + 1, address: next })), []);

	let banner: StartBanner | undefined;
	if (active) {
		if (!decided) {
			const tag =
				fromThread !== undefined ? (listFailed ? "noList" : undefined) : listFailed ? undefined : "reading";
			if (tag !== undefined) banner = { kind: "line", tag };
		} else if (address === "") {
			if (found?.length === 1) banner = { kind: "next", next: found[0]! };
			else if (found !== undefined)
				banner = { kind: "line", tag: found.length === 0 ? "noCommandr" : "twoCommandrs" };
		} else if (list !== undefined && found !== undefined && !found.includes(address)) {
			banner = {
				kind: "left",
				address,
				next: found.length === 1 ? found[0] : undefined,
				listed: list.some((agent) => agent.address === address),
			};
		}
	}
	return { address: shown, banner, open };
}

/** Whether `address` (`""` for the inbox) stays on screen under `found`. */
function staysOn(
	address: string,
	found: readonly string[],
	host: PageHost,
	person: string,
	root: HTMLElement | null,
): boolean {
	if (address !== "" && found.includes(address)) return true;
	return (address !== "" || root !== null) && isHeld(address, host, person, root);
}

/** One rule for inbox (`address === ""`) and thread: focus in this page, open answer, or kept work on the thread. */
function isHeld(address: string, host: PageHost, person: string, root: HTMLElement | null): boolean {
	if (isFieldFocused(root) || hasUnsettledAnswer(host, address)) return true;
	return address !== "" && (hasKeptAnswers(host, address) || !isBlank(chatStore(host, person, address).read()));
}

function isFieldFocused(root: HTMLElement | null): boolean {
	const active = document.activeElement;
	if (root === null || !(active instanceof Node) || !root.contains(active)) return false;
	return (
		active instanceof HTMLInputElement ||
		active instanceof HTMLTextAreaElement ||
		active instanceof HTMLSelectElement ||
		(active instanceof HTMLElement && active.isContentEditable)
	);
}

/** The terminals of Commandr with a chat: one, but none before its start and two for a moment of a handoff. */
function commandrsOf(agents: readonly ListedAgent[]): readonly string[] {
	return agents.filter((agent) => isCommandr(agent) && offersChat(agent.program)).map(({ address }) => address);
}

/** The line above the page at its start address: reading, why it shows the inbox, or that Commandr is elsewhere. */
function StartLine({
	banner,
	onOpen,
	person,
}: {
	readonly banner: StartBanner;
	readonly onOpen: (next: string) => void;
	readonly person: string;
}) {
	const { t } = useMessages(messages);
	switch (banner.kind) {
		case "line":
			return (
				<p className={styles.line} data-hc-start={banner.tag}>
					{t(banner.tag)}
				</p>
			);
		case "next":
			return (
				<div className={styles.line} data-hc-start="next">
					<span>{t("commandrRuns")}</span>
					<Button data-hc-next="" density="compact" onClick={() => onOpen(banner.next)}>
						{t("openCommandr")}
					</Button>
				</div>
			);
		case "left":
			return <LeftNotice banner={banner} key={banner.address} onOpen={onOpen} person={person} />;
	}
}

const HEAD_READ = ["head"] as const;

/**
 * Shows why the page stayed at a terminal Commandr left, any kept message box text or typed answers, and offers the
 * new Commandr. Nothing is moved: kept words stay with the old terminal until the owner copies or drops them.
 */
function LeftNotice({
	banner: { address, listed, next },
	onOpen,
	person,
}: {
	readonly banner: Extract<StartBanner, { readonly kind: "left" }>;
	readonly onOpen: (next: string) => void;
	readonly person: string;
}) {
	const { chat } = useChatStore(person, address);
	const [picks] = usePageSlot(PicksSlot, address);
	const [last] = usePageSlot(AnswerSlot, address);
	const thread = useHeld(HcThread, { address }, HEAD_READ);
	const online = useOnline();
	const host = useHost();
	const { t } = useMessages(messages);
	const head = thread.kind === "ready" ? thread.held.data.head : null;
	const active = activeTypedOf(head, online && head?.link === "live");
	const { texts, pictures } = partsOf(chat);
	const boxWords = texts.join("\n\n");
	const hasUnsent = unsentOf(picks, [], last).length > 0;
	const showBody = boxWords !== "" || pictures > 0 || (hasUnsent && unsentOf(picks, active, last).length > 0);
	const hasKept = !isBlank(chat) || hasUnsent;
	const titleKey = !hasKept
		? listed
			? "commandrLeftIdle"
			: "commandrGoneIdle"
		: listed
			? "commandrLeft"
			: boxWords === "" && !hasUnsent
				? "commandrGonePicture"
				: "commandrGone";
	const drop = () => {
		dropChat(host, person, address);
		clearPicks(host, address);
		onOpen(next ?? "");
	};
	return (
		<div className={styles.left} data-hc-start="left" tabIndex={-1}>
			<Notice.Root semantic="warning">
				<Notice.Icon />
				<Notice.Title>{t(titleKey)}</Notice.Title>
				<Notice.Actions>
					{next === undefined ? null : (
						<Button data-hc-next="" density="compact" onClick={() => onOpen(next)}>
							{t("openCommandr")}
						</Button>
					)}
					{hasKept ? (
						<Button data-hc-drop="" density="compact" hierarchy="tertiary" onClick={drop}>
							{t("drop")}
						</Button>
					) : null}
				</Notice.Actions>
			</Notice.Root>
			{showBody ? (
				<div className={styles.leftBody} data-hc-left-body="">
					{boxWords === "" ? null : <UnsentBlock parts={[{ question: "", text: boxWords }]} />}
					<UnsentAnswers active={active} address={address} />
					{pictures === 0 ? null : (
						<p className={styles.pictures} data-hc-left-pictures={pictures}>
							{t("dropsPictures", pictures)}
						</p>
					)}
				</div>
			) : null}
		</div>
	);
}
