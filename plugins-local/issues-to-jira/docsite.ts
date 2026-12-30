// What this plugin takes from the plugin `tenant.docsite`: where the repositories of this computer are, which one holds the
// documents of operations, and the address of the page of a document. Pi Roam knows the contract by name and shape, so it
// is the same here as in `contract.server.ts` of that plugin, where each member is explained. A change there needs the same
// change here; `scripts/plugin-contracts.test.mjs` compares the two.
//
// The issues work without that plugin, which a person installs in Pi Roam Core: `document-desk.ts` reads its absence as an
// answer.

import { arr, CallerKey, lit, method, obj, oneOf, plugin, str, union } from "@earendil-works/pi-roam/v1";

/** The places of the repositories, as the person `callerKey` may know them. */
export const Places = plugin("tenant.docsite").local("places", {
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
