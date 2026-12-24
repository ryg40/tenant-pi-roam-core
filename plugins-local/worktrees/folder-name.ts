// The name of a branch's folder, as Herdr's dialog makes it: the same branch gets the same folder from both. The page
// and the server share it, so the page shows the real folder.
//
// Parts from a fork of Herdr (Apache-2.0, see plugins-local/hc-chat/engine/LICENSE), changed for Pi Roam.

/** The folder name of `branch`: a slash and each other odd character becomes a dash. */
export function folderNameOf(branch: string): string {
	const normalized = branch.normalize("NFC");
	const name = normalized.replace(/[^\p{L}\p{M}\p{N}._-]+/gu, "-").replace(/^-+|(?<!-)-+$/g, "");
	if (name !== "") return name;
	// A branch of symbols only gets a hash of its name, so that two of them do not share a folder.
	let hash = 2166136261;
	for (const char of normalized) hash = Math.imul(hash ^ char.codePointAt(0)!, 16777619);
	return `branch-${(hash >>> 0).toString(16).padStart(8, "0")}`;
}
