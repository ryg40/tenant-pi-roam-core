// A refusal of Git or of the disk for a document of a ticket. It is not a `Failure`: the reason of that one can go into the
// stored drafts.

import { invalid } from "@earendil-works/pi-roam/v1";
import { withoutSecrets } from "./failure.ts";
import { messages } from "./messages.ts";
import type { DocumentWhy } from "./own-documents.ts";

/** Something that Git or the disk did not do. `detail` holds no key and no email: it goes to the page. */
export class DocumentFailure extends Error {
	readonly why: DocumentWhy;
	readonly detail: string;

	constructor(why: DocumentWhy, detail: string) {
		super(`issues-to-jira: ${why}`);
		this.why = why;
		this.detail = withoutSecrets(detail);
	}
}

/** What `work` answers; its `DocumentFailure` becomes the refusal that the page shows. */
export async function answeredDocument<T>(work: Promise<T>): Promise<T> {
	try {
		return await work;
	} catch (error) {
		if (!(error instanceof DocumentFailure)) throw error;
		const { why, detail } = error;
		throw invalid("args", `issues-to-jira: ${why}`, { message: messages.message("documentFailed", why, detail) });
	}
}
