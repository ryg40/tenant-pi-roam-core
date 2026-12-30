// The strip below one project chat. Only the selected tab of an open drawer has a viewer.

import { Button, IconButton, Tabs } from "@earendil-works/elanor-react";
import {
	AddIcon,
	ErrorLine,
	KeyboardArrowDownIcon,
	NotAvailable,
	TerminalIcon,
	useComponent,
	useMessages,
	usePageSlot,
} from "@earendil-works/pi-roam/v1/web";
import { type RefObject, useLayoutEffect, useRef, useState } from "react";
import styles from "./drawer.module.css";
import { DrawerHeight, DrawerOpen, type DrawerProps, HEIGHT, StartShell, ToBox } from "./drawer.ts";
import { useOwner, useTerminals } from "./hold.ts";
import { touchScreenNow } from "./key-row.tsx";
import { messages } from "./messages.ts";
import type { TerminalSession } from "./terminal-session.ts";
import { TerminalView } from "./terminal-view.tsx";

/** The drawer of a project, even when another agent takes over. */
export function DrawerView(props: DrawerProps) {
	const { t } = useMessages(messages);
	const [open, setOpen] = usePageSlot(DrawerOpen, props.space);
	const focus = useRef<string>(undefined);
	const owner = useOwner();
	if (!owner) return null;
	return open ? (
		<Open {...props} key={props.space} focus={focus} onClose={() => setOpen(false)} />
	) : (
		<div className={styles.closed}>
			<Button
				hierarchy="tertiary"
				density="compact"
				aria-expanded={false}
				onClick={() => {
					focus.current = (props.agent ?? props.shells[0])?.address;
					setOpen(true);
				}}
			>
				<TerminalIcon />
				{t("title")}
			</Button>
		</div>
	);
}

function Open({
	agent,
	shells,
	focus,
	onClose,
}: DrawerProps & { readonly focus: RefObject<string | undefined>; readonly onClose: () => void }) {
	const { t } = useMessages(messages);
	const [height, setHeight] = usePageSlot(DrawerHeight);
	const terminals = useTerminals();
	const Shell = useComponent(StartShell);
	const Box = useComponent(ToBox);
	const [selected, select] = useState<string>();
	const [beside, start] = useState<DrawerProps["agent"]>();
	const [note, say] = useState<string>();
	const [selection, setSelection] = useState<TerminalSession>();
	const [lastAgent, remember] = useState(agent?.address);
	if (agent && lastAgent !== agent.address) remember(agent.address);
	const first = agent ?? shells[0];
	const shell = selected ?? (agent ? undefined : lastAgent);
	const shown = shells.find((one) => one.address === shell) ?? first;
	const pane = useRef<HTMLDivElement>(null);
	// A new shell may arrive after the start answered. Never give its keys to the tab in front of it.
	const giveFocus = () => {
		if (!pane.current || focus.current !== shown?.address) return;
		focus.current = undefined;
		const active = document.activeElement;
		if (active !== document.body && !pane.current.parentElement!.contains(active)) return;
		const field = touchScreenNow() ? null : pane.current.querySelector("textarea");
		(field ?? pane.current).focus({ preventScroll: true });
	};
	useLayoutEffect(giveFocus);
	const choose = (address?: string) => {
		focus.current = address ?? agent?.address;
		giveFocus(); // Also on a press of the tab already showing.
		select(address);
	};
	const clearStart = () => start(undefined);
	return (
		<div className={styles.open} style={{ blockSize: `${height}%` }}>
			<Grip height={height} setHeight={setHeight} />
			<div className={styles.bar}>
				<Tabs.Root className={styles.tabs} value={shown?.address ?? null}>
					<Tabs.List aria-label={t("open")}>
						{agent && (
							<Tabs.Tab value={agent.address} onClick={() => choose()}>
								{t("agent")} {agent.address}
							</Tabs.Tab>
						)}
						{shells.map(({ address, name }) => (
							<Tabs.Tab key={address} value={address} onClick={() => choose(address)}>
								{name} {address}
							</Tabs.Tab>
						))}
						<Tabs.Indicator />
					</Tabs.List>
				</Tabs.Root>
				{Shell && first ? (
					<IconButton
						hierarchy="tertiary"
						density="compact"
						title={t("newShell")}
						aria-label={t("newShell")}
						disabled={beside !== undefined}
						onClick={() => {
							say(undefined);
							start(first);
						}}
					>
						<AddIcon />
					</IconButton>
				) : null}
				{Shell && beside ? (
					<Shell
						ask={{ kind: "shell", address: beside.address, created: beside.created, side: "tab" }}
						onStarted={(address) => {
							clearStart();
							choose(address);
						}}
						onRefused={(why) => {
							clearStart();
							say(why);
						}}
						onClose={clearStart}
						onEnded={() => {}}
					/>
				) : null}
				{Box && agent ? (
					<Box address={agent.address}>
						{(box) =>
							box && selection ? (
								<Button
									density="compact"
									hierarchy="secondary"
									onPointerDown={(event) => event.preventDefault()}
									onClick={() => box.put(selection.selectedText, ({ words }) => say(words))}
								>
									{t("toMessage")}
								</Button>
							) : null
						}
					</Box>
				) : null}
				<IconButton
					hierarchy="tertiary"
					density="compact"
					aria-expanded={true}
					title={t("hide")}
					aria-label={t("hide")}
					onClick={onClose}
				>
					<KeyboardArrowDownIcon />
				</IconButton>
				{note ? (
					<output className={styles.note}>
						{note}
						<Button density="compact" hierarchy="tertiary" onClick={() => say(undefined)}>
							{t("dismiss")}
						</Button>
					</output>
				) : null}
			</div>
			{terminals.kind === "failed" ? (
				<ErrorLine text={terminals.error} />
			) : terminals.kind === "unavailable" ? (
				<NotAvailable />
			) : terminals.kind === "ready" && shown ? (
				<div
					className={styles.pane}
					role="tabpanel"
					ref={pane}
					tabIndex={-1}
					aria-label={shown.address}
					data-hc-pane={shown.address}
					data-hc-drawer-agent={shown === agent ? "" : undefined}
					data-hc-created={shown.created}
					key={`${shown.address}:${shown.created}`}
					// Using the first shell while the agent is gone chooses it too.
					onFocus={agent ? undefined : () => select(shown.address)}
				>
					<TerminalView address={shown.address} terminals={terminals.held.plain} drawer={setSelection} />
				</div>
			) : (
				<output>{t(shown ? "reading" : "none")}</output>
			)}
		</div>
	);
}

/** Move just the divider until release: each resize of the terminal also reaches other viewers. */
function Grip({ height, setHeight }: { readonly height: number; readonly setHeight: (height: number) => void }) {
	const { t } = useMessages(messages);
	const drag = useRef<{ y: number; unit: number }>(undefined);
	const limit = (value: number) => Math.min(HEIGHT.max, Math.max(HEIGHT.min, Math.round(value)));
	const moved = (y: number) => {
		const start = drag.current;
		return start ? limit(height + (start.y - y) / start.unit) : height;
	};
	return (
		// biome-ignore lint/a11y/useSemanticElements: a focusable separator is the ARIA pattern for a splitter.
		<div
			className={styles.grip}
			role="separator"
			aria-label={t("height")}
			aria-orientation="horizontal"
			aria-valuemin={HEIGHT.min}
			aria-valuemax={HEIGHT.max}
			aria-valuenow={height}
			tabIndex={0}
			onKeyDown={(event) => {
				if (event.key !== "ArrowUp" && event.key !== "ArrowDown") return;
				event.preventDefault();
				setHeight(limit(height + (event.key === "ArrowUp" ? 5 : -5)));
			}}
			onPointerDown={(event) => {
				if (event.button !== 0 || drag.current) return;
				const target = event.currentTarget;
				target.setPointerCapture(event.pointerId);
				drag.current = { y: event.clientY, unit: target.parentElement!.clientHeight / height };
			}}
			onPointerMove={(event) => {
				if (drag.current && event.currentTarget.hasPointerCapture(event.pointerId))
					event.currentTarget.style.translate = `0 ${(height - moved(event.clientY)) * drag.current.unit}px`;
			}}
			onPointerUp={(event) => {
				if (event.currentTarget.hasPointerCapture(event.pointerId)) setHeight(moved(event.clientY));
			}}
			onLostPointerCapture={(event) => {
				drag.current = undefined;
				event.currentTarget.style.translate = "";
			}}
		/>
	);
}
