// The texts for keyboard moves, the card menu, and the phone layout, in English and German.

/** English. */
export const handsEn = {
	cardMenuLabel: (key: string) => `Actions for ${key}`,
	menuOpen: "Open",
	menuMoveTo: "Move to",
	menuCurrent: "Here",
	menuCopyKey: "Copy key",
	menuCopiedKey: (key: string) => `${key} copied.`,
	menuNotCopied: (key: string) => `${key} not copied: the browser refused it.`,
	menuOpenInJira: "Open in Jira",
	livePickedUp: (key: string, column: string, place: number, total: number) =>
		`Picked up ${key} from ${column}, place ${place} of ${total}.`,
	livePlace: (column: string, place: number, total: number) => `${column}, place ${place} of ${total}.`,
	livePlaceBlocked: (column: string) => `${column}, no way from here.`,
	liveBackIn: (key: string, column: string) => `${key} back in ${column}.`,
	writeOffline: "No connection to Pi. This was not sent.",
	writeLost: "The connection to Pi was lost. Not known whether it was done, until the board is read again.",
	phoneColumnsLabel: "Columns",
	phoneFilters: "Filters",
	phoneFiltersCount: (count: number) => `Filters (${count})`,
	phoneDone: "Done",
	phoneSearchLabel: "Search",
};

/** German: the same texts as in English. */
export const handsDe: typeof handsEn = {
	cardMenuLabel: (key: string) => `Aktionen für ${key}`,
	menuOpen: "Öffnen",
	menuMoveTo: "Verschieben nach",
	menuCurrent: "Hier",
	menuCopyKey: "Schlüssel kopieren",
	menuCopiedKey: (key: string) => `${key} kopiert.`,
	menuNotCopied: (key: string) => `${key} nicht kopiert: Der Browser hat es abgelehnt.`,
	menuOpenInJira: "In Jira öffnen",
	livePickedUp: (key: string, column: string, place: number, total: number) =>
		`${key} aus ${column} aufgenommen, Platz ${place} von ${total}.`,
	livePlace: (column: string, place: number, total: number) => `${column}, Platz ${place} von ${total}.`,
	livePlaceBlocked: (column: string) => `${column}, kein Weg von hier.`,
	liveBackIn: (key: string, column: string) => `${key} wieder in ${column}.`,
	writeOffline: "Keine Verbindung zu Pi. Das wurde nicht gesendet.",
	writeLost: "Die Verbindung zu Pi ging verloren. Nicht bekannt, ob es getan wurde, bis das Board wieder gelesen ist.",
	phoneColumnsLabel: "Spalten",
	phoneFilters: "Filter",
	phoneFiltersCount: (count: number) => `Filter (${count})`,
	phoneDone: "Fertig",
	phoneSearchLabel: "Suche",
};
