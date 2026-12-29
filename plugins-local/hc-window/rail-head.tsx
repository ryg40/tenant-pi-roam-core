// The head of the rail: the name with the search and the fold, "Overview", and the switches of the blocks.

import { Button, IconButton } from "@earendil-works/elanor-react";
import {
	Apps,
	BoltIcon,
	DockToRightIcon,
	homePath,
	LanIcon,
	MonitoringIcon,
	navigate,
	plugin,
	SearchIcon,
	SmartToyIcon,
	useMessages,
	usePageSlot,
	useRegistry,
	ViewColumn2Icon,
} from "@earendil-works/pi-roam/v1/web";
import { CommandMenuButton } from "@earendil-works/pi-roam/v1/web/commands";
import { type ComponentType, memo } from "react";
import { RAIL_NAME } from "./first-look.ts";
import { RAIL_BLOCKS, type RailBlock, ShownBlocks } from "./hold.ts";
import { messages } from "./messages.ts";
import { NeedsCount } from "./rail-common.tsx";
import styles from "./rail-head.module.css";

/** The name, the button of Pi Roam's command menu (it finds sessions, pages and commands), and the fold. */
export const RailHead = memo(function RailHead({
	onSearch,
	onFold,
}: {
	readonly onSearch: () => void;
	/** None: the rail stays while a page is open from the right rail. */
	readonly onFold: (() => void) | undefined;
}) {
	const { t } = useMessages(messages);
	return (
		<header className={styles.head}>
			<ViewColumn2Icon />
			<span className={styles.name}>{RAIL_NAME}</span>
			<CommandMenuButton onPress={onSearch} />
			{onFold === undefined ? null : (
				<IconButton
					aria-label={t("toggleRail")}
					data-hc-rail-fold=""
					density="compact"
					hierarchy="tertiary"
					onClick={onFold}
					title={t("toggleRail")}
				>
					<DockToRightIcon />
				</IconButton>
			)}
		</header>
	);
});

/** The page of all agents. */
const AGENTS = plugin("tenant.hc-agents").app("agents");

/** Goes to the first agent that needs the person, at the next press to the one after it; without one, to all agents. */
export const OverviewButton = memo(function OverviewButton({
	needsCount,
	current,
	onOverview,
}: {
	readonly needsCount: number;
	readonly current: boolean;
	readonly onOverview: () => void;
}) {
	const { t } = useMessages(messages);
	const hasPage = useRegistry(Apps)?.byId.has(AGENTS) === true;
	const count = current ? needsCount : 0;
	const what =
		count > 0 ? t("overviewNeeds", count) : t(hasPage ? "overviewAgents" : current ? "overviewNone" : "stateOld");
	return (
		<Button
			aria-label={what}
			className={styles.overview}
			data-hc-needs={count}
			disabled={count === 0 && !hasPage}
			hierarchy="tertiary"
			iconStart={<MonitoringIcon />}
			onClick={() => (count === 0 ? navigate(homePath([], AGENTS)) : onOverview())}
			title={what}
		>
			{t("overview")}
			{count > 0 ? <NeedsCount count={count} /> : null}
		</Button>
	);
});

const ICONS: Readonly<Record<RailBlock, ComponentType>> = {
	prompts: SearchIcon,
	quota: BoltIcon,
	hosts: LanIcon,
	agents: SmartToyIcon,
};

/** The switches of the blocks that this Pi has; nothing without one. */
export const RailSwitches = memo(function RailSwitches({
	blocks,
}: {
	readonly blocks: Readonly<Record<RailBlock, boolean>>;
}) {
	const [shown, setShown] = usePageSlot(ShownBlocks);
	const { t } = useMessages(messages);
	const there = RAIL_BLOCKS.filter((block) => blocks[block]);
	if (there.length === 0) return null;
	return (
		// biome-ignore lint/a11y/useSemanticElements: a fieldset is for a form.
		<div aria-label={t("blocks")} className={styles.switches} role="group">
			{there.map((block) => {
				const Icon = ICONS[block];
				return (
					<Button
						aria-pressed={shown.includes(block)}
						className={styles.switch}
						data-hc-switch-block={block}
						density="compact"
						hierarchy="tertiary"
						iconStart={<Icon />}
						key={block}
						onClick={() =>
							setShown((now) => (now.includes(block) ? now.filter((one) => one !== block) : [...now, block]))
						}
					>
						{t(block)}
					</Button>
				);
			})}
		</div>
	);
});
