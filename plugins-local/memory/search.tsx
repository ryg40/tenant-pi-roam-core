// The search: its field, which asks only when the reader submits it, and what it found.

import { Button, SegmentedControl } from "@earendil-works/elanor-react";
import { SearchField, useMessages } from "@earendil-works/pi-roam/v1/web";
import { useState } from "react";
import { type HeldMemories, useAsked } from "./ask.ts";
import { isQuery } from "./hold.ts";
import styles from "./memory.module.css";
import { MemoryRow, MemoryRows } from "./memory-row.tsx";
import { messages } from "./messages.ts";
import type { SearchBy } from "./own.ts";
import { Empty } from "./states.tsx";

/** What is searched for, and how. */
export type Query = { readonly text: string; readonly by: SearchBy };

/** The field, which starts with `query`. A change of how to search searches again for the words that are there. */
export function SearchForm({ query, onSearch }: { readonly query: Query; readonly onSearch: (query: Query) => void }) {
	const { t } = useMessages(messages);
	const [text, setText] = useState(query.text);
	const [by, setBy] = useState(query.by);
	const search = (how: SearchBy) => {
		if (isQuery(text)) onSearch({ text: text.trim(), by: how });
	};
	return (
		<form
			className={styles.search}
			data-memory-search=""
			data-tenant-tools=""
			onSubmit={(event) => {
				event.preventDefault();
				search(by);
			}}
		>
			<div className={styles.field}>
				<SearchField
					autoFocus={false}
					clearLabel={t("clear")}
					data={{ "data-memory-search-text": "" }}
					onChange={setText}
					placeholder={t("search")}
					value={text}
				/>
			</div>
			<SegmentedControl.Root<SearchBy>
				aria-label={t("by")}
				data-tenant-tabs=""
				onValueChange={([next]) => {
					if (next === undefined) return;
					setBy(next);
					search(next);
				}}
				value={[by]}
			>
				{(["meaning", "text"] as const).map((each) => (
					<SegmentedControl.Item data-memory-by={each} key={each} value={each}>
						{t(each)}
					</SegmentedControl.Item>
				))}
			</SegmentedControl.Root>
			<Button disabled={!isQuery(text)} type="submit">
				{t("submit")}
			</Button>
		</form>
	);
}

/** What `query` found. Give it a `key` of the query. */
export function SearchResults({
	held,
	query,
	onOpen,
}: {
	readonly held: HeldMemories;
	readonly query: Query;
	readonly onOpen?: (path: string) => void;
}) {
	const { t } = useMessages(messages);
	const { asked, again } = useAsked(held, (ctx) => held.plain.search(query, ctx));
	switch (asked.kind) {
		case "asking":
			return <Empty title={t("searching")} />;
		case "failed":
			return (
				<Empty onRetry={again} title={t("notSearched")}>
					{asked.error}
				</Empty>
			);
		case "done": {
			const { hits, more } = asked.value;
			if (hits.length === 0) return <Empty title={t("noneFound", more)} />;
			return (
				<>
					<p className={styles.count}>{t("found", hits.length, more)}</p>
					<MemoryRows>
						{hits.map(({ path, modified, snippet }) => (
							<MemoryRow key={path} modified={modified} onOpen={onOpen} path={path} snippet={snippet} />
						))}
					</MemoryRows>
				</>
			);
		}
	}
}
