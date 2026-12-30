// Where the repositories of this computer are, for the server parts of other plugins of the same Pi: the clones that the
// page lists, and the one for operations, in which a document can be written for each of them. This plugin writes nothing.
// A plugin of another folder writes this contract down again, in the same form.
//
// It is for owners only, as the page. A local contract is not told who calls it, so the caller names the person of the
// request: `callerKey(principal)` of `@earendil-works/pi-roam/v1/server`. Each call is `forbidden` for everyone else.

import { arr, CallerKey, lit, method, obj, oneOf, str, union } from "@earendil-works/pi-roam/v1";
import { docsitePlugin } from "./plugin.ts";

/** The places of the repositories, as the person `callerKey` may know them. */
export const Places = docsitePlugin.local("places", {
	version: 1,
	params: { callerKey: CallerKey },
	members: {
		/** The places as they are now. */
		read: method(
			undefined,
			obj({
				clones: arr(
					obj({
						/** Its name on the page. It is its whole folder when more than one folder is configured. */
						name: str(),
						/** Its whole path on the disk. */
						folder: str(),
						/** The folder of its documents in the repository for operations, from the root there: `docs/shop`. */
						documents: str(),
					}),
				),
				/** The repository for operations. */
				operations: union([
					/** `name` and `folder` as above. `noRepository`: its folder for documents that belong to none. */
					obj({ kind: lit("folder"), name: str(), folder: str(), noRepository: str() }),
					/** There is none. `not-listed`: the setting names `named`, and the page lists no such repository. */
					obj({ kind: lit("none"), why: oneOf("not-set", "not-listed"), named: str() }),
				]),
			}),
		),
		/** The address of the page of the document at `path` of the repository `name`, from the `/` of this Pi on. */
		address: method(obj({ name: str({ min: 1, max: 4096 }), path: str({ min: 1, max: 4096 }) }), str()),
	},
});
