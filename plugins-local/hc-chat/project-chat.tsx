// One project in Coding. The page keys this view by project, not by coordinator: a handoff stays on the same page.

import { plugin, redirect, useHeld, useHost, useMe, useMessages } from "@earendil-works/pi-roam/v1/web";
import { useLayoutEffect, useRef, useState, useSyncExternalStore } from "react";
import { type Chat as ChatTexts, chatStore, isOpen, type Sent, useChatStore } from "./chat-store.ts";
import styles from "./chat-view.module.css";
import { addToBox, usePictureInWork } from "./draft.ts";
import { isTerminalGone } from "./ended.ts";
import { useOnline } from "./hold.ts";
import { withImage } from "./image-lines.ts";
import look from "./look.module.css";
import { messages } from "./messages.ts";
import { HcThread } from "./own.ts";
import { hasUnsettledAnswer } from "./picks.ts";
import { hcChatPlugin } from "./plugin.ts";
import { useTerminalPath } from "./route.ts";
import { isHeld } from "./stays.ts";
import { ThreadView } from "./thread-view.tsx";
import unsent from "./unsent-answers.module.css";

type Agent = { readonly address: string; readonly terminal: string; readonly name: string };

/** The agent whose chat shows, and the one whose chat gave way to it on this page. */
type Shown = Agent & { readonly left?: Agent };

type Project = Agent & {
	readonly space: string;
	readonly program: string;
	readonly role: string;
	/** False when the window has only its last list, for instance while the machine is away. */
	readonly current: boolean;
	readonly ended?: boolean;
	readonly before?: Agent;
};

export const ProjectChat = plugin(hcChatPlugin.name).component<Project>("project-chat");

export function ProjectChatView(project: Project) {
	const me = useMe();
	if (me?.kind !== "person" || !me.owner) return null;
	return <Chat person={me.person} project={project} />;
}

const HEAD = ["head"] as const;

function Chat({ project, person }: { readonly project: Project; readonly person: string }) {
	const { address, name, before, terminal } = project;
	const host = useHost();
	const { t } = useMessages(messages);
	const root = useRef<HTMLDivElement>(null);
	const [{ address: shown, terminal: start, name: shownName, left }, setShown] = useState<Shown>({
		address,
		terminal,
		name,
	});
	const open = () => setShown((was) => ({ address, terminal, name, left: was.address === address ? was.left : was }));
	// Nothing else tells of a leader without a role that it led: the text of the chat that gave way must stay in sight.
	// After a rollback the label names an older agent than that one, so each of the two can have a text.
	const isSame = left?.address === before?.address && left?.terminal === before?.terminal;
	const former = [left, isSame ? undefined : before].filter((one) => one !== undefined);
	const current = useOnline() && project.current;
	const terminalPath = useTerminalPath();
	const thread = useHeld(HcThread, { address: shown }, HEAD);
	const head = thread.kind === "ready" ? thread.held.data.head : undefined;
	const here = shown === address;
	// After a restart hc can give the address to another project.
	const expected = here ? terminal : start;
	const actual = head?.terminal ?? "";
	const reused = expected !== "" && actual !== "" && expected !== actual;
	const inWork = usePictureInWork(shown);
	const isOver = project.ended === true && !inWork;
	useLayoutEffect(() => {
		if (!current || isOver) return;
		if (!here) {
			const held =
				head !== undefined && isTerminalGone(head)
					? inWork || hasUnsettledAnswer(host, shown)
					: isHeld(shown, host, person, root.current);
			if (reused || !held) open();
			return;
		}
		if (start !== terminal || shownName !== name) open();
		// A chat we could read keeps its write status on reconnect.
		if (inWork || head?.link !== "refused" || head.write !== "unknown" || !terminalPath) return;
		const code = head.problem?.code;
		if (code !== "unsupported_agent" && code !== "other_machine") return;
		// On the page of the terminal nothing would tell of the text.
		const hasText = former.some((one) => {
			const old = chatStore(host, person, one.address);
			return old.home()?.terminal === one.terminal && unsentOf(old.read()) !== "";
		});
		if (hasText) return;
		redirect(terminalPath(address));
	});
	if (isOver)
		return (
			<div className={look.look}>
				<Kept before={project} key={address} person={person} />
			</div>
		);
	const canTake =
		current && head?.link === "live" && head.write === "yes" && terminal !== "" && head.terminal === terminal;
	return (
		<div className={`${look.look} ${styles.page}`} ref={root}>
			{!here && current ? (
				<div className={styles.line}>
					{t("tookOver", name || address)}
					<button className={look.button} onClick={open} type="button">
						{t("openNewChat")}
					</button>
				</div>
			) : here ? (
				former.map((one) => (
					<Kept
						before={one}
						canTake={canTake}
						key={`${one.address} ${one.terminal}`}
						person={person}
						project={project}
					/>
				))
			) : null}
			{reused ? null : <ThreadView address={shown} key={shown} name={here ? name : shownName} />}
		</div>
	);
}

/** A message that may have reached the previous agent stays with that agent. */
const notSent = (sent: Sent) => !isOpen(sent);

/** The unsent messages, oldest first, then what is still in the box. */
const unsentOf = ({ sends, draft }: ChatTexts) => [...sends.filter(notSent), draft].map(withImage).join("\n\n").trim();

/** Offers what the previous terminal did not get. */
function Kept({
	before,
	canTake,
	person,
	project,
}: {
	readonly before: Agent;
	readonly canTake?: boolean;
	readonly person: string;
	readonly project?: Project;
}) {
	const host = useHost();
	const { t } = useMessages(messages);
	const { store, chat } = useChatStore(person, before.address);
	const start = useSyncExternalStore(store.subscribe, () => store.home()?.terminal);
	const [failure, setFailure] = useState<string>();
	/** Until its picture is there with the marks, the text has the one without them. */
	const inWork = usePictureInWork(before.address);
	if (start !== before.terminal) return null;
	const kept = chat.sends.filter(notSent);
	const text = unsentOf(chat);
	if (text === "") return null;
	const take = () => {
		if (!project) return;
		const { address, terminal, name, space } = project;
		// Another tab may have sent or changed it before the storage event reached this one.
		const now = store.read();
		const left = now.sends.filter(notSent);
		if (
			store.home()?.terminal !== before.terminal ||
			now.draft.text !== chat.draft.text ||
			now.draft.image !== chat.draft.image ||
			left.length !== kept.length ||
			left.some((sent, i) => {
				const was = kept[i];
				return sent.id !== was?.id || sent.held !== was.held || sent.text !== was.text || sent.image !== was.image;
			})
		)
			return setFailure(t("draftChanged"));
		const result = addToBox(host, person, address, { terminal, name, space }, text);
		if (result === "put" || result === "added" || result === "there") {
			store.setDraft({ text: "", adding: now.draft.adding }, ...kept);
			setFailure(undefined);
		} else setFailure(t(`box.${result}`));
	};
	return (
		<div className={styles.line}>
			{t("endedText", before.name || before.address)}
			{/* biome-ignore lint/a11y/noNoninteractiveTabindex: a long draft scrolls */}
			<div className={unsent.words} tabIndex={0}>
				{text}
			</div>
			{inWork ? <p>{t("changeWaits")}</p> : null}
			{project && (
				<button
					className={`${look.button} ${look.primary}`}
					disabled={!canTake || inWork}
					onClick={take}
					type="button"
				>
					{t("takeAlong")}
				</button>
			)}
			{failure === undefined ? null : <span role="alert">{failure}</span>}
		</div>
	);
}
