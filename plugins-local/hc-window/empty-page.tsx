// The page without a terminal and the notice above old views: what they say, and what an owner can do there. When hc
// does not run: its start, or how to get it. When hc has no terminal: the first one, which `tenant.hc-start` starts.

import { Button, CopyButton, EmptyState, InlineCode, Notice } from "@earendil-works/elanor-react";
import { ErrorLine, useAction, useComponent, useHeld, useMessages } from "@earendil-works/pi-roam/v1/web";
import { CommandMenuButton } from "@earendil-works/pi-roam/v1/web/commands";
import { type ReactNode, useEffect, useEffectEvent } from "react";
import styles from "./desk.module.css";
import { IS_FIRST_PAGE } from "./first-look.ts";
import { messages, type Words } from "./messages.ts";
import { type CoreState, HcCore, type StartBy } from "./own.ts";
import { FirstTerminal } from "./start-dialog.ts";

const CORE = ["core"] as const;

/** How to install hc on a computer that no build of Pi Roam brings it to: it has builds for each system. */
const INSTALL = "https://github.com/herdrdev/herdr-core#install";

/** A page without the rail: the command menu's button leads on from here, also on a phone. */
export function Empty({
	title,
	what,
	children,
}: {
	readonly title: string;
	readonly what?: ReactNode;
	/** What the person can do here, before the command menu. */
	readonly children?: ReactNode;
}) {
	return (
		<EmptyState.Root className={styles.empty} data-hc-window-empty="" data-tenant-empty="" data-tenant-page="">
			<EmptyState.Body>
				<EmptyState.Copy>
					<EmptyState.Title level={1}>{title}</EmptyState.Title>
					{what === undefined ? null : <EmptyState.Description>{what}</EmptyState.Description>}
				</EmptyState.Copy>
				<EmptyState.Actions>
					{children}
					<CommandMenuButton />
				</EmptyState.Actions>
			</EmptyState.Body>
		</EmptyState.Root>
	);
}

/** What an owner can do while hc does not run (`isStopped`), for the empty page and for the notice above old views. */
function useCoreStart(isStopped: boolean) {
	const { t } = useMessages(messages);
	const hold = useHeld(HcCore, isStopped ? {} : undefined, CORE);
	const held = hold.kind === "ready" ? hold.held : undefined;
	const action = useAction(held);
	const core = held?.data.core;
	const start = (by: StartBy) => action.run((ctx) => held!.plain.start({ by }, ctx));
	/** Why there is no start, or how to get hc. */
	const what =
		core?.kind === "failed" ? t("notStarted", core.detail) : core?.kind === "missing" ? howToGet(core, t) : "";
	const button =
		core === undefined || core.kind === "unknown" || core.kind === "missing" ? null : (
			<>
				<Button
					data-hc-window-start=""
					onClick={() => void start("person")}
					pending={core.kind === "starting" || action.pending}
				>
					{t("startHc")}
				</Button>
				<ErrorLine text={action.error} />
			</>
		);
	return { core, start, error: action.error, what, button };
}

function howToGet({ command }: Extract<CoreState, { readonly kind: "missing" }>, t: Words): ReactNode {
	if (command === null)
		return (
			<>
				{t("noHcInstall")}{" "}
				<a href={INSTALL} rel="noreferrer noopener" target="_blank">
					{INSTALL}
				</a>
			</>
		);
	return (
		<>
			{t("noHcCommand")} <InlineCode className={styles.command}>{command}</InlineCode>
			<CopyButton aria-label={t("copy")} value={command} />
		</>
	);
}

/** hc does not run on this Pi's machine. `isFirst`: this page has not seen it run, so the window may start it by itself. */
export function NoCore({ isFirst }: { readonly isFirst: boolean }) {
	const { t } = useMessages(messages);
	const { core, start, error, what, button } = useCoreStart(true);
	const opens = IS_FIRST_PAGE && isFirst && core?.kind === "stopped" && core.opens;
	const open = useEffectEvent(() => void start("window"));
	useEffect(() => {
		if (opens) open();
	}, [opens]);
	if (core?.kind === "starting" || (opens && error === undefined)) return <Empty title={t("startingHc")} />;
	return (
		<Empty title={core?.kind === "missing" ? t("noHc") : t("lostEmpty")} what={what || t("no-core")}>
			{button}
		</Empty>
	);
}

/** hc runs and has no terminal. */
export function NoTerminals() {
	const { t } = useMessages(messages);
	return (
		<Empty title={t("none")} what={t("noneWhat")}>
			<FirstButtons opens={IS_FIRST_PAGE} />
		</Empty>
	);
}

function FirstButtons({ opens }: { readonly opens: boolean }) {
	const First = useComponent(FirstTerminal);
	return First === undefined ? null : <First opens={opens} />;
}

/** Why the views below are not those of now, and the press that leads on: the start of hc, or of a terminal. */
export type Old = { readonly why: string; readonly way: "start-hc" | "first-terminal" | undefined };

/** The notice above views that are not those of now. */
export function OldNotice({ old, ...theme }: { readonly old: Old; readonly "data-tenant-pi-dark"?: "" }) {
	const { what, button } = useCoreStart(old.way === "start-hc");
	return (
		<Notice.Root data-hc-window-notice="" role="status" semantic="warning" {...theme}>
			<Notice.Title>
				{old.why} {what}
			</Notice.Title>
			{old.way === undefined ? null : (
				<Notice.Actions>{old.way === "start-hc" ? button : <FirstButtons opens={false} />}</Notice.Actions>
			)}
		</Notice.Root>
	);
}
