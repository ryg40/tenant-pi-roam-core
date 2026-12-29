// One agent in the team: a head with its name, harness and state, and below it its terminal or chat while it is open.

import { ButtonLink, Chip, IconButton } from "@earendil-works/elanor-react";
import {
	ChatBubbleIcon,
	ExpandLessIcon,
	ExpandMoreIcon,
	MoreHorizIcon,
	OpenInFullIcon,
	SubdirectoryArrowRightIcon,
	TerminalIcon,
	useCommand,
	useLinkHref,
	useMessages,
	usePopup,
	ViewAgendaIcon,
} from "@earendil-works/pi-roam/v1/web";
import { type ActionGroup, ActionsButton } from "./actions-menu.tsx";
import { OpenActions } from "./commands.ts";
import { messages, type Words } from "./messages.ts";
import { PaneView, type View } from "./pane-view.tsx";
import type { Ask } from "./start-dialog.ts";
import { StateMark } from "./state-mark.tsx";
import styles from "./team.module.css";
import { type Handover, type Member, nameOf } from "./team.ts";

/** What a tile shows and does. */
export type TileProps = {
	readonly member: Member;
	/** `grid`: always open, and one press makes it large. Else a press on its head opens and folds it. */
	readonly form: "stack" | "grid" | "list";
	/** How many columns of the grid it takes. */
	readonly span: number | undefined;
	readonly open: boolean;
	readonly large: boolean;
	/** Whether the person chose its terminal: it has the keyboard. */
	readonly inUse: boolean;
	/** Whether it is the coordinator of the space now. */
	readonly active: boolean;
	/** Whether its state is that of now. */
	readonly current: boolean;
	/** The coordinators before and after it. */
	readonly handovers: { readonly from: Handover | undefined; readonly to: Handover | undefined } | undefined;
	/** The page that prepares its handoff. */
	readonly handoff: string | undefined;
	readonly view: View;
	readonly actions: ActionGroup | undefined;
	readonly finalFocus: () => HTMLElement | boolean;
	readonly onAsk: (ask: Ask) => void;
	readonly onOpen: (open: boolean) => void;
	readonly onLarge: () => void;
	/** Shows its chat, or its terminal again. */
	readonly onSwitch: (() => void) | undefined;
	/** A link inside its view asks for a view of a terminal. */
	readonly onView: (address: string, view: View) => void;
};

/** The tile. */
export function Tile({
	member,
	form,
	span,
	open,
	large,
	inUse,
	active,
	current,
	handovers,
	handoff,
	view,
	actions,
	finalFocus,
	onAsk,
	onOpen,
	onLarge,
	onSwitch,
	onView,
}: TileProps) {
	const { t } = useMessages(messages);
	const linkHref = useLinkHref();
	const popup = usePopup();
	useCommand(OpenActions, inUse && actions !== undefined ? () => popup.onOpenChange(true) : undefined);
	const { address } = member;
	const live = member.kind === "live";
	const name = nameOf(member);
	const needsYou = live && current && member.group === "needs-you";
	const words = (
		<>
			<StateMark group={live ? member.group : null} />
			<span className={styles.name} data-tenant-title="">
				{name}
			</span>
			{needsYou ? (
				<Chip.Root className={styles.needs} density="compact" semantic="negative" variant="soft">
					<Chip.Label>{t("needs-you")}</Chip.Label>
				</Chip.Root>
			) : null}
			<span className={styles.facts}>{factsOf(member, { active, current, handovers }, t)}</span>
		</>
	);
	return (
		<section
			aria-label={name}
			className={styles.tile}
			data-active={active ? "" : undefined}
			data-hc-tile={address}
			data-in-use={inUse ? "" : undefined}
			data-needs-you={needsYou ? "" : undefined}
			data-open={open ? "" : undefined}
			style={span === undefined ? undefined : { gridColumn: `span ${span}` }}
		>
			<header className={styles.tileHead} data-tenant-page="">
				{form === "grid" ? (
					<div className={styles.words} title={live ? member.title : undefined}>
						{words}
					</div>
				) : (
					<button
						aria-expanded={open}
						className={styles.words}
						data-hc-fold={address}
						onClick={() => onOpen(!open)}
						title={t(open ? "foldTile" : "openTile", name)}
						type="button"
					>
						{open ? <ExpandLessIcon /> : <ExpandMoreIcon />}
						{words}
					</button>
				)}
				{handoff === undefined ? null : (
					<ButtonLink
						data-hc-handoff=""
						density="compact"
						hierarchy="secondary"
						href={linkHref(handoff)}
						iconStart={<SubdirectoryArrowRightIcon />}
						title={t("handoffWhat")}
					>
						{t("handoff")}
					</ButtonLink>
				)}
				{open && live && onSwitch !== undefined ? (
					<IconButton
						aria-label={t(view === "chat" ? "asTerminal" : "asChat")}
						data-hc-switch={address}
						density="compact"
						hierarchy="tertiary"
						onClick={onSwitch}
						title={t(view === "chat" ? "asTerminal" : "asChat")}
					>
						{view === "chat" ? <TerminalIcon /> : <ChatBubbleIcon />}
					</IconButton>
				) : null}
				{actions === undefined ? null : (
					<ActionsButton
						current={current}
						finalFocus={finalFocus}
						groups={[actions]}
						hook={address}
						icon={<MoreHorizIcon />}
						label={t("actionsFor", name)}
						onAsk={onAsk}
						popup={popup}
					/>
				)}
				{form === "grid" ? (
					<IconButton
						aria-label={t(large ? "small" : "large", name)}
						data-hc-large={address}
						density="compact"
						hierarchy="tertiary"
						onClick={onLarge}
						title={t(large ? "small" : "large", name)}
					>
						{large ? <ViewAgendaIcon /> : <OpenInFullIcon />}
					</IconButton>
				) : null}
			</header>
			{open ? (
				<div className={styles.body}>
					<PaneView address={address} created={member.created} onOpen={onView} view={live ? view : "terminal"} />
				</div>
			) : null}
		</section>
	);
}

/** The harness, the state in words, and for a coordinator whom it follows and who follows it. */
function factsOf(
	member: Member,
	{ active, current, handovers }: Pick<TileProps, "active" | "current" | "handovers">,
	t: Words,
): string {
	const state =
		member.kind === "ended"
			? t("endedState")
			: member.group === "needs-you" && current
				? ""
				: current || member.group === null
					? t(member.group ?? "shell")
					: t("stateOld");
	const { from, to } = handovers ?? {};
	return [
		active ? t("active") : "",
		// With several roles in one tab, each says its own.
		member.role === "scout" || member.role === "researcher" ? t("role", member.role) : "",
		member.program,
		state,
		from === undefined ? "" : t(from.handed ? "tookOver" : "startedBy", from.name),
		to === undefined ? "" : t(to.handed ? "handedOver" : "hasStarted", to.name),
	]
		.filter((fact) => fact !== "")
		.join(" · ");
}
