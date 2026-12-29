// The page: the known projects, or the worktrees of one. A row opens the actions of its worktree.

import { Button, ButtonLink, Container, Heading } from "@earendil-works/elanor-react";
import {
	AddIcon,
	type AppProps,
	ErrorLine,
	InputRow,
	NotAvailable,
	RowList,
	useHeld,
	useLinkHref,
	useLinks,
	useMe,
	useMessages,
	useSheet,
	ValueRow,
} from "@earendil-works/pi-roam/v1/web";
import { useEffect, useLayoutEffect, useState } from "react";
import { factsOf, nameOf } from "./facts.ts";
import { type HeldWorktrees, useFollowed, useOnline, useOrder, useOwner } from "./hold.ts";
import { messages } from "./messages.ts";
import { NewSheet } from "./new-sheet.tsx";
import { type Added, type AddOrder, type Project, Worktrees } from "./own.ts";
import { isFolder, pathTo } from "./route.ts";
import { Empty, Shown, Warning } from "./states.tsx";
import { type Unfinished, UnfinishedSheet, WorktreeSheet } from "./worktree-sheet.tsx";
import styles from "./worktrees-view.module.css";

/** Where a thing that is opened inside this app goes: to its own page. */
const DEFAULTS = { kind: "default" } as const;

/** How long the page waits between two asks. */
const EVERY_MS = 15_000;

/** The page. */
export function WorktreesView({ focus, route }: AppProps<string | null>) {
	const links = useLinks();
	const me = useMe();
	const held = useHeld(Worktrees, useOwner() ? {} : undefined, []);
	const { t } = useMessages(messages);
	useLayoutEffect(() => {
		if (focus !== null) links.replace(focus, DEFAULTS);
	}, [focus, links]);
	if (focus !== null) return null;
	if (held.kind === "unavailable" || (me?.kind === "person" && !me.owner)) return <NotAvailable />;
	const folder = route.value;
	return (
		<Container className={styles.page} data-tenant-page="" data-worktrees={folder ?? ""}>
			{held.kind === "failed" ? (
				<div data-semantic="negative" data-tenant-notice="">
					<ErrorLine text={held.error} />
				</div>
			) : held.kind === "loading" ? (
				<Empty title={t("reading")} />
			) : folder === null ? (
				<KnownProjects go={route.go} held={held.held} />
			) : (
				<ProjectPage folder={folder} held={held.held} key={folder} replace={route.replace} />
			)}
		</Container>
	);
}

function KnownProjects({ held, go }: { readonly held: HeldWorktrees; readonly go: (folder: string | null) => void }) {
	const { t } = useMessages(messages);
	const linkHref = useLinkHref();
	const followed = useFollowed(EVERY_MS, (ctx) => held.plain.projects({}, ctx));
	const [typed, setTyped] = useState("");
	const folder = typed.trim().replace(/\/+$/, "");
	const open = () => {
		if (isFolder(folder)) go(folder);
	};
	return (
		<>
			<div data-tenant-head="">
				<Heading level={1} size={3}>
					{t("title")}
				</Heading>
			</div>
			<section className={styles.part} data-tenant-card="">
				<Heading data-tenant-section="" level={2} size={4}>
					{t("projects")}
				</Heading>
				<div className={styles.part}>
					<Shown followed={followed}>
						{({ projects, unknown }) => (
							<>
								{unknown === "" ? null : <Warning>{t("projectsUnknown", unknown)}</Warning>}
								{projects.length === 0 ? (
									<Empty title={t("noProjects")}>{t("noProjectsWhat")}</Empty>
								) : (
									<>
										<p className={styles.path}>{t("projectsWhat")}</p>
										<RowList data={{ "data-tenant-list": "" }}>
											{projects.map(({ main, name, linked }) => (
												<ValueRow
													data={{ "data-worktrees-project": main }}
													description={<span className={styles.breaks}>{main}</span>}
													href={linkHref(pathTo(main))}
													key={main}
													label={name}
													value={t("linked", linked)}
												/>
											))}
										</RowList>
									</>
								)}
							</>
						)}
					</Shown>
				</div>
			</section>
			<div data-tenant-card="">
				<form
					className={styles.part}
					onSubmit={(event) => {
						event.preventDefault();
						open();
					}}
				>
					<RowList data={{ "data-tenant-list": "" }}>
						<InputRow
							data={{ "data-worktrees-folder": "" }}
							label={t("folder")}
							onChange={setTyped}
							placeholder={t("folderHint")}
							value={typed}
						/>
					</RowList>
					<div className={styles.submit}>
						<Button data-worktrees-open="" disabled={!isFolder(folder)} hierarchy="secondary" type="submit">
							{t("openFolder")}
						</Button>
					</div>
				</form>
			</div>
		</>
	);
}

const NEW = "new";

function ProjectPage({
	held,
	folder,
	replace,
}: {
	readonly held: HeldWorktrees;
	readonly folder: string;
	readonly replace: (folder: string | null) => void;
}) {
	const { t } = useMessages(messages);
	const linkHref = useLinkHref();
	const online = useOnline();
	const sheet = useSheet();
	const followed = useFollowed(EVERY_MS, (ctx) => held.plain.project({ folder }, ctx));
	// Here, so that an order without an answer outlives its sheet.
	const adding = useOrder<AddOrder, Added>(held, (order, ctx) => held.plain.add(order, ctx));
	/** The order of a session for each worktree, until it got its answer. */
	const [sessions] = useState(() => new Map<string, string>());
	const [chosen, setChosen] = useState<string>();
	const [unfinished, setUnfinished] = useState<Unfinished>();
	const project = followed.read?.value;
	// An address can name a worktree or a folder inside of one: the project takes its place.
	const main = project?.main;
	useEffect(() => {
		if (main !== undefined && main !== folder) replace(main);
	}, [main, folder, replace]);
	const worktree = project?.worktrees.find(({ path }) => path === chosen);
	const current = online && followed.problem === undefined;
	return (
		<>
			<div className={styles.head} data-tenant-head="">
				<div className={styles.name}>
					<Heading level={1} size={3}>
						{project?.name ?? t("title")}
					</Heading>
					<p className={styles.path}>{folder}</p>
				</div>
				<div className={styles.acts}>
					<ButtonLink data-worktrees-all="" hierarchy="tertiary" href={linkHref(pathTo(null))}>
						{t("allProjects")}
					</ButtonLink>
					{project === undefined ? null : (
						<Button
							data-worktrees-new=""
							disabled={!current}
							iconStart={<AddIcon />}
							onClick={() => sheet.open(NEW)}
						>
							{t("newWorktree")}
						</Button>
					)}
				</div>
			</div>
			<Shown followed={followed}>
				{(shown) => (
					<>
						{shown.usersUnknown === "" ? null : <Warning>{t("usersUnknown", shown.usersUnknown)}</Warning>}
						<div data-tenant-card="">
							<List onChoose={setChosen} project={shown} />
						</div>
						{sheet.isOpen(NEW) ? (
							<NewSheet
								adding={adding}
								onClose={() => sheet.close()}
								onMade={followed.again}
								onShow={(path) => {
									sheet.close();
									setChosen(path);
								}}
								project={shown}
							/>
						) : null}
						{worktree === undefined ? null : (
							<WorktreeSheet
								current={current}
								held={held}
								key={worktree.path}
								main={shown.main}
								onChanged={followed.again}
								onClose={() => setChosen(undefined)}
								onUnfinished={setUnfinished}
								sessions={sessions}
								worktree={worktree}
							/>
						)}
						{unfinished === undefined ? null : (
							<UnfinishedSheet onClose={() => setUnfinished(undefined)} unfinished={unfinished} />
						)}
					</>
				)}
			</Shown>
		</>
	);
}

function List({ project, onChoose }: { readonly project: Project; readonly onChoose: (path: string) => void }) {
	const { t } = useMessages(messages);
	return (
		<RowList data={{ "data-tenant-list": "" }}>
			{project.worktrees.map((one) => (
				<ValueRow
					data={{ "data-worktrees-row": one.path }}
					description={<span className={styles.breaks}>{[one.path, factsOf(one, t)].join(" · ")}</span>}
					key={one.path}
					label={nameOf(one, t)}
					onChoose={() => onChoose(one.path)}
					value={
						one.users.length === 0 ? "" : <span data-tenant-state="working">{t("users", one.users.length)}</span>
					}
				/>
			))}
		</RowList>
	);
}
