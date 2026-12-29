// One memory: its facts, its text, and the other memories that it names.

import { CopyButton, Heading, IconButton } from "@earendil-works/elanor-react";
import { RefreshIcon, useMessages } from "@earendil-works/pi-roam/v1/web";
import { useMemo } from "react";
import { type HeldMemories, useAsked } from "./ask.ts";
import styles from "./memory.module.css";
import { MemoryFacts, MemoryRow, MemoryRows, titleOf } from "./memory-row.tsx";
import { MemoryText } from "./memory-text.tsx";
import { messages } from "./messages.ts";
import type { Memory } from "./own.ts";
import { linksOf } from "./path.ts";
import { Empty } from "./states.tsx";

/** The memory at `path`. Give it a `key` of the path. */
export function OneMemory({
	held,
	path,
	onOpen,
}: {
	readonly held: HeldMemories;
	readonly path: string;
	readonly onOpen?: (path: string) => void;
}) {
	const { t } = useMessages(messages);
	const { asked, again } = useAsked(held, (ctx) => held.plain.open({ path }, ctx));
	switch (asked.kind) {
		case "asking":
			return <Empty title={t("opening")} />;
		case "failed":
			return (
				<Empty onRetry={again} title={t("notOpened")}>
					{asked.error}
				</Empty>
			);
		case "done":
			return <Read memory={asked.value} onAgain={again} onOpen={onOpen} path={path} />;
	}
}

function Read({
	memory,
	path,
	onAgain,
	onOpen,
}: {
	readonly memory: Memory;
	readonly path: string;
	readonly onAgain: () => void;
	readonly onOpen: ((path: string) => void) | undefined;
}) {
	const { t } = useMessages(messages);
	const links = useMemo(() => linksOf(memory.text, memory.uri), [memory]);
	return (
		<article className={styles.memory} data-memory-open={path} data-tenant-parts="">
			<header className={styles.memoryHead} data-tenant-head="">
				<Heading className={styles.pageTitle} level={1} size={4}>
					{titleOf(path)}
				</Heading>
				<MemoryFacts modified={memory.modified} path={path} />
				<div className={styles.address}>
					<code>{memory.uri}</code>
					<CopyButton aria-label={t("copy")} value={memory.uri} />
					<IconButton
						aria-label={t("refresh")}
						data-memory-again=""
						density="compact"
						hierarchy="tertiary"
						onClick={onAgain}
					>
						<RefreshIcon />
					</IconButton>
				</div>
			</header>
			{memory.text.trim() === "" ? (
				<Empty title={t("empty")} />
			) : (
				<div data-tenant-card="">
					<div className={styles.text}>
						<MemoryText text={memory.text} uri={memory.uri} />
					</div>
				</div>
			)}
			{links.length === 0 ? null : (
				<section className={styles.linksSection}>
					<Heading className={styles.sectionTitle} data-tenant-section="" level={2} size={5}>
						{t("links")}
					</Heading>
					<MemoryRows data={{ "data-memory-links": "" }}>
						{links.map((link) => (
							<MemoryRow key={link} modified={null} onOpen={onOpen} path={link} />
						))}
					</MemoryRows>
				</section>
			)}
		</article>
	);
}
