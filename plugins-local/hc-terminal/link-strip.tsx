// The strip over the screen that tells where a link leads before it opens. It lies over the rows, so that it changes
// no size of the terminal, and at the other end of the screen than the link.
// Twin: apps/roam/plugins/terminals/link-strip.tsx (web links only).

import { Button, ButtonLink } from "@earendil-works/elanor-react";
import { homePath, useLinkHref, useMessages } from "@earendil-works/pi-roam/v1/web";
import { filesApp } from "./files-app.ts";
import type { Link, ShownLink } from "./links.ts";
import { messages } from "./messages.ts";
import styles from "./terminal-page.module.css";

/** Where links of the terminal at `address` lead: the address that the browser opens; `undefined` for one that does not open. */
export function useHrefOf(address: string): (link: Link) => string | undefined {
	const linkHref = useLinkHref();
	return (link) => {
		switch (link.kind) {
			case "web":
				return link.href;
			case "refused":
				return undefined;
			case "file": {
				const { path, folder, line } = link;
				const shown = folder ? ["files"] : line === null ? ["file"] : ["line", `${line}`];
				const names = path === "" ? [] : path.split("/");
				return linkHref(homePath([...address.split("/"), "-", ...shown, ...names], filesApp));
			}
		}
	};
}

/** Tells where `shown` leads. With touch it also has the button that opens it, since a finger holds no key. */
export function LinkStrip({
	shown: { link, by, low },
	href,
	onDone,
}: {
	readonly shown: ShownLink;
	readonly href: string | undefined;
	readonly onDone: () => void;
}) {
	const { t } = useMessages(messages);
	return (
		<output
			className={styles.strip}
			data-hc-terminal-link={link.kind}
			data-over={by === "mouse" ? "" : undefined}
			data-top={low ? "" : undefined}
		>
			<span className={styles.stripWords}>
				<span className={styles.stripWhat}>{t(whatOf(link, by))}</span>
				<span className={styles.target}>{targetOf(link)}</span>
			</span>
			{by === "touch" ? (
				<span className={styles.stripKeys}>
					{href === undefined ? null : (
						<ButtonLink
							hierarchy="primary"
							href={href}
							onClick={onDone}
							rel="noopener noreferrer"
							target="_blank"
						>
							{t("linkOpen")}
						</ButtonLink>
					)}
					<Button hierarchy="tertiary" onClick={onDone}>
						{t("linkClose")}
					</Button>
				</span>
			) : null}
		</output>
	);
}

function whatOf(link: Link, by: ShownLink["by"]) {
	if (link.kind === "refused") return link.why === "host" ? "linkHides" : "linkKind";
	if (by === "touch") return link.kind === "web" ? "linkWeb" : "linkFile";
	return link.kind === "web" ? "linkClickWeb" : "linkClickFile";
}

function targetOf(link: Link): string {
	switch (link.kind) {
		case "web":
			return link.href;
		case "refused":
			return link.target;
		case "file":
			return `${link.path === "" ? "." : link.path}${link.line === null ? "" : `:${link.line}`}`;
	}
}
