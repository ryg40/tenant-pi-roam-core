// Where a person starts a prompt: its button in the ticket beside the board, and its name behind `/` in the chat.

import { Button, Heading } from "@earendil-works/elanor-react";
import { useMessages } from "@earendil-works/pi-roam/v1/web";
import { messages } from "./messages.ts";
import styles from "./prompt.module.css";
import { type OpenPrompt, PROMPTS, type PromptName } from "./prompts.ts";

/** The buttons for the ticket `ticketKey`. */
export function PromptButtons({
	ticketKey,
	onPrompt,
}: {
	readonly ticketKey: string;
	readonly onPrompt: (prompt: OpenPrompt) => void;
}) {
	const { t } = useMessages(messages);
	return (
		<section aria-label={t("promptsLabel")} className={styles.prompts}>
			<Heading className={styles.promptsTitle} level={3} size={6}>
				{t("promptsLabel")}
			</Heading>
			<div className={styles.promptsRow}>
				{PROMPTS.map(({ name, button, about }) => (
					<Button
						data-jb-prompt={name}
						density="compact"
						hierarchy="secondary"
						key={name}
						onClick={() => onPrompt({ name, key: ticketKey })}
						title={t(about)}
					>
						{t(button)}
					</Button>
				))}
			</div>
		</section>
	);
}

/** The prompts while a person types `/`. A press writes the name into the line. */
export function PromptNames({
	typed,
	onPick,
}: {
	readonly typed: string;
	readonly onPick: (name: PromptName) => void;
}) {
	const { t } = useMessages(messages);
	const [word = ""] = typed.slice(1).toLowerCase().split(/\s/);
	const fitting = PROMPTS.filter(({ name }) => name.startsWith(word));
	if (!typed.startsWith("/") || fitting.length === 0) return null;
	return (
		<ul aria-label={t("promptsLabel")} className={styles.names} data-jb-prompt-names="">
			{fitting.map(({ name, about }) => (
				<li key={name}>
					<Button density="compact" hierarchy="secondary" onClick={() => onPick(name)}>
						{`/${name}`}
					</Button>
					<span>{t(about)}</span>
				</li>
			))}
		</ul>
	);
}
