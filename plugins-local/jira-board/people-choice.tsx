// The list of persons in a popup: a search in Jira, and "Nobody" first where a person can be left out.

import { Search } from "@earendil-works/elanor-react";
import { type Context, withAbortSignal } from "@earendil-works/pi-roam/v1";
import { CheckIcon, type Owned, useAction, useMessages } from "@earendil-works/pi-roam/v1/web";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { PersonMark } from "./marks.tsx";
import { messages } from "./messages.ts";
import type { Person } from "./own.ts";
import styles from "./ticket.module.css";

/** How long the person has to rest before a search goes out. */
const REST_MS = 150;

/** The search and its list. It reads while it stands on the page, so a popup draws it only while it is open. */
export function PeopleChoice({
	of,
	search,
	seen,
	label,
	needed = false,
	chosen,
	onPick,
}: {
	readonly of: Owned;
	readonly search: (text: string, ctx: Context) => Promise<readonly Person[]>;
	/** Tells that the person got the first answer: more words are the same search. */
	readonly seen: (ctx: Context) => Promise<unknown>;
	/** What the person is chosen for: the name of the list. */
	readonly label: string;
	/** Jira needs a person here: there is no "Nobody". */
	readonly needed?: boolean;
	/** The `id` of the person now; `null`: nobody. */
	readonly chosen: string | null;
	readonly onPick: (person: Person | null) => void;
}) {
	const { t } = useMessages(messages);
	const { overlap } = useAction(of);
	/** The calls of the last render: a search begins with the words, not with each new state of the page around it. */
	const last = useRef({ overlap, search, seen });
	useLayoutEffect(() => {
		last.current = { overlap, search, seen };
	}, [overlap, search, seen]);
	const isTold = useRef(false);
	const [query, setQuery] = useState("");
	const [people, setPeople] = useState<readonly Person[]>([]);
	const [isSearching, setSearching] = useState(true);
	const [error, setError] = useState<string>();
	useEffect(() => {
		const controller = new AbortController();
		const timer = setTimeout(
			() => {
				setSearching(true);
				setError(undefined);
				const { overlap, search, seen } = last.current;
				void overlap((ctx) => search(query, withAbortSignal(controller.signal, ctx))).then((result) => {
					if (controller.signal.aborted) return;
					setSearching(false);
					// The persons of an earlier search are no answer to these words.
					setPeople(result.kind === "done" ? result.value : []);
					if (result.kind === "failed") return setError(result.error);
					if (!isTold.current) void overlap(seen);
					isTold.current = true;
				});
			},
			query === "" ? 0 : REST_MS,
		);
		return () => {
			clearTimeout(timer);
			controller.abort();
		};
	}, [query]);
	return (
		<>
			<Search
				aria-label={t("ticketSearchPeople")}
				autoFocus
				className={styles.peopleSearch}
				data-ticket-people-search=""
				density="compact"
				onChange={(event) => setQuery(event.currentTarget.value)}
				placeholder={t("ticketSearchPeople")}
				value={query}
			/>
			<div aria-label={label} className={styles.peopleList} role="listbox">
				{needed ? null : (
					<button
						aria-selected={chosen === null}
						className={styles.peopleOption}
						data-ticket-person="nobody"
						onClick={() => onPick(null)}
						role="option"
						type="button"
					>
						<PersonMark label={t("ticketNobody")} person={null} size="small" />
						<span>{t("ticketNobody")}</span>
						{chosen === null ? <CheckIcon /> : null}
					</button>
				)}
				{people.map((person) => (
					<button
						aria-selected={chosen === person.id}
						className={styles.peopleOption}
						data-ticket-person={person.id}
						key={person.id}
						onClick={() => onPick(person)}
						role="option"
						type="button"
					>
						<PersonMark label={person.name} person={person} size="small" />
						<span>{person.name}</span>
						{chosen === person.id ? <CheckIcon /> : null}
					</button>
				))}
				{error !== undefined ? (
					<p className={styles.fieldError} data-ticket-error="">
						{error}
					</p>
				) : !isSearching && people.length === 0 ? (
					<p className={styles.peopleEmpty}>{t("ticketNoPeople")}</p>
				) : null}
			</div>
		</>
	);
}
