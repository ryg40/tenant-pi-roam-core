// The favorites: a switch that keeps the shown set as one, and the list to use one in this space.

import {
	ErrorLine,
	PickRow,
	RowHeading,
	RowList,
	SwitchRow,
	useAction,
	useMessages,
} from "@earendil-works/pi-roam/v1/web";
import { useState } from "react";
import { isEmptySet, lineOfSet, MAX_FAVORITES, sameSet } from "./favorites.ts";
import type { HeldModels } from "./hold.ts";
import { messages } from "./messages.ts";
import type { KeptSet } from "./own.ts";
import styles from "./roles.module.css";

/** The favorites, for the set `kept`. */
export function FavoritesPart({ held, kept }: { readonly held: HeldModels; readonly kept: KeptSet }) {
	const { t } = useMessages(messages);
	const action = useAction(held);
	const [note, setNote] = useState("");
	const { favorites } = held.data;
	const { space, revision, roles } = kept;
	const same = favorites.find((favorite) => sameSet(favorite.roles, roles));
	const keep = async (on: boolean) => {
		const result = await action.run((ctx) => held.plain.favorite({ roles, on }, ctx));
		setNote(result.kind === "done" && result.value === "full" ? t("favoritesFull", MAX_FAVORITES) : "");
	};
	const use = async (id: string) => {
		const favorite = favorites.find((one) => one.id === id);
		if (favorite === undefined || favorite === same) return;
		const result = await action.run((ctx) => held.plain.save({ space, revision, roles: favorite.roles }, ctx));
		setNote(result.kind === "done" && result.value === "changed" ? t("changed") : "");
	};
	if (isEmptySet(roles) && favorites.length === 0) return null;
	return (
		<section className={styles.role} data-hc-roles-favorites={favorites.length}>
			<RowHeading>{t("favorites")}</RowHeading>
			<RowList>
				{favorites.length === 0 ? null : (
					<PickRow
						data={{ "data-hc-roles-favorite": same?.id ?? "" }}
						label={t("favoriteUse")}
						onPick={use}
						options={favorites.map((favorite) => ({ value: favorite.id, label: lineOfSet(favorite.roles) }))}
						placeholder={t("favoriteNone")}
						value={same?.id ?? ""}
					/>
				)}
				{isEmptySet(roles) ? null : (
					<SwitchRow
						checked={same !== undefined}
						data={{ "data-hc-roles-favorite-keep": "" }}
						disabled={action.pending}
						label={t("favoriteKeep")}
						onChange={keep}
					/>
				)}
			</RowList>
			<ErrorLine text={note || action.error} />
		</section>
	);
}
