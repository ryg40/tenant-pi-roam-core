// The panel "Role models" of the chosen space, at the foot of the rail, as in Herdr: the favorites, the accounts and a
// tile for each role. A press opens the choice over the rail, or in a sheet on a phone. The page of the plugin has the
// same things with more room, and draws them from the same parts.

import { IconButton } from "@earendil-works/elanor-react";
import {
	CheckIcon,
	ChoiceRow,
	ErrorLine,
	ExpandMoreIcon,
	PickerShell,
	plugin,
	RowList,
	RowNote,
	useHeld,
	useLinkHref,
	useMessages,
} from "@earendil-works/pi-roam/v1/web";
import { memo } from "react";
import { useAccountChange } from "./accounts-part.tsx";
import { CopyAll, CopySubagents } from "./copy.tsx";
import { lineOfSet } from "./favorites.ts";
import { useFavorites } from "./favorites-part.tsx";
import { type HeldNext, type HeldSet, READ, rolesPath, usePanelOpen } from "./hold.ts";
import { hueOf } from "./hues.ts";
import { machineOf } from "./machines.ts";
import { messages } from "./messages.ts";
import { OFF_TABLE } from "./off-table.ts";
import { type Account, type Choice, HcRoles, type Model, type Models, type ShownSet, type Space } from "./own.ts";
import { hcRolesPlugin } from "./plugin.ts";
import styles from "./rail.module.css";
import { useRailSpace } from "./rail-space.ts";
import { RoleForm, SINGLE } from "./set-form.tsx";
import { setOf, toldOf } from "./shown.ts";
import { StarIcon } from "./star-icon.tsx";

/** The part, by its name for `tenant.hc-window`. */
export const RailPanel = plugin(hcRolesPlugin.name).component<{ readonly space: string }>("rail-panel");

const ROLES_ORDER = [...SINGLE, "reviewer" as const] as const;

/** The panel; nothing while "Set" has it closed. */
export const PanelView = memo(function PanelView({ space }: { readonly space: string }) {
	const [open] = usePanelOpen();
	return open ? <Shown id={space} key={space} /> : null;
});

const Shown = memo(function Shown({ id }: { readonly id: string }) {
	const rail = useRailSpace(id);
	const roles = useHeld(HcRoles, rail.kind === "ready" ? {} : undefined, READ.set);
	const { t } = useMessages(messages);
	if (rail.kind === "hidden") return null;
	const said = rail.kind === "said" ? rail : { text: t("reading"), failed: false };
	return (
		<section aria-label={t("title")} className={styles.panel} data-hc-roles-rail="panel">
			{rail.kind === "ready" && roles.kind === "ready" ? (
				<Panel held={roles.held} next={rail.next} space={rail.space} />
			) : (
				<>
					<h2 className={styles.title}>{t("title")}</h2>
					{said.failed ? <ErrorLine text={said.text} /> : <p className={styles.quiet}>{said.text}</p>}
				</>
			)}
		</section>
	);
});

const Panel = memo(function Panel({
	held,
	next,
	space,
}: {
	readonly held: HeldSet;
	readonly next: HeldNext;
	readonly space: Space;
}) {
	const { t } = useMessages(messages);
	const linkHref = useLinkHref();
	const { sets, told } = held.data;
	const kept = setOf(sets, space.id);
	const machine = machineOf(space.id);
	const { models } = toldOf(told, machine);
	const favorites = useFavorites(held, kept);
	const place = machine === "" ? space.name : `${machine} / ${space.name}`;
	const preview = next.data.next.kind === "ready" ? next.data.next.preview : undefined;
	const starred = favorites.same !== undefined;
	const star = t(starred ? "starOn" : favorites.canKeep ? "starOff" : "starNone");
	return (
		<>
			<header className={styles.head}>
				<h2 className={styles.title}>
					<a className={styles.titleLink} href={linkHref(rolesPath(space.id))} title={t("openPage")}>
						{t("title")}
					</a>
				</h2>
				<IconButton
					aria-label={t("favoriteKeep")}
					aria-pressed={starred}
					className={styles.star}
					data-hc-roles-star=""
					disabled={!favorites.canKeep || favorites.pending}
					onClick={() => favorites.keep(!starred)}
					title={star}
				>
					<StarIcon filled={starred} />
				</IconButton>
				<span className={styles.place} title={place}>
					{place}
				</span>
			</header>
			<div className={styles.copies}>
				<CopyAll preview={preview} />
				<CopySubagents preview={preview} />
			</div>
			<Favorites favorites={favorites.favorites} kept={kept} onUse={favorites.use} same={favorites.same} />
			<ErrorLine text={favorites.error} />
			{models.kind === "read" && models.accounts.length > 0 ? (
				<Accounts accounts={models.accounts} held={held} machine={machine} />
			) : null}
			{models.kind === "reading" ? <p className={styles.quiet}>{t("modelsReading")}</p> : null}
			<ErrorLine text={models.kind === "failed" ? t("modelsFailed", models.detail) : undefined} />
			<div className={styles.tiles}>
				{ROLES_ORDER.map((role) => (
					<Tile held={held} kept={kept} key={role} models={models} role={role} />
				))}
			</div>
			{kept.lost.length === 0 ? null : <p className={styles.quiet}>{t("leftOut", kept.lost)}</p>}
			{models.kind === "read" ? <Legend models={models.models} /> : null}
		</>
	);
});

/** The row with the set in one line, which opens the favorites. */
const Favorites = memo(function Favorites({
	favorites,
	same,
	onUse,
	kept,
}: {
	readonly favorites: ReturnType<typeof useFavorites>["favorites"];
	readonly same: ReturnType<typeof useFavorites>["same"];
	readonly onUse: ReturnType<typeof useFavorites>["use"];
	readonly kept: ShownSet;
}) {
	const { t } = useMessages(messages);
	const line = lineOfSet(kept.roles);
	return (
		<PickerShell
			data={{ "data-hc-roles-favorites": `${favorites.length}` }}
			title={t("favorites")}
			trigger={
				<button
					className={styles.chooser}
					data-hc-roles-favorite={same?.id ?? ""}
					title={t("setOf", line)}
					type="button"
				>
					<span className={styles.chooserName} data-set={line === "" ? undefined : ""}>
						{line === "" ? t("favorites") : line}
					</span>
					{favorites.length === 0 ? null : <span className={styles.number}>{favorites.length}</span>}
					<ExpandMoreIcon />
				</button>
			}
		>
			{(close) => (
				<RowList>
					{favorites.length === 0 ? <RowNote>{t("favoritesNone")}</RowNote> : null}
					{favorites.map((favorite) => (
						<ChoiceRow
							current={favorite === same}
							data={{ "data-hc-roles-use": favorite.id }}
							end={favorite === same ? <CheckIcon /> : undefined}
							Icon={undefined}
							key={favorite.id}
							name={lineOfSet(favorite.roles)}
							onChoose={() => {
								onUse(favorite.id);
								close();
							}}
						/>
					))}
				</RowList>
			)}
		</PickerShell>
	);
});

/** One chooser for each family with more than one account. The question before a change is the one of the page. */
const Accounts = memo(function Accounts({
	accounts,
	held,
	machine,
}: {
	readonly accounts: readonly Account[];
	readonly held: HeldSet;
	readonly machine: string;
}) {
	const { t } = useMessages(messages);
	const change = useAccountChange(held, machine);
	return (
		<>
			<div className={styles.accounts} data-hc-roles-accounts={machine}>
				{accounts.map((one) => (
					<PickerShell
						key={one.family}
						title={t("accountOf", one.family, one.active)}
						trigger={
							<button
								className={styles.chooser}
								data-hc-roles-account={`${one.family}/${one.active}`}
								disabled={change.pending}
								title={t("accountOf", one.family, one.active)}
								type="button"
							>
								<span className={styles.family}>{one.family}</span>
								<strong className={styles.number}>{one.active}</strong>
								<ExpandMoreIcon />
							</button>
						}
					>
						{(close) => (
							<RowList>
								{one.accounts.map((account) => (
									<ChoiceRow
										current={account === one.active}
										data={{ "data-hc-roles-account-use": account }}
										end={account === one.active ? <CheckIcon /> : undefined}
										Icon={undefined}
										key={account}
										name={t("account", account)}
										onChoose={() => {
											close();
											change.ask(one, account);
										}}
									/>
								))}
								<RowNote>{t("accountsWhat")}</RowNote>
							</RowList>
						)}
					</PickerShell>
				))}
			</div>
			<ErrorLine text={change.note} />
			{change.question}
		</>
	);
});

/** A role with its account, model and level; the reviewers share one. A press opens its choice. */
const Tile = memo(function Tile({
	held,
	kept,
	models,
	role,
}: {
	readonly held: HeldSet;
	readonly kept: ShownSet;
	readonly models: Models;
	readonly role: (typeof SINGLE)[number] | "reviewer";
}) {
	const { t } = useMessages(messages);
	const { roles } = kept;
	const choices = role === "reviewer" ? roles.reviewers : [roles[role]].filter((choice) => choice !== null);
	const known = models.kind === "read" ? models.models : undefined;
	const modelOf = ({ model }: Choice) => known?.find(({ label }) => label === model);
	const nameOf = ({ model, level }: Choice) => [model.split("/").at(-1), level].filter(Boolean).join(" · ");
	/** Why a choice would not start as it stands, or `""`. */
	const wrongWith = (choice: Choice) => {
		if (known === undefined) return "";
		const model = modelOf(choice);
		return model === undefined ? t("notAvailable", choice.model.split("/").at(-1)!) : model.problem;
	};
	const title = role === "researcher" ? t("researcherAndScout") : t("role", role);
	const [first] = choices;
	const account = first === undefined ? "" : (modelOf(first)?.account ?? "");
	const wrong = choices.map(wrongWith).find((why) => why !== "");
	const words = choices.map((choice, at) => {
		const model = modelOf(choice);
		const uses = t("uses", model?.harness ?? "", nameOf(choice), "", model?.account ?? "");
		return t("choiceOf", at === 0 ? role : `reviewer${at + 1}`, [uses, wrongWith(choice)].filter(Boolean).join(", "));
	});
	return (
		<PickerShell
			data={{ "data-hc-roles-choice": role }}
			title={title}
			trigger={
				<button
					className={styles.tile}
					data-hc-roles-tile={role}
					data-wrong={wrong === undefined ? undefined : ""}
					title={words.length === 0 ? `${title}: ${t("any")}` : words.join("\n")}
					type="button"
				>
					<span className={styles.tileHead}>
						<span className={styles.role}>{title}</span>
						{account === "" ? null : <span className={styles.mark}>{account}</span>}
						<ExpandMoreIcon />
					</span>
					<span
						className={styles.uses}
						data-hue={first === undefined ? "none" : hueOf(modelOf(first)?.family ?? "")}
					>
						<span className={styles.model}>{first === undefined ? t("any") : nameOf(first)}</span>
						{choices.length < 2 ? null : <span className={styles.more}>{t("more", choices.length - 1)}</span>}
					</span>
					{wrong === undefined ? null : <span className={styles.wrong}>{wrong}</span>}
				</button>
			}
		>
			{() => <RoleForm held={held} kept={kept} models={models} role={role} />}
		</PickerShell>
	);
});

/** Which color is which family, for the models of the machine. */
const Legend = memo(function Legend({ models }: { readonly models: readonly Model[] }) {
	const { t } = useMessages(messages);
	const families = [...new Set(models.map(({ family }) => family))];
	return (
		<ul aria-label={t("colors")} className={styles.legend}>
			{families.map((family) => (
				<li data-hue={hueOf(family)} key={family}>
					{family === OFF_TABLE.family ? OFF_TABLE.label : family}
				</li>
			))}
			<li data-hue="none">{t("any")}</li>
		</ul>
	);
});
