// The page: the spaces of the machines with their coordinators and tokens, and the chosen space with its roles and its start.

import { Button, ButtonLink, Container, EmptyState, Heading, Meter } from "@earendil-works/elanor-react";
import {
	type AppProps,
	ArrowBackIcon,
	ChoiceRow,
	ErrorLine,
	FolderIcon,
	NotAvailable,
	RefreshIcon,
	RowHeading,
	RowList,
	useAction,
	useHeld,
	useLinkHref,
	useLinks,
	useMe,
	useMessages,
} from "@earendil-works/pi-roam/v1/web";
import { useLayoutEffect } from "react";
import { AccountsPart } from "./accounts-part.tsx";
import { FavoritesPart } from "./favorites-part.tsx";
import { type HeldSpaces, READ, rolesPath, useOnline, useOwner } from "./hold.ts";
import { machineOf } from "./machines.ts";
import { messages } from "./messages.ts";
import { type Board, HcRoles, type ShownSet, type Space, type Tokens, type Told } from "./own.ts";
import styles from "./roles.module.css";
import { Paste, SetForm } from "./set-form.tsx";
import { StartPart } from "./start-part.tsx";

/** Where a thing that is opened inside this app goes: to its own page. */
const DEFAULTS = { kind: "default" } as const;

/** The page. */
export function RolesView({ focus, route }: AppProps<string | undefined>) {
	const links = useLinks();
	const me = useMe();
	useLayoutEffect(() => {
		if (focus !== null) links.replace(focus, DEFAULTS);
	}, [focus, links]);
	if (focus !== null) return null;
	if (me?.kind === "person" && !me.owner) return <NotAvailable />;
	return (
		<Container className={styles.page} data-hc-roles="">
			<Shown chosen={route.value} />
		</Container>
	);
}

/** The spaces while they are current, else why there are none: nothing can be started on an old list. */
function Shown({ chosen }: { readonly chosen: string | undefined }) {
	const roles = useHeld(HcRoles, useOwner() ? {} : undefined, READ.spaces);
	const online = useOnline();
	const { t } = useMessages(messages);
	if (!online) return <Empty title={t("pageOffline")} />;
	switch (roles.kind) {
		case "loading":
			return <Empty title={t("reading")} />;
		case "failed":
			return <ErrorLine text={roles.error} />;
		case "unavailable":
			return <NotAvailable />;
		case "ready": {
			const { board } = roles.held.data;
			if (board.kind === "reading") return <Empty title={t("reading")} />;
			if (board.kind === "lost") return <Empty title={t("lost")}>{t(board.why)}</Empty>;
			if (board.spaces.length === 0) return <Empty title={t("none")}>{t("noneWhat")}</Empty>;
			return <Spaces board={board} chosen={chosen} held={roles.held} />;
		}
	}
}

/** What the helper of a machine said, or nothing yet. */
const toldOf = (told: readonly Told[], machine: string): Told =>
	told.find((one) => one.machine === machine) ?? { machine, tokens: { kind: "reading" }, models: { kind: "reading" } };

/** This machine, whose spaces come before those of the others. */
const HERE = { name: "", state: "connected" } as const;

function Spaces({
	board: { spaces, machines },
	chosen,
	held,
}: {
	readonly board: Extract<Board, { kind: "live" }>;
	readonly chosen: string | undefined;
	readonly held: HeldSpaces;
}) {
	const action = useAction(held);
	const { t } = useMessages(messages);
	const { told } = held.data;
	const connected = machines.filter(({ state }) => state !== "away");
	const space = spaces.find(({ id }) => id === chosen);
	return (
		<div className={styles.columns} data-chosen={chosen === undefined ? undefined : ""}>
			<section className={styles.list}>
				<div className={styles.head}>
					<Heading level={1} size={4}>
						{t("spaces")}
					</Heading>
					<Button
						aria-label={t("refresh")}
						data-hc-roles-refresh=""
						hierarchy="tertiary"
						iconStart={<RefreshIcon />}
						onClick={() => action.run((ctx) => held.plain.refresh(ctx))}
						pending={action.pending}
					/>
				</div>
				<ErrorLine text={action.error} />
				{[HERE, ...connected].map(({ name: machine, state }) => {
					const { tokens } = toldOf(told, machine);
					return (
						<div className={styles.role} data-hc-roles-machine={machine} key={machine}>
							{connected.length === 0 ? null : <RowHeading>{machine === "" ? t("here") : machine}</RowHeading>}
							<ErrorLine text={tokens.kind === "failed" ? t("tokensFailed", tokens.detail) : undefined} />
							<RowList>
								{spaces
									.filter(({ id }) => machineOf(id) === machine)
									.map((one) => (
										<ChoiceRow
											current={one.id === chosen}
											data={{ "data-hc-roles-space": one.id }}
											description={<Coordinator space={one} tokens={tokens} />}
											href={rolesPath(one.id)}
											Icon={FolderIcon}
											key={one.id}
											name={one.name}
										/>
									))}
							</RowList>
							{state === "partial" ? <p className={styles.quiet}>{t("partial")}</p> : null}
							{tokens.kind === "read" ? <p className={styles.quiet}>{t("readAt", tokens.at)}</p> : null}
						</div>
					);
				})}
				{machines
					.filter(({ state }) => state === "away")
					.map(({ name }) => (
						<p className={styles.quiet} key={name}>
							{t("notConnected", name)}
						</p>
					))}
			</section>
			{space === undefined ? (
				<Empty title={t(chosen === undefined ? "choose" : "gone")}>{t("chooseWhat")}</Empty>
			) : (
				<Chosen key={space.id} space={space} />
			)}
		</div>
	);
}

/** The chosen space. */
function Chosen({ space }: { readonly space: Space }) {
	const roles = useHeld(HcRoles, {}, READ.chosen);
	const linkHref = useLinkHref();
	const { t } = useMessages(messages);
	if (roles.kind === "failed") return <ErrorLine text={roles.error} />;
	if (roles.kind !== "ready") return null;
	const { held } = roles;
	const kept = setOf(held.data.sets, space.id);
	const machine = machineOf(space.id);
	const { tokens, models } = toldOf(held.data.told, machine);
	const accounts = models.kind === "read" ? models.accounts : NO_ACCOUNTS;
	return (
		<section className={styles.panel} data-hc-roles-chosen={space.id}>
			<div className={styles.back}>
				<ButtonLink hierarchy="tertiary" href={linkHref(rolesPath())} iconStart={<ArrowBackIcon />}>
					{t("allSpaces")}
				</ButtonLink>
			</div>
			<div>
				<Heading level={2} size={4}>
					{space.name}
				</Heading>
				<p className={styles.quiet}>{machine === "" ? space.folder : `${machine}: ${space.folder}`}</p>
			</div>
			<Coordinator space={space} tokens={tokens} />
			<FavoritesPart held={held} kept={kept} />
			<SetForm held={held} kept={kept} models={models} />
			<StartPart accounts={accounts} held={held} revision={kept.revision} space={space} />
			<AccountsPart accounts={accounts} held={held} machine={machine} />
			<Paste held={held} kept={kept} models={models} />
		</section>
	);
}

const NO_ACCOUNTS = [] as const;

const NO_ROLES: ShownSet["roles"] = { coordinator: null, researcher: null, worker: null, reviewers: [] };

function setOf(sets: readonly ShownSet[], space: string): ShownSet {
	return sets.find((set) => set.space === space) ?? { space, revision: 0, roles: NO_ROLES, lost: [] };
}

/** The steps of the token bar, as in Herdr: the first above 240,000, the second at the end of the bar. */
const TOKENS = { warning: 240_000, full: 300_000 } as const;

/** The coordinator of a space and its tokens. */
function Coordinator({ space, tokens }: { readonly space: Space; readonly tokens: Tokens }) {
	const { t } = useMessages(messages);
	const { coordinator } = space;
	const count =
		tokens.kind === "read"
			? tokens.counts.find((one) => one.space === space.id && one.coordinator === (coordinator?.address ?? ""))
					?.tokens
			: undefined;
	const name = coordinator === null ? t("noCoordinator") : t("coordinator", coordinator.name, coordinator.address);
	if (count === undefined)
		return (
			<span className={styles.count}>
				{coordinator === null || tokens.kind === "reading" ? name : `${name}, ${t("tokensUnknown")}`}
			</span>
		);
	const semantic = count >= TOKENS.full ? "negative" : count >= TOKENS.warning ? "warning" : "neutral";
	return (
		<span className={styles.count} data-hc-roles-tokens={semantic}>
			<span>
				{name}, {t("tokens", count)}
			</span>
			{/* Hidden from assistive technology: the text before it says the value. */}
			<Meter.Root aria-hidden semantic={semantic} value={Math.min(100, (count / TOKENS.full) * 100)}>
				<Meter.Track>
					<Meter.Indicator />
				</Meter.Track>
			</Meter.Root>
		</span>
	);
}

/** A state without rows. */
function Empty({ title, children }: { readonly title: string; readonly children?: string }) {
	return (
		<EmptyState.Root data-hc-roles-empty="">
			<EmptyState.Body>
				<EmptyState.Copy>
					<EmptyState.Title level={2}>{title}</EmptyState.Title>
					{children === undefined ? null : <EmptyState.Description>{children}</EmptyState.Description>}
				</EmptyState.Copy>
			</EmptyState.Body>
		</EmptyState.Root>
	);
}
