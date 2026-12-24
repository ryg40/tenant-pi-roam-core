// The tokens of a space's coordinator for its row in the rail: a thin bar and a number, as in Herdr. The rows of all
// spaces share one object, so the server counts once for a machine, however many rows and pages show.

import { Meter } from "@earendil-works/elanor-react";
import { plugin, useHeld, useMessages } from "@earendil-works/pi-roam/v1/web";
import { READ, useOnline, useOwner } from "./hold.ts";
import { machineOf } from "./machines.ts";
import { messages } from "./messages.ts";
import { HcRoles } from "./own.ts";
import { hcRolesPlugin } from "./plugin.ts";
import styles from "./rail.module.css";
import { toldOf } from "./shown.ts";
import { countOf, levelOf, percentOf } from "./token-bar.ts";

/** The part, by its name for `tenant.hc-window`. */
export const RailTokens = plugin(hcRolesPlugin.name).component<{ readonly space: string }>("rail-tokens");

/** The bar and the number; nothing while the count is not known. */
export function TokensView({ space: id }: { readonly space: string }) {
	const roles = useHeld(HcRoles, useOwner() ? {} : undefined, READ.spaces);
	const online = useOnline();
	const { t } = useMessages(messages);
	if (!online || roles.kind !== "ready") return null;
	const { board, told } = roles.held.data;
	const space = board.kind === "live" ? board.spaces.find((one) => one.id === id) : undefined;
	const { tokens } = toldOf(told, machineOf(id));
	if (space === undefined || tokens.kind !== "read") return null;
	const count = countOf(space, tokens);
	if (count === undefined) return null;
	const level = levelOf(count);
	const words = t("tokensOf", count, level, tokens.at);
	return (
		<div className={styles.tokens} data-hc-roles-tokens={level} title={words}>
			<Meter.Root
				aria-label={words}
				className={styles.meter}
				getAriaValueText={() => t("tokens", count)}
				semantic={level}
				value={percentOf(count)}
			>
				<Meter.Track className={styles.track}>
					<Meter.Indicator className={styles.indicator} />
				</Meter.Track>
			</Meter.Root>
			{/* The bar says the value to a screen reader. */}
			<span aria-hidden className={styles.count}>
				{t("tokensShort", count)}
			</span>
		</div>
	);
}
