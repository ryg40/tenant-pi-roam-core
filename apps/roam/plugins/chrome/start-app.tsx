// The current Pi's shared Start app setting, offered in Preferences to its owners.

import { DefaultApp, type ViewId } from "@earendil-works/pi-roam/v1";
import { StartApp } from "@earendil-works/pi-roam/v1/home";
import {
	Apps,
	ErrorLine,
	RowHeading,
	RowList,
	useHeld,
	useMe,
	useMessages,
	useMessageText,
	useRegistry,
} from "@earendil-works/pi-roam/v1/web";
import { HomeParts } from "@earendil-works/pi-roam/v1/web/home";
import { PreferenceChoice } from "@earendil-works/pi-roam/v1/web/preferences";
import styles from "./me-sections.module.css";
import { messages } from "./messages.ts";

/** The current Pi's Start app row, only while the person has its live set tick. */
export function StartAppPreference() {
	const me = useMe();
	const hold = useHeld(DefaultApp, me?.kind === "person" && me.owner ? {} : undefined, APP);
	const apps = useRegistry(Apps);
	const parts = useRegistry(HomeParts);
	const { t } = useMessages(messages);
	const text = useMessageText();
	if (hold.kind === "failed") return <ErrorLine text={hold.error} />;
	if (hold.kind !== "ready") return null;
	// The page the start app leads owners to: a choice where its part has a title.
	const ownersPage = [...(parts?.values() ?? [])].find(({ value }) => value.slot === "coding")?.value;
	const ownersTitle = ownersPage?.slot === "coding" ? ownersPage.title : undefined;
	const current = hold.held.data.app;
	const setter = hold.held.can.set;
	if (setter === undefined) return null;
	const listed = [...(apps?.byId.values() ?? [])]
		.filter(({ value }) => value.listed)
		.map(({ value }) => ({ value: value.id, label: text(value.title) }));
	const options = ownersTitle === undefined ? listed : [{ value: StartApp, label: text(ownersTitle) }, ...listed];
	return (
		<section className={styles.group}>
			<RowHeading>{t("thisPi")}</RowHeading>
			<RowList>
				<PreferenceChoice<ViewId>
					data={{ "data-start-app": "" }}
					description={t(
						current === StartApp && ownersTitle !== undefined ? "startAppOwnersLine" : "startAppLine",
					)}
					label={t("startApp")}
					onPick={async (app, ctx) => {
						await setter.setApp({ app }, ctx);
					}}
					options={options}
					placeholder={t("chooseStartApp")}
					value={options.find(({ value }) => value === current)?.value ?? null}
				/>
			</RowList>
		</section>
	);
}

/** The setting's single value on the current Pi. */
const APP = ["app"] as const;
