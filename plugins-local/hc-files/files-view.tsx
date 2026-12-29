// The Files page: the list of terminals, or the folder of one with its changes, its files or its prompts.

import { ButtonLink, Heading } from "@earendil-works/elanor-react";
import {
	type AppProps,
	ArrowBackIcon,
	ErrorLine,
	ForumIcon,
	type Held,
	NotAvailable,
	TerminalIcon,
	useHeld,
	useLinkHref,
	useLinks,
	useMe,
	useMessages,
	useNarrowViewport,
} from "@earendil-works/pi-roam/v1/web";
import { useLayoutEffect } from "react";
import { ChangesView } from "./changes-view.tsx";
import { FileView } from "./file-view.tsx";
import styles from "./files-view.module.css";
import { FolderView } from "./folder-view.tsx";
import { useChatPath } from "./hc-chat.ts";
import { useFollowed, useOwner } from "./hold.ts";
import { messages, type Words } from "./messages.ts";
import { type Folder, HcFolder, type Repository } from "./own.ts";
import { FIRST, type FilesRoute, filesPath, type Shown, useTerminalPath } from "./route.ts";
import { Shown as Read } from "./states.tsx";
import { TerminalList } from "./terminal-list.tsx";
import { TimelineView } from "./timeline-view.tsx";

/** The wait between two reads of where the terminal works. */
const EVERY_MS = 5000;

/** Where a thing that is opened inside this app goes: to its own page. */
const DEFAULTS = { kind: "default" } as const;

/** The page. */
export function FilesView({ focus, route }: AppProps<FilesRoute>) {
	const links = useLinks();
	const known = useMe() !== undefined;
	const owner = useOwner();
	useLayoutEffect(() => {
		if (focus !== null) links.replace(focus, DEFAULTS);
	}, [focus, links]);
	if (focus !== null || !known) return null;
	if (!owner) return <NotAvailable />;
	const at = route.value;
	return (
		<div
			className={styles.page}
			data-hc-files={at.kind === "terminal" ? at.shown.kind : "terminals"}
			data-tenant-page="window"
		>
			{at.kind === "terminals" ? (
				<TerminalList folder={at.folder} />
			) : (
				<TerminalFolder address={at.address} key={at.address} shown={at.shown} />
			)}
		</div>
	);
}

function TerminalFolder({ address, shown }: { readonly address: string; readonly shown: Shown }) {
	const hold = useHeld(HcFolder, { address }, []);
	if (hold.kind === "unavailable") return <NotAvailable />;
	if (hold.kind === "failed") return <ErrorLine text={hold.error} />;
	if (hold.kind === "loading") return null;
	return <FolderShown address={address} held={hold.held} shown={shown} />;
}

/** The held folder of one terminal. */
export type HeldFolder = Held<typeof HcFolder>;

function FolderShown({
	address,
	held,
	shown,
}: {
	readonly address: string;
	readonly held: HeldFolder;
	readonly shown: Shown;
}) {
	const overview = useFollowed<Folder>("overview", EVERY_MS, (_last, ctx) => held.plain.overview({}, ctx));
	const folder = overview.read?.value;
	return (
		<>
			<Head address={address} folder={folder} shown={shown} />
			{shown.kind === "timeline" ? (
				<TimelineView address={address} />
			) : (
				<Read followed={overview}>
					{(at) => <Part address={address} folder={at} held={held} key={at.root} shown={shown} />}
				</Read>
			)}
		</>
	);
}

/** What a part of the page gets. */
export type PartProps<K extends Shown["kind"]> = {
	readonly address: string;
	readonly folder: Folder;
	readonly held: HeldFolder;
	readonly shown: Extract<Shown, { kind: K }>;
};

function Part({ shown, ...at }: Omit<PartProps<"changes">, "shown"> & { readonly shown: Shown }) {
	switch (shown.kind) {
		case "changes":
			return <ChangesView {...at} shown={shown} />;
		case "files":
			return <FolderView {...at} key={shown.path} shown={shown} />;
		case "file":
			return <FileView {...at} key={shown.path} shown={shown} />;
		case "timeline":
			return null;
	}
}

function Head({
	address,
	folder,
	shown,
}: {
	readonly address: string;
	readonly folder: Folder | undefined;
	readonly shown: Shown;
}) {
	const linkHref = useLinkHref();
	const terminalPath = useTerminalPath();
	const chatPath = useChatPath();
	const narrow = useNarrowViewport();
	const { t } = useMessages(messages);
	const parts = [
		{ kind: "changes", to: FIRST },
		{ kind: "files", to: { kind: "files", path: folder?.below ?? "" } },
		{ kind: "timeline", to: { kind: "timeline" } },
	] as const;
	const open = shown.kind === "file" ? "files" : shown.kind;
	return (
		<header className={styles.head} data-tenant-head="">
			<div className={styles.top}>
				<ButtonLink
					aria-label={t("allTerminals")}
					hierarchy="tertiary"
					href={linkHref(filesPath(null))}
					iconStart={<ArrowBackIcon />}
				/>
				<div className={styles.who}>
					<Heading className={styles.name} level={1} size={5}>
						{folder?.title || folder?.name || address}
					</Heading>
					<p className={styles.where} data-hc-files-where="">
						<bdi>{folder?.shown ?? address}</bdi>
						{folder === undefined ? null : <span>{repositoryText(folder.repository, t)}</span>}
					</p>
				</div>
				{terminalPath === undefined ? null : (
					<ButtonLink
						aria-label={t("terminal")}
						hierarchy="tertiary"
						href={linkHref(terminalPath(address))}
						iconStart={<TerminalIcon />}
					/>
				)}
				{chatPath === undefined ? null : (
					<ButtonLink
						aria-label={t("chat")}
						hierarchy="tertiary"
						href={linkHref(chatPath(address))}
						iconStart={<ForumIcon />}
					/>
				)}
			</div>
			<nav aria-label={t("sections")} className={styles.sections} data-tenant-tabs="">
				{parts.map(({ kind, to }) => (
					<ButtonLink
						aria-current={open === kind ? "page" : undefined}
						data-hc-files-part={kind}
						density={narrow ? "default" : "compact"}
						hierarchy={open === kind ? "secondary" : "tertiary"}
						href={linkHref(filesPath(address, to))}
						key={kind}
					>
						{t(kind)}
					</ButtonLink>
				))}
			</nav>
		</header>
	);
}

/** The branch, and the main folder of a worktree. */
function repositoryText(repository: Repository | null, t: Words): string {
	if (repository === null) return t("noRepository");
	const { branch, head, worktree, name } = repository;
	const at = branch || (head === "" ? t("unborn") : t("detached", head));
	return worktree ? `${at} · ${t("worktreeOf", name)}` : at;
}
