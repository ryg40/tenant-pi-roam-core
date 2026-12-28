// What an owner's page asks the server: the live terminals of hc, and the socket of one of them.

import {
	arr,
	bool,
	int,
	lit,
	method,
	nullable,
	obj,
	oneOf,
	Server,
	type Static,
	str,
	union,
} from "@earendil-works/pi-roam/v1";
import { hcTerminalPlugin } from "./plugin.ts";
import { SpeedRecord } from "./speed-record.ts";

/** hc's address of a terminal: `t7` or `t1k` here, `laptop/t7` on the machine `laptop`. */
export const Address = str({ pattern: "^(?![.]{1,2}/)([^/\\\\\\s\\x00-\\x1f\\x7f]{1,64}/)?t[0-9a-z]{1,12}$" });

/** One live terminal, for the picker. A text that hc does not give is `""`. */
export const TerminalRow = obj({
	address: Address,
	title: str(),
	program: str(),
	folder: str(),
});

/** One live terminal, for the picker. */
export type TerminalRow = Static<typeof TerminalRow>;

/** Why there is no link: no core here, a link that ended, no answer in time, or a machine that hc cannot reach. */
export const LostWhy = oneOf("no-core", "ended", "silent", "protocol", "machine");

/** Why there is no link. */
export type LostWhy = Static<typeof LostWhy>;

/** The live terminals now, or why they are not known. */
export const Listed = union([
	obj({ kind: lit("live"), terminals: arr(TerminalRow) }),
	obj({ kind: lit("lost"), why: LostWhy }),
]);

/** The live terminals now, or why they are not known. */
export type Listed = Static<typeof Listed>;

/** A file or a folder that a text of a terminal names: its path from the root that `tenant.hc-files` shows (`""`: the root). */
export const FoundFile = obj({ path: str(), folder: bool(), line: nullable(int()) });

/** A file or a folder that a text of a terminal names. */
export type FoundFile = Static<typeof FoundFile>;

/** The most names that one place of a text is read as (`namesAt`). */
export const NAMES_MAX = 2;

/** The most bytes of one file that hc takes beside a terminal. */
export const FILE_MAX = 8_000_000;

/** Why hc has not kept a file: the terminal ended, its machine is not reached, hc said no, or there is no link to hc. */
export type NotPut = "gone" | "machine" | "refused" | "unlinked";

/** What the route for a file answers: the path on the terminal's machine, or why there is none. */
export type Put = { readonly kind: "put"; readonly path: string } | { readonly kind: "not"; readonly why: NotPut };

/** hc's terminals, for owners only. */
export const HcTerminals = hcTerminalPlugin.remote("terminals", {
	version: 1,
	params: {},
	hostAddress: () => Server(),
	admission: obj({}),
	methods: {
		/** The live terminals of hc, on this machine and on the ones it reaches. */
		list: method(obj({}), Listed),
		/** Where the calling browser attaches to `address`: signed in for one use, for that terminal only. */
		attach: method(obj({ address: Address }), obj({ url: str() })),
		/** Where the calling browser opens a waiting socket, signed in for one use, that names its terminal once in `hello`. */
		spare: method(obj({}), obj({ url: str() })),
		/** The first of `names`, words of the terminal at `address`, that is a file of its folder. Only for this machine. */
		file: method(obj({ address: Address, names: arr(str({ max: 4096 }), { max: NAMES_MAX }) }), nullable(FoundFile)),
		/** Where the calling browser sends the file `name` for the program at `address` to read: signed in for one use. */
		place: method(obj({ address: Address, name: str({ max: 1024 }) }), obj({ url: str() })),
		/** Keeps a record of the measuring (`speed-file.ts`), which the owner turned on. The schema lets no text through. */
		measured: method(SpeedRecord, obj({})),
	},
});

/** The socket's path: below it the terminal's address, as it is. */
export const ATTACH_PATH = hcTerminalPlugin.route("attach");

/** The path of a waiting socket that names its terminal once in `hello`. */
export const SPARE_PATH = `${ATTACH_PATH}/~spare`;

/** The route for a file: below it the terminal's address and the file's name. */
export const PUT_PATH = hcTerminalPlugin.route("file");

/** The path of the socket of the terminal at `address`. */
export function attachPath(address: string): string {
	return `${ATTACH_PATH}/${encoded(address)}`;
}

/** The path for the file `name` of the terminal at `address`. */
export function putPath(address: string, name: string): string {
	return `${PUT_PATH}/${encoded(address)}/${encodeURIComponent(name)}`;
}

function encoded(address: string): string {
	return address.split("/").map(encodeURIComponent).join("/");
}
