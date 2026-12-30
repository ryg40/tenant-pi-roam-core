// The line "Model of the chat" of the settings: which model answers under the board, and where the texts of the tickets go.

import { Button } from "@earendil-works/elanor-react";
import { PI_WORKSPACE } from "@earendil-works/pi-roam/v1";
import type { ModelChoice } from "@earendil-works/pi-roam/v1/harness";
import { ErrorLine, useAction, useMessages, useWorkspace } from "@earendil-works/pi-roam/v1/web";
import { ModelPicker, useSessionModels } from "@earendil-works/pi-roam/v1/web/providers";
import { type HeldChatSettings, useChatSettings } from "./hold.ts";
import { settingsMessages } from "./messages-settings.ts";
import styles from "./settings.module.css";

const INFO = ["info"] as const;

/** The line, once the server has it. */
export function ChatModelLine() {
	const hold = useChatSettings();
	return hold.kind === "ready" ? <ModelLine held={hold.held} /> : null;
}

function ModelLine({ held }: { readonly held: HeldChatSettings }) {
	const { t } = useMessages(settingsMessages);
	const action = useAction(held);
	const place = useWorkspace(PI_WORKSPACE, INFO);
	// The models are listed by the id of Pi itself, not by its general name.
	const pi = place.kind === "ready" ? place.held.data.info.workspace : undefined;
	const models = useSessionModels(pi, "new");
	const { model } = held.data;
	const choose = (choice: ModelChoice | null) => void action.overlap((ctx) => held.plain.choose({ choice }, ctx));
	return (
		<section aria-labelledby="jb-settings-chat" className={`${styles.card} ${styles.chat}`} data-jb-chat-settings="">
			<header className={styles.cardHead}>
				<div className={styles.headText}>
					<h2 className={styles.cardTitle} id="jb-settings-chat">
						{t("settingsChat")}
					</h2>
					<p className={styles.quiet} data-jb-chat-provider="">
						{model.kind === "model"
							? t("settingsChatWhere", model.provider)
							: t(model.kind === "none" ? "settingsChatNone" : "settingsReading")}
					</p>
					{model.kind === "model" && model.from === "sessions" ? (
						<p className={styles.quiet}>{t("settingsChatNoLight")}</p>
					) : null}
				</div>
				<div className={styles.actions}>
					<ModelPicker
						{...(pi !== undefined && { addProvidersAt: pi })}
						models={models.kind === "ready" ? models.rows : undefined}
						onChange={choose}
						value={model.kind === "model" ? model.choice : null}
					/>
					{model.kind === "model" && model.from === "chosen" ? (
						<Button
							className={styles.press}
							data-jb-chat-light=""
							hierarchy="secondary"
							onClick={() => choose(null)}
						>
							{t("settingsChatLight")}
						</Button>
					) : null}
				</div>
			</header>
			<ErrorLine text={action.error} />
		</section>
	);
}
