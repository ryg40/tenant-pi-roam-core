// The strip over the screen that tells where a link leads before it opens. It lies over the rows, so that it changes
// no size of the terminal, and at the other end of the screen than the link. Twin of
// plugins-local/hc-terminal/link-strip.tsx (web links only).

import { Button, ButtonLink } from "@earendil-works/elanor-react";
import { useMessages } from "@earendil-works/pi-roam/v1/web";
import type { WebLink } from "./link-target.ts";
import type { ShownLink } from "./links.ts";
import { messages } from "./messages.ts";
import overlays from "./terminal-overlays.module.css";

/** Tells where `shown` leads. With touch it also has the button that opens it, since a finger holds no key. */
export function LinkStrip({
	shown: { link, by, low },
	onDone,
}: {
	readonly shown: ShownLink;
	readonly onDone: () => void;
}) {
	const { t } = useMessages(messages);
	const href = link.kind === "web" ? link.href : undefined;
	return (
		<output
			className={overlays.strip}
			data-over={by === "mouse" ? "" : undefined}
			data-terminal-link={link.kind}
			data-top={low ? "" : undefined}
		>
			<span className={overlays.stripWords}>
				<span className={overlays.stripWhat}>{t(whatOf(link, by))}</span>
				<span className={overlays.target}>{link.kind === "web" ? link.href : link.target}</span>
			</span>
			{by === "touch" ? (
				<span className={overlays.stripKeys}>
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

function whatOf(link: WebLink, by: ShownLink["by"]) {
	if (link.kind === "refused") return link.why === "host" ? "linkHides" : "linkKind";
	return by === "touch" ? "linkWeb" : "linkClickWeb";
}
