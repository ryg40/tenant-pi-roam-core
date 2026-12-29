// One project in Coding. The page keys this view by project, not by coordinator: a handoff stays on the same page.

import { plugin, redirect, useHeld, useHost, useMe, useMessages } from "@earendil-works/pi-roam/v1/web";
import { useLayoutEffect, useRef, useState, useSyncExternalStore } from "react";
import { isOpen, type Sent, useChatStore } from "./chat-store.ts";
import styles from "./chat-view.module.css";
import { addToBox } from "./draft.ts";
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
	if (project.ended)
		return (
			<div className={look.look}>
				<Kept before={project} key={project.address} person={me.person} />
			</div>
		);
	return <Chat person={me.person} project={project} />;
}

const HEAD = ["head"] as const;

function Chat({ project, person }: { readonly project: Project; readonly person: string }) {
	const { address, name, before, terminal } = project;
	const host = useHost();
	const { t } = useMessages(messages);
	const root = useRef<HTMLDivElement>(null);
	const [{ address: shown, terminal: start }, setShown] = useState({ address, terminal });
	const open = () => setShown({ address, terminal });
	const current = useOnline() && project.current;
	const terminalPath = useTerminalPath();
	const thread = useHeld(HcThread, { address: shown }, HEAD);
	const head = thread.kind === "ready" ? thread.held.data.head : undefined;
	const here = shown === address;
	// After a restart hc can give the address to another project.
	const expected = here ? terminal : start;
	const actual = head?.terminal ?? "";
	const reused = expected !== "" && actual !== "" && expected !== actual;
	useLayoutEffect(() => {
		if (!current) return;
		if (!here) {
			const held =
				head?.link === "ended" ? hasUnsettledAnswer(host, shown) : isHeld(shown, host, person, root.current);
			if (reused || !held) open();
			return;
		}
		if (start !== terminal) open();
		// A chat we could read keeps its write status on reconnect.
		if (head?.link !== "refused" || head.write !== "unknown" || !terminalPath) return;
		const code = head.problem?.code;
		if (code === "unsupported_agent" || code === "other_machine") redirect(terminalPath(address));
	});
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
			) : here && before !== undefined ? (
				<Kept before={before} canTake={canTake} key={before.address} person={person} project={project} />
			) : null}
			{reused ? null : (
				<ThreadView
					address={shown}
					key={shown}
					name={here ? name : before?.address === shown ? before.name : undefined}
				/>
			)}
		</div>
	);
}

/** A message that may have reached the previous agent stays with that agent. */
const notSent = (sent: Sent) => !isOpen(sent);

/** The previous terminal’s unsent messages, oldest first, then the text still in the box. */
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
	if (start !== before.terminal) return null;
	const kept = chat.sends.filter(notSent);
	const text = [...kept.map((sent) => withImage(sent.text, sent.image)), chat.draft.text].join("\n\n").trim();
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
			left.length !== kept.length ||
			left.some((sent, i) => {
				const was = kept[i];
				return sent.id !== was?.id || sent.held !== was.held || sent.text !== was.text || sent.image !== was.image;
			})
		)
			return setFailure(t("draftChanged"));
		const result = addToBox(host, person, address, { terminal, name, space }, text);
		if (result === "put" || result === "added" || result === "there") {
			store.setDraft({ ...now.draft, text: "" }, ...kept);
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
			{project && (
				<button className={`${look.button} ${look.primary}`} disabled={!canTake} onClick={take} type="button">
					{t("takeAlong")}
				</button>
			)}
			{failure === undefined ? null : <span role="alert">{failure}</span>}
		</div>
	);
}
