// The settings of the board: the projects to tick, the fields of one of them, the texts of new tickets, and how the
// server signs in to Jira.

import { Button, Checkbox, Heading, IconButton } from "@earendil-works/elanor-react";
import type { Context } from "@earendil-works/pi-roam/v1";
import {
	ArrowBackIcon,
	ErrorLine,
	NotAvailable,
	RefreshIcon,
	useAction,
	useMessages,
} from "@earendil-works/pi-roam/v1/web";
import { useEffect, useId, useRef, useState } from "react";
import { ChatModelLine } from "./chat-settings.tsx";
import { type HeldBoards, type HeldSettings, useJiraSettings, useOnline, useSeen } from "./hold.ts";
import look from "./look.module.css";
import { settingsMessages } from "./messages-settings.ts";
import type { BoardList, BoardRef, ProjectRow, Setup } from "./own.ts";
import styles from "./settings.module.css";
import { ProjectFields } from "./settings-fields.tsx";
import { ReadTrouble, SaveNote, STYLES } from "./settings-notes.tsx";
import { TicketTexts } from "./settings-texts.tsx";
import { useSaves } from "./use-saves.ts";
import { useWrite } from "./use-write.ts";

/** What the settings get of the page around them. */
export type SettingsViewProps = {
	readonly setup: Extract<Setup, { readonly kind: "ready" }>;
	/** The boards of the ticked projects. */
	readonly boards: HeldBoards;
	/** The board to go back to; `null`: there is none yet. */
	readonly start: string | null;
	readonly onBoard: (id: string) => void;
	readonly onSavings: () => void;
};

/** The settings page. */
export function SettingsView({ setup, boards, start, onBoard, onSavings }: SettingsViewProps) {
	const { t } = useMessages(settingsMessages);
	const settings = useJiraSettings();
	const isOnline = useOnline();
	const held = settings.kind === "ready" ? settings.held : undefined;
	const now = held?.data.projects;
	/** Reads the projects and the boards of Jira again, not those that were kept. */
	const readAgain = useSeen(
		"projects",
		now?.kind === "projects" ? now.at : null,
		async (ctx) => held?.plain.seen(ctx),
		async (ctx) => {
			const [isRead] = await Promise.all([held?.plain.again(ctx), boards.plain.again(ctx)]);
			return isRead ?? false;
		},
	);
	const titleRef = useRef<HTMLHeadingElement>(null);
	useEffect(() => {
		// The gear that a person pressed is gone: a reader and the keyboard go on here. A focus beside the page stays.
		if (document.activeElement?.contains(titleRef.current)) titleRef.current?.focus({ preventScroll: true });
	}, []);
	return (
		<main className={`${look.look} ${styles.page}`} data-jb-page="settings">
			<div className={styles.frame}>
				<header className={styles.head}>
					<div className={styles.headText}>
						<Heading className={styles.title} level={1} ref={titleRef} size={3} tabIndex={-1}>
							{t("settingsTitle")}
						</Heading>
						<p className={styles.quiet}>{t("settingsIntro")}</p>
					</div>
					<div className={styles.actions}>
						<Button className={styles.press} data-jb-open-savings="" hierarchy="secondary" onClick={onSavings}>
							{t("settingsToSavings")}
						</Button>
						{start === null ? null : (
							<Button
								className={styles.press}
								data-jb-settings-back=""
								hierarchy="secondary"
								onClick={() => onBoard(start)}
							>
								<ArrowBackIcon />
								{t("settingsToBoard")}
							</Button>
						)}
					</div>
				</header>
				{isOnline ? null : (
					<output className={styles.note} data-tone="warning">
						{t("settingsOffline")}
					</output>
				)}
				{settings.kind === "loading" ? (
					<p className={styles.quiet}>{t("settingsReading")}</p>
				) : settings.kind === "unavailable" ? (
					<NotAvailable />
				) : settings.kind === "failed" ? (
					<ErrorLine text={settings.error} />
				) : (
					// With another Jira all of it begins again: its projects have revisions of their own.
					<Parts
						boards={boards}
						held={settings.held}
						key={setup.site}
						onBoard={onBoard}
						readAgain={readAgain}
						setup={setup}
					/>
				)}
			</div>
		</main>
	);
}

function Parts({
	held,
	setup,
	boards,
	onBoard,
	readAgain,
}: Pick<SettingsViewProps, "setup" | "boards" | "onBoard"> & ReadAgainProps) {
	const { t } = useMessages(settingsMessages);
	const { state, save } = useSaves();
	const write = useWrite(held);
	const { key, projects: now, templates } = held.data;
	const { list } = boards.data;
	const rows = now.kind === "projects" ? now.projects : [];
	const [chosen, setChosen] = useState<string>();
	const ticked = rows.filter((row) => row.ticked);
	const open = ticked.find(({ id }) => id === chosen) ?? ticked[0];
	const tick = async ({ site, id, name: what, revision: shown }: ProjectRow, on: boolean) => {
		const isSaved = await save({ write, what, id, shown }, (revision, ctx) =>
			held.plain.tick({ project: { site, id }, on, revision }, ctx),
		);
		// The next thing to do is to choose its fields, or to open its board. A project that the person opened meanwhile stays.
		if (isSaved && on) setChosen((now) => (now === chosen ? id : now));
	};
	return (
		<div>
			<SaveNote state={state} />
			<div className={styles.parts}>
				<section aria-labelledby="jb-settings-projects" className={`${styles.card} ${styles.projects}`}>
					<header className={styles.cardHead}>
						<div className={styles.headText}>
							<h2 className={styles.cardTitle} id="jb-settings-projects">
								{t("settingsProjects")}
							</h2>
							<p className={styles.quiet}>{t("settingsProjectsWord")}</p>
						</div>
						<ReadAgain held={held} readAgain={readAgain} />
					</header>
					{list.kind === "failed" && now.kind !== "failed" ? (
						<ReadTrouble title={t("settingsBoardsTrouble")} trouble={list.trouble} variable={key} />
					) : null}
					{now.kind === "reading" ? (
						<p className={styles.inner}>{t("settingsReading")}</p>
					) : now.kind === "failed" ? (
						<ReadTrouble trouble={now.trouble} variable={key} />
					) : now.projects.length === 0 ? (
						<p className={styles.inner}>{t("settingsNoProjects")}</p>
					) : (
						<ul className={styles.list}>
							{now.projects.map((row) => (
								<ProjectItem
									isOpen={row === open}
									key={`${row.site} ${row.id}`}
									onOpen={() => setChosen(row.id)}
									onTick={(on) => void tick(row, on)}
									row={row}
								/>
							))}
						</ul>
					)}
					{now.kind === "projects" ? <p className={styles.cardFoot}>{t("settingsProjectsAll")}</p> : null}
				</section>
				{open === undefined ? (
					now.kind === "projects" && now.projects.length > 0 ? (
						<p className={`${styles.card} ${styles.fields} ${styles.inner}`}>{t("settingsNoneTicked")}</p>
					) : null
				) : (
					<ProjectFields
						key={`${open.site} ${open.id}`}
						project={open}
						save={save}
						top={<BoardsOf boards={list} onBoard={onBoard} project={open} />}
						variable={key}
					/>
				)}
				<SignIn setup={setup} variable={key} />
				<ChatModelLine />
				<TicketTexts held={held} templates={templates} />
			</div>
		</div>
	);
}

/** One project: its tick, and for a ticked one the button that opens its fields. */
function ProjectItem({
	row,
	isOpen,
	onTick,
	onOpen,
}: {
	readonly row: ProjectRow;
	readonly isOpen: boolean;
	readonly onTick: (on: boolean) => void;
	readonly onOpen: () => void;
}) {
	const { t } = useMessages(settingsMessages);
	const id = useId();
	const words = (
		<>
			<span className={styles.projectName}>{row.name}</span>
			<span className={styles.quiet}>{t("settingsFieldsOf", row.key, t(STYLES[row.style]))}</span>
		</>
	);
	return (
		<li className={styles.project} data-jb-project={row.key} data-open={isOpen ? "" : undefined}>
			<Checkbox.Root
				aria-label={t("settingsUseProject", row.name)}
				checked={row.ticked}
				className={styles.check}
				id={id}
				onCheckedChange={onTick}
			>
				<Checkbox.Indicator />
			</Checkbox.Root>
			{row.ticked ? (
				<button aria-current={isOpen} className={styles.projectOpen} onClick={onOpen} type="button">
					{words}
				</button>
			) : (
				<label className={styles.projectOpen} htmlFor={id}>
					{words}
				</label>
			)}
		</li>
	);
}

/** The way to the board of a project; its other boards stand in the choice there. */
function BoardsOf({
	project,
	boards,
	onBoard,
}: {
	readonly project: ProjectRow;
	readonly boards: BoardList;
	readonly onBoard: (id: string) => void;
}) {
	const { t } = useMessages(settingsMessages);
	if (boards.kind !== "list") return null;
	const its: BoardRef | undefined = boards.boards.find((one) => one.project.key === project.key);
	if (its === undefined) return <p className={styles.quiet}>{t("settingsNoBoard")}</p>;
	return (
		<Button
			className={styles.press}
			data-jb-open-board=""
			hierarchy="primary"
			onClick={() => onBoard(its.id)}
			title={its.name}
		>
			{t("settingsOpenBoard")}
		</Button>
	);
}

type ReadAgainProps = { readonly held: HeldSettings; readonly readAgain: (ctx: Context) => Promise<void> };

function ReadAgain({ held, readAgain }: ReadAgainProps) {
	const { t } = useMessages(settingsMessages);
	const action = useAction(held);
	return (
		<IconButton
			aria-label={t("settingsReadAgain")}
			className={styles.icon}
			density="compact"
			disabled={action.pending}
			hierarchy="tertiary"
			onClick={() => void action.run(readAgain)}
			title={t("settingsReadAgain")}
		>
			<RefreshIcon />
		</IconButton>
	);
}

function SignIn({ setup, variable }: { readonly setup: SettingsViewProps["setup"]; readonly variable: string | null }) {
	const { t } = useMessages(settingsMessages);
	return (
		<section aria-labelledby="jb-settings-sign-in" className={`${styles.card} ${styles.signIn}`}>
			<header className={styles.cardHead}>
				<h2 className={styles.cardTitle} id="jb-settings-sign-in">
					{t("settingsSignIn")}
				</h2>
			</header>
			<div className={styles.inner} data-jb-sign-in="">
				{setup.way === "demo" || variable === null ? (
					<p>{t("settingsSignInDemo")}</p>
				) : (
					<>
						<p>{t("settingsSignInSite", setup.site)}</p>
						<p>{t("settingsSignInKey", variable)}</p>
						<p>{t("settingsSignInName")}</p>
					</>
				)}
			</div>
		</section>
	);
}
