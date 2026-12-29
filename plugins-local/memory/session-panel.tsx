// The panel beside a session: a search of the memory that starts with the session's name. It asks nothing of
// OpenViking for the session until the reader submits it.

import { Button, Heading } from "@earendil-works/elanor-react";
import { ArrowBackIcon, plugin, useMessages, useWorkspace } from "@earendil-works/pi-roam/v1/web";
import type { SidePartProps } from "@earendil-works/pi-roam/v1/web/transcript";
import { useState } from "react";
import type { HeldMemories } from "./ask.ts";
import styles from "./memory.module.css";
import { messages } from "./messages.ts";
import { OneMemory } from "./one-memory.tsx";
import { memoryPlugin } from "./plugin.ts";
import { type Query, SearchForm, SearchResults } from "./search.tsx";
import { Empty } from "./states.tsx";
import { WithMemories } from "./with-memories.tsx";

/** The panel, a side entry of a session. */
export const SessionMemoryPane = plugin(memoryPlugin.name).sidePart<undefined>("panel");

const INFO = ["info"] as const;
const NOTHING = [] as const;

/** The panel of session `session`. */
export function SessionMemory({ session }: SidePartProps<undefined>) {
	const hold = useWorkspace(session, INFO);
	if (hold.kind !== "ready") return null;
	return (
		<div className={styles.panel} data-memory-panel="" data-tenant-page="">
			<WithMemories read={NOTHING}>{(held) => <Panel held={held} name={hold.held.data.info.name} />}</WithMemories>
		</div>
	);
}

function Panel({ held, name }: { readonly held: HeldMemories; readonly name: string }) {
	const { t } = useMessages(messages);
	const [query, setQuery] = useState<Query>();
	const [path, setPath] = useState<string>();
	if (path !== undefined)
		return (
			<>
				<div>
					<Button hierarchy="tertiary" iconStart={<ArrowBackIcon />} onClick={() => setPath(undefined)}>
						{t("title")}
					</Button>
				</div>
				<OneMemory held={held} key={path} onOpen={setPath} path={path} />
			</>
		);
	return (
		<>
			<Heading className={styles.sectionTitle} data-tenant-section="" level={2} size={5}>
				{t("about")}
			</Heading>
			<SearchForm onSearch={setQuery} query={query ?? { text: name, by: "meaning" }} />
			{query === undefined ? (
				<Empty title={t("ask")} />
			) : (
				<SearchResults held={held} key={`${query.by}/${query.text}`} onOpen={setPath} query={query} />
			)}
		</>
	);
}
