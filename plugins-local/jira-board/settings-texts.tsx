// The three texts of a new ticket. What a person types stays in this browser until it is saved or they take it away: a
// press elsewhere, a slow save, a change in another window and a closed page do not lose it.

import { Button, SegmentedControl, TextArea } from "@earendil-works/elanor-react";
import { int, nullable, obj, type Static, str } from "@earendil-works/pi-roam/v1";
import { slotOf, useHost, useMessages, usePageSlot } from "@earendil-works/pi-roam/v1/web";
import { useLayoutEffect, useState } from "react";
import { type HeldSettings, slots } from "./hold.ts";
import { settingsMessages } from "./messages-settings.ts";
import type { Template } from "./own.ts";
import styles from "./settings.module.css";
import { whyNotSaved } from "./use-saves.ts";
import { useWrite } from "./use-write.ts";

type Name = Template["name"];

/** The longest text that Jira takes. */
const MAX_TEXT = 32_767;

const Typed = obj({
	text: str(),
	/** The revision of the saved text that the person began from. */
	revision: int(),
});

const TypedSlot = slots.pageSlot<Static<typeof Typed> | null>("template", {
	initial: null,
	stored: { version: 1, schema: nullable(Typed), evict: "last" },
});

const NAMES = {
	story: ["settingsTextStory", "settingsTextForStory"],
	bug: ["settingsTextBug", "settingsTextForBug"],
	task: ["settingsTextTask", "settingsTextForTask"],
} as const;

/** What became of the last press on a text. */
type Press =
	| { readonly kind: "none" }
	| { readonly kind: "saving" }
	| { readonly kind: "failed"; readonly why: string };

const NONE: Press = { kind: "none" };

/** The texts, one open at a time. */
export function TicketTexts({
	held,
	templates,
}: {
	readonly held: HeldSettings;
	readonly templates: readonly Template[];
}) {
	const { t } = useMessages(settingsMessages);
	const [name, setName] = useState<Name>("story");
	const write = useWrite(held);
	const [presses, setPresses] = useState<Readonly<Record<Name, Press>>>({ story: NONE, bug: NONE, task: NONE });
	const template = templates.find((one) => one.name === name);
	const save = async (text: string | null, revision: number): Promise<boolean> => {
		setPresses((now) => ({ ...now, [name]: { kind: "saving" } }));
		const why = whyNotSaved(await write.send((ctx) => held.plain.write({ name, text, revision }, ctx)), t);
		setPresses((now) => ({ ...now, [name]: why === undefined ? NONE : { kind: "failed", why } }));
		return why === undefined;
	};
	return (
		<section aria-labelledby="jb-settings-texts" className={`${styles.card} ${styles.texts}`}>
			<header className={styles.cardHead}>
				<div className={styles.headText}>
					<h2 className={styles.cardTitle} id="jb-settings-texts">
						{t("settingsTexts")}
					</h2>
					<p className={styles.quiet}>{t("settingsTextsWhy")}</p>
				</div>
				<SegmentedControl.Root<Name>
					aria-label={t("settingsTexts")}
					onValueChange={([next]) => {
						if (next !== undefined) setName(next);
					}}
					value={[name]}
				>
					{templates.map((one) => (
						<TextTab key={one.name} template={one} />
					))}
				</SegmentedControl.Root>
			</header>
			{template === undefined ? null : (
				<OneText
					forget={() => setPresses((now) => ({ ...now, [name]: NONE }))}
					key={name}
					press={presses[name]}
					save={save}
					template={template}
				/>
			)}
		</section>
	);
}

/** The name of a text, with a word when what a person typed there is not saved. */
function TextTab({ template }: { readonly template: Template }) {
	const { t } = useMessages(settingsMessages);
	const [typed] = usePageSlot(TypedSlot, template.name);
	const isUnsaved = typed !== null && typed.text !== template.text;
	return (
		<SegmentedControl.Item
			className={`${styles.press} ${styles.name}`}
			data-jb-text={template.name}
			value={template.name}
		>
			{t(NAMES[template.name][0])}
			{isUnsaved ? <span className={styles.unsaved}>{t("settingsTextUnsaved")}</span> : null}
		</SegmentedControl.Item>
	);
}

/** One text with its presses. While one runs, the text is read-only: its end takes away what stands there. */
function OneText({
	template: { name, text: saved, revision, changed },
	press,
	forget,
	save,
}: {
	readonly template: Template;
	readonly press: Press;
	/** Forgets what became of the last press. */
	readonly forget: () => void;
	readonly save: (text: string | null, revision: number) => Promise<boolean>;
}) {
	const { t } = useMessages(settingsMessages);
	const slot = slotOf(useHost(), TypedSlot, name);
	const [typed] = usePageSlot(TypedSlot, name);
	const [isKept, setKept] = useState(true);
	const [isAsking, setAsking] = useState(false);
	const mine = typed !== null && typed.text !== saved ? typed : null;
	const isSaving = press.kind === "saving";
	const began = mine?.revision ?? revision;
	const isOver = !isSaving && began !== revision;
	/** Without words that wait for it, a press that failed says nothing any more. */
	const drop = () => {
		forget();
		return slot.set(null);
	};
	// The typed words are the saved ones now: a save whose answer was lost has arrived after all. Before the page shows it.
	useLayoutEffect(() => {
		if (typed !== null && mine === null && !isSaving) drop();
	});
	const type = (text: string) => setKept(text === saved ? drop() : slot.set({ text, revision: began }));
	const send = async (text: string | null) => {
		// The person can have left the page and typed again meanwhile.
		if (await save(text, revision)) slot.set((now) => (now === typed ? null : now));
	};
	return (
		<div className={styles.inner}>
			<p className={styles.quiet} id="jb-settings-text-for">
				{t(NAMES[name][1])}
			</p>
			<TextArea
				aria-describedby="jb-settings-text-for"
				aria-label={`${t("settingsTexts")}: ${t(NAMES[name][0])}`}
				className={styles.text}
				data-jb-text-input={name}
				maxLength={MAX_TEXT}
				monospace
				onValueChange={type}
				readOnly={isSaving}
				rows={16}
				value={mine?.text ?? saved}
			/>
			{isOver ? (
				<div className={styles.note} data-jb-text-over="" data-tone="warning" role="alert">
					<p>{t("settingsTextConflict")}</p>
					<details>
						<summary>{t("settingsTextNow")}</summary>
						<pre className={styles.savedText}>{saved}</pre>
					</details>
				</div>
			) : press.kind === "failed" ? (
				<p className={styles.note} data-tone="negative" role="alert">
					{press.why}
				</p>
			) : null}
			{isAsking ? (
				<fieldset aria-label={t("settingsTextFirst")} className={styles.ask}>
					<p>{t("settingsTextFirstAsk")}</p>
					<Button
						autoFocus
						className={styles.press}
						data-jb-text-first-yes=""
						hierarchy="primary"
						onClick={() => {
							setAsking(false);
							void send(null);
						}}
					>
						{t("settingsTextFirstYes")}
					</Button>
					<Button className={styles.press} hierarchy="secondary" onClick={() => setAsking(false)}>
						{t("settingsTextFirstNo")}
					</Button>
				</fieldset>
			) : (
				<div className={styles.actions}>
					<Button
						className={styles.press}
						data-jb-text-save=""
						disabled={mine === null}
						hierarchy="primary"
						onClick={() => void send(mine?.text ?? saved)}
						pending={isSaving}
					>
						{isOver ? t("settingsTextOver") : t("settingsTextSave")}
					</Button>
					{mine === null ? null : (
						<Button className={styles.press} disabled={isSaving} hierarchy="secondary" onClick={drop}>
							{t("settingsTextBack")}
						</Button>
					)}
					{changed ? (
						<Button
							className={styles.press}
							data-jb-text-first=""
							disabled={isSaving}
							hierarchy="tertiary"
							onClick={() => setAsking(true)}
						>
							{t("settingsTextFirst")}
						</Button>
					) : null}
					<output className={styles.quiet}>
						{isSaving
							? t("settingsSaving")
							: mine === null || isOver
								? ""
								: t(isKept ? "settingsTextKept" : "settingsTextNotKept")}
					</output>
				</div>
			)}
		</div>
	);
}
