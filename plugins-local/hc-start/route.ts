// The page's own part of its address: `/-/~folder/<path>?app=tenant.hc-start.start` fills the folder into the form.

import type { RouteShape } from "@earendil-works/pi-roam/v1/web";

/** The folder that the address names, on this machine, or `null`. */
export const folderRoute: RouteShape<string | null> = {
	parse: ([first, ...names]) => {
		if (first === undefined) return { value: null, inner: [] };
		const folder = `/${names.join("/")}`;
		// Anyone can write an address.
		const whole = folder.length <= 4096 && names.length > 0 && names.every(isName);
		return first === "~folder" && whole ? { value: folder, inner: [] } : undefined;
	},
	format: (folder) => (folder === null ? [] : ["~folder", ...folder.slice(1).split("/")]),
};

/** Whether `text` can be the name of a file or a folder in a whole path. */
function isName(text: string): boolean {
	return text !== "" && text !== "." && text !== ".." && !text.includes("\0");
}
