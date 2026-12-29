// The page side: the start page, and the owner's button in the title bar that opens the same form on every page.

import { Button } from "@earendil-works/elanor-react";
import { defineFacet, Translations } from "@earendil-works/pi-roam/v1";
import {
	AddIcon,
	appView,
	Components,
	command,
	componentOf,
	pageHold,
	useMessages,
} from "@earendil-works/pi-roam/v1/web";
import { TitleBarItem } from "@earendil-works/pi-roam/v1/web/chrome";
import { useState } from "react";
import { StartActionsHold } from "./by-key.tsx";
import { DialogView, StartDialog } from "./dialog.tsx";
import { FirstTerminal, FirstTerminalView } from "./first-terminal.tsx";
import { StartApp, useOwner } from "./hold.ts";
import { messages } from "./messages.ts";
import { hcStartPlugin } from "./plugin.ts";
import { folderRoute } from "./route.ts";
import { ModelChoice, ModelChoiceView } from "./start-parts.tsx";
import { StartSheet } from "./start-sheet.tsx";
import { StartView } from "./start-view.tsx";
import { StartThread, ThreadStart, ThreadStartView } from "./thread-start.tsx";
import styles from "./web.module.css";

export default defineFacet((_host, self) => {
	// Not listed: a listed app shows for everyone, and this one is for owners. They get the button in the title bar.
	appView(self, {
		id: StartApp,
		title: messages.message("title"),
		icon: AddIcon,
		component: StartView,
		route: folderRoute,
		listed: false,
	});
	self.contribute(Components, [
		componentOf(StartDialog, DialogView),
		componentOf(FirstTerminal, FirstTerminalView),
		componentOf(ThreadStart, ThreadStartView),
		componentOf(ModelChoice, ModelChoiceView),
	]);
	command(self, StartThread);
	pageHold(self, StartButton);
	pageHold(self, StartActionsHold);
	self.contribute(Translations, messages.translations);
});

/** The button; nothing for a person who is not an owner. hc is read only while the sheet is open. */
function StartButton() {
	const owner = useOwner();
	const [open, setOpen] = useState(false);
	const { t } = useMessages(messages);
	if (!owner) return null;
	return (
		<>
			<TitleBarItem id={hcStartPlugin.id("open")}>
				<Button
					aria-haspopup="dialog"
					aria-label={t("open")}
					data-hc-start-open=""
					hierarchy="tertiary"
					iconStart={<AddIcon />}
					onClick={() => setOpen(true)}
				>
					<span className={styles.name}>{t("title")}</span>
				</Button>
			</TitleBarItem>
			{open ? <StartSheet onClose={() => setOpen(false)} /> : null}
		</>
	);
}
