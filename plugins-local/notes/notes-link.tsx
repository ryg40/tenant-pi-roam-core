// The owner's link to Notes in the title bar (`tenant.bar` places it behind "Pages", or in the alarm slot when waiting
// text cannot be saved). Keeps a `NoteSaver` alive for each project in `PendingProjects` that no editor has open, and
// ties this plugin generation's `beforeunload` guard to `PendingProjects`. Zero work at rest when nothing waits.

import { ButtonLink } from "@earendil-works/elanor-react";
import { EditSquareIcon, useHost, useLinkHref, useMessages, usePageSlot } from "@earendil-works/pi-roam/v1/web";
import { TitleBarItem } from "@earendil-works/pi-roam/v1/web/chrome";
import { useCallback, useEffect, useSyncExternalStore } from "react";
import { type HeldProjectNote, PendingProjects, useOnline, useOwner, useProjectNote } from "./hold.ts";
import { messages } from "./messages.ts";
import { useDriveSaver } from "./note-editor.tsx";
import { backgroundProjectsOf, hostVersion, keepBeforeUnload, saverOf, subscribeHost } from "./note-saver.ts";
import styles from "./notes-link.module.css";
import { notesPlugin } from "./plugin.ts";
import { nameOf, pathTo } from "./route.ts";

/** The title bar link and background saver host; renders nothing for non-owners. */
export function NotesLink() {
	const host = useHost();
	const owner = useOwner();
	const online = useOnline();
	const linkHref = useLinkHref();
	const { t } = useMessages(messages);
	const [pending] = usePageSlot(PendingProjects);
	const subscribe = useCallback((listener: () => void) => subscribeHost(host, listener), [host]);
	useSyncExternalStore(subscribe, () => hostVersion(host));
	useEffect(() => keepBeforeUnload(host), [host]);
	if (!owner) return null;

	const { background, blocked } = backgroundProjectsOf(host, pending, online);
	const first = blocked[0];
	const hasError = blocked.some((item) => item.tone === "error");
	const names = blocked.map((item) => nameOf(item.project));
	const label =
		blocked.length === 0
			? ""
			: blocked.length === 1
				? t("linkWaitingOne", names[0]!)
				: t("linkWaitingMany", names[0]!, blocked.length - 1);
	const target =
		first === undefined ? { kind: "default" as const } : { kind: "folder" as const, folder: first.project };
	const description = first === undefined ? t("open") : t("openWaiting", names.join(", "));

	return (
		<>
			{background.map((project) => (
				<BackgroundSaver key={project} project={project} />
			))}
			<TitleBarItem id={notesPlugin.id(first === undefined ? "open" : "alarm")}>
				<ButtonLink
					aria-label={description}
					hierarchy="tertiary"
					href={linkHref(pathTo(target))}
					iconStart={<EditSquareIcon />}
					title={first === undefined ? undefined : description}
				>
					<span className={styles.name}>{t("title")}</span>
					{first === undefined ? null : (
						<span className={styles.waiting} data-tone={hasError ? "error" : "warning"}>
							{label}
						</span>
					)}
				</ButtonLink>
			</TitleBarItem>
		</>
	);
}

/** Holds `ProjectNote` for one waiting project whose editor is closed, driving the same `NoteSaver`. */
function BackgroundSaver({ project }: { readonly project: string }) {
	const host = useHost();
	const hold = useProjectNote(project);
	useEffect(() => {
		if (hold.kind === "failed") saverOf(host, project).failHold(hold.error);
	}, [hold, host, project]);
	return hold.kind === "ready" ? <BackgroundSaverReady held={hold.held} project={project} /> : null;
}

function BackgroundSaverReady({ project, held }: { readonly project: string; readonly held: HeldProjectNote }) {
	useDriveSaver(project, held, "background");
	return null;
}
