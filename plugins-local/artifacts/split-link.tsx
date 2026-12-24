// The visible way to what Shift and a click on a stored page do: the page beside the coordinator.

import { ButtonLink } from "@earendil-works/elanor-react";
import { useLinkHref, useMessages, ViewColumn2Icon } from "@earendil-works/pi-roam/v1/web";
import { useSplit } from "./hold.ts";
import { messages } from "./messages.ts";

/** The link for page `slug`; nothing on a phone and without the window of terminals. */
export function SplitLink({ slug, title }: { readonly slug: string; readonly title: string }) {
	const linkHref = useLinkHref();
	const { t } = useMessages(messages);
	const { path, onClick } = useSplit(slug);
	if (path === undefined) return null;
	return (
		<ButtonLink
			aria-label={t("splitOf", title)}
			data-artifacts-split={slug}
			density="compact"
			hierarchy="tertiary"
			href={linkHref(path)}
			iconStart={<ViewColumn2Icon />}
			onClick={onClick}
			title={t("split")}
		/>
	);
}
