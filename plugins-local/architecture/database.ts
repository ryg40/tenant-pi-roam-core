// The database of this plugin: the core with the first content that this plugin gives a new file. The server and the
// command open it here.

import { Store } from "./core/store.ts";
import { fillFrom } from "./core/template.ts";
import { ASSETS } from "./templates/assets.ts";

/** The name of the file in the folder `tenant.architecture` of the data folder of a Pi. */
export const FILE = "architecture.sqlite";

/** Opens the database, or makes it with the tables of the template. */
export function openDatabase(path: string): Store {
	return Store.open(path, fillFrom(ASSETS));
}
