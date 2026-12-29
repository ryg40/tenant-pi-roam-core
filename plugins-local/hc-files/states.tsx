// What stands in the place of something that is not there, and the mark of something old.

import { EmptyState, Notice } from "@earendil-works/elanor-react";
import { useMessages } from "@earendil-works/pi-roam/v1/web";
import { createContext, type ReactNode, useContext } from "react";
import styles from "./files-view.module.css";
import { type Followed, useOnline } from "./hold.ts";
import { messages, type Words } from "./messages.ts";
import type { Hidden, Not } from "./own.ts";

/** A state with nothing to list. */
export function Empty({ title, children }: { readonly title: string; readonly children?: ReactNode }) {
	return (
		<EmptyState.Root className={styles.empty} data-hc-files-empty="" data-tenant-empty="">
			<EmptyState.Body>
				<EmptyState.Copy>
					<EmptyState.Title level={2}>{title}</EmptyState.Title>
					{children === undefined ? null : <EmptyState.Description>{children}</EmptyState.Description>}
				</EmptyState.Copy>
			</EmptyState.Body>
		</EmptyState.Root>
	);
}

/** Something the reader must know. */
export function Warning({ children }: { readonly children: ReactNode }) {
	return (
		<Notice.Root semantic="warning">
			<Notice.Icon />
			<Notice.Title>{children}</Notice.Title>
		</Notice.Root>
	);
}

/** A reason in words, with the program's own ones behind it. */
export function reasonText(problem: Not | string, t: Words): string {
	if (typeof problem === "string") return problem;
	return `${t(`not.${problem.why}`)}${problem.detail === "" ? "" : ` (${problem.detail})`}`;
}

/** Whether a `Shown` around this one says already that what the page has is old. */
const SaidOld = createContext(false);

/** What `followed` read, drawn by `children`, under a warning when it is old; else why there is nothing. */
export function Shown<T>({
	followed: { read, problem },
	children,
}: {
	readonly followed: Followed<T>;
	readonly children: (value: T) => ReactNode;
}) {
	const online = useOnline();
	const said = useContext(SaidOld);
	const { t } = useMessages(messages);
	const old = !online || problem !== undefined;
	const why = problem === undefined ? "" : reasonText(problem, t);
	if (read === undefined) return <Empty title={online ? why || t("reading") : t("pageOffline")} />;
	return (
		<SaidOld value={said || old}>
			{said || !old ? null : (
				<div data-hc-files-old="">
					<Warning>
						{t("old", read.at)} {online ? why : t("pageOffline")}
					</Warning>
				</div>
			)}
			{children(read.value)}
		</SaidOld>
	);
}

const CONTENT_TEXTS = { secret: "hiddenSecret", ignored: "hiddenIgnored", unknown: "hiddenUnknown" } as const;

/** In the place of a content that is not shown. */
export function HiddenContent({ why }: { readonly why: Hidden }) {
	const { t } = useMessages(messages);
	return (
		<div data-hc-files-hidden={why}>
			<Empty title={t(CONTENT_TEXTS[why])} />
		</div>
	);
}
