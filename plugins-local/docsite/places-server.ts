// Serves `Places` of `contract.server.ts`.

import { type FacetHost, forbidden, type PiRoamPrincipal } from "@earendil-works/pi-roam/v1";
import { configFile, OwnerAccess } from "@earendil-works/pi-roam/v1/server";
import { documentAddress } from "./address.ts";
import { DocsiteFile, settingsOf } from "./config.ts";
import { Places } from "./contract.server.ts";
import { folderFor, NO_REPOSITORY, operationsIn } from "./operations.ts";
import { clonesIn } from "./repositories.ts";

/** Serves `Places` on `host`. */
export function servePlaces(host: FacetHost<PiRoamPrincipal>): void {
	host.serve(Places, ({ callerKey }, self) => {
		const access = self.get(OwnerAccess, { callerKey });
		const forOwner = () => {
			if (!access.owner.value) throw forbidden("docsite: the owner's only");
		};
		const file = self.follow(configFile(self, DocsiteFile).attach);
		return {
			read: async () => {
				forOwner();
				const settings = settingsOf(file.value);
				const { clones } = await clonesIn(settings.folders);
				const operations = operationsIn(clones, settings.operations);
				return {
					clones: clones.map(({ name, root }) => ({ name, folder: root, documents: folderFor(name) })),
					operations:
						operations.kind === "none"
							? { named: "", ...operations }
							: {
									kind: "folder" as const,
									name: operations.clone.name,
									folder: operations.clone.root,
									noRepository: NO_REPOSITORY,
								},
				};
			},
			address: async ({ name, path }) => {
				forOwner();
				return documentAddress(name, path);
			},
		};
	});
}
