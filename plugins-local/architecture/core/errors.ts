// Why the core did nothing. The code is for programs; `detail` names the thing and is shown as it is.

/** Why nothing happened. */
export const REFUSALS = [
	/** The file was written by a newer version of this program. */
	"newer",
	/** The file is no database of this program. */
	"foreign",
	/** The file or its folder cannot be opened. */
	"unreadable",
	/** Another program holds the file for writing. */
	"busy",
	/** The thing is not there, or was deleted. */
	"gone",
	/** The name is empty, too long, or has a control character. */
	"name",
	/** Another thing has the name. */
	"taken",
	/** The value does not fit to the type of its field. */
	"value",
	/** The texts of a record are too long together. */
	"too-large",
	/** The first field of a table stays, and the last table and the last view of a table stay. */
	"needed",
	/** Something else changed since the caller looked. */
	"moved",
	/** Another file is open than the one that the caller saw. */
	"other-file",
	/** There is nothing to undo or to do again. */
	"nothing",
] as const;

/** Why nothing happened. */
export type Refusal = (typeof REFUSALS)[number];

/** Thrown when the core did nothing. */
export class CoreError extends Error {
	readonly code: Refusal;
	readonly detail: string;

	constructor(code: Refusal, detail = "") {
		super(detail === "" ? code : `${code}: ${detail}`);
		this.name = "CoreError";
		this.code = code;
		this.detail = detail;
	}
}
