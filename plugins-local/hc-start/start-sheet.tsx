// The small panel: the start form over any page.

import { ActionRow, homePath, RowList, RowSheet, TerminalIcon, useMessages } from "@earendil-works/pi-roam/v1/web";
import { StartApp } from "./hold.ts";
import { WithBoard } from "./live.tsx";
import { messages } from "./messages.ts";
import { StartForm } from "./start-form.tsx";

/** The panel. */
export function StartSheet({ onClose }: { readonly onClose: () => void }) {
	const { t } = useMessages(messages);
	return (
		<RowSheet
			data={{ "data-hc-start-sheet": "", "data-tenant-page": "" }}
			Icon={TerminalIcon}
			line={null}
			onClose={onClose}
			title={t("newTerminal")}
		>
			{() => (
				<>
					<WithBoard>{(held, board) => <StartForm board={board} held={held} />}</WithBoard>
					<RowList data={{ "data-tenant-list": "" }}>
						<ActionRow href={homePath([], StartApp)} label={t("page")} />
					</RowList>
				</>
			)}
		</RowSheet>
	);
}
