// The words for a refusal and for a problem in a file, for the page and for the command. Without code of Node.

import type { Refusal } from "./errors.ts";
import type { Problem } from "./exchange.ts";

/** Why nothing happened, in words. */
export function refusalText(code: Refusal, detail: string): string {
	switch (code) {
		case "newer":
			return `A newer version of Architecture wrote this file. Update the plugin. The file was not changed. ${detail}`;
		case "foreign":
			return `This file is no database of Architecture, or it is damaged. It was not changed. ${detail}`;
		case "unreadable":
			return `The file cannot be opened. ${detail}`;
		case "busy":
			return "Another program is writing the file. Nothing was changed. Try again.";
		case "gone":
			return "This is no longer there. Nothing was changed.";
		case "name":
			return "This name does not work. Use 1 to 100 characters in one line.";
		case "taken":
			return `The name ${detail} is taken.`;
		case "value":
			return `This value does not fit the field ${detail}.`;
		case "too-large":
			return "The texts of this record are too long together. The limit is 120,000 characters.";
		case "needed":
			return `${detail} has to stay: it is the first field, the last view, or the last table.`;
		case "moved":
			return "Something else changed since then. Look at it again.";
		case "other-file":
			return "Pi has another database file open now. Nothing was changed. Look at the page again.";
		case "nothing":
			return "There is nothing to undo.";
	}
}

const PROBLEMS: Readonly<Record<Problem["what"], string>> = {
	json: "The file is not valid JSON.",
	format: "The file does not have the format architecture-import/1.",
	source: "The file names no source.",
	table: "There is no table with this name.",
	collected: "The file has no date in collected.",
	records: "The file has no list of records.",
	key: "The record has no valid key.",
	twice: "The key is there twice.",
	values: "The record has no values.",
	field: "The table has no field with this name.",
	value: "The value does not fit the field.",
	"too-large": "The texts of the record are too long together.",
};

/** A problem in a file, with the place where it is. */
export function problemText({ record, field, what }: Problem): string {
	const place = [record, field].filter((part) => part !== "").join(", ");
	return place === "" ? PROBLEMS[what] : `${place}: ${PROBLEMS[what]}`;
}
