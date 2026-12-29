// `project.json` on the disk: read with its stamp, and written only over the version that the page started from.

import { createHash, randomUUID } from "node:crypto";
import { chmod, link, lstat, open, rename, rm } from "node:fs/promises";
import { join } from "node:path";
import { openPlain, PROJECT_FILE } from "./folder.ts";
import { PROJECT_BYTES_MAX } from "./own.ts";

/** A cut file, as a program leaves it for a moment while it writes, is given on only when it stays so. */
const CUT_MS = 2_000;

/** The text of the file with the SHA-256 of its bytes, or why there is none. */
export type Found =
	| { readonly kind: "text"; readonly stamp: string; readonly text: string }
	| { readonly kind: "none"; readonly why: "gone" | "too-large" | "not-text" | "io" };

/** How a write ended. */
export type Written =
	| { readonly kind: "saved"; readonly stamp: string }
	| { readonly kind: "conflict" }
	| { readonly kind: "refused"; readonly why: "too-large" | "no-folder" | "io"; readonly detail: string };

/** What is on the disk now, with the mode of the file and the time of its last change. */
type Now = { readonly disk: Found; readonly mode?: number; readonly changed?: number };

/** The `project.json` of the project folder `path`. */
async function readNow(path: string | undefined): Promise<Now> {
	const none = (why: Extract<Found, { readonly kind: "none" }>["why"]): Now => ({ disk: { kind: "none", why } });
	if (path === undefined) return none("gone");
	const file = join(path, PROJECT_FILE);
	const opened = await openPlain(file);
	// A link, a folder, or a file that this program may not read: it is there.
	if (opened === undefined) return none((await lstat(file).catch(() => undefined)) === undefined ? "gone" : "io");
	const { handle, stats } = opened;
	try {
		if (stats.size > PROJECT_BYTES_MAX) return none("too-large");
		const bytes = await handle.readFile();
		const text = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(bytes);
		const disk = { kind: "text", stamp: stampOf(bytes), text } as const;
		return { disk, mode: stats.mode & 0o777, changed: stats.mtimeMs };
	} catch (error) {
		return none(error instanceof TypeError ? "not-text" : "io");
	} finally {
		await handle.close();
	}
}

/** The `project.json` of the project folder `path`, or `undefined` while a program seems to write it. */
export async function readProject(path: string | undefined): Promise<Found | undefined> {
	const { disk, changed } = await readNow(path);
	if (disk.kind !== "text" || changed === undefined || Date.now() - changed > CUT_MS) return disk;
	try {
		JSON.parse(disk.text);
		return disk;
	} catch {
		return undefined;
	}
}

/**
 * Writes `text` when the file still has the stamp `expected` (`null`: when there is none). It compares two times, the
 * second time right before the new file takes the place of the old one. No lock: the programs of agents know none. So a
 * write of such a program between the second look and the rename is lost.
 */
export async function saveProject(path: string | undefined, expected: string | null, text: string): Promise<Written> {
	if (path === undefined) return { kind: "refused", why: "no-folder", detail: "" };
	const bytes = Buffer.from(text, "utf8");
	if (bytes.byteLength > PROJECT_BYTES_MAX) return { kind: "refused", why: "too-large", detail: "" };
	const same = ({ disk }: Now) =>
		(disk.kind === "text" ? disk.stamp : disk.why === "gone" ? null : undefined) === expected;
	const now = await readNow(path);
	if (!same(now)) return { kind: "conflict" };
	const target = join(path, PROJECT_FILE);
	const fresh = join(path, `.${PROJECT_FILE}.${randomUUID()}.tmp`);
	try {
		const file = await open(fresh, "wx", 0o644);
		try {
			await file.writeFile(bytes);
			await file.sync();
		} finally {
			await file.close();
		}
		if (now.mode !== undefined) await chmod(fresh, now.mode);
		if (!same(await readNow(path))) return { kind: "conflict" };
		// Without a file before, a link takes the name only when it is still free.
		if (expected === null) await link(fresh, target);
		else await rename(fresh, target);
		return { kind: "saved", stamp: stampOf(bytes) };
	} catch (error) {
		// Trust boundary: an error of the file system is untyped.
		const code = error instanceof Error && "code" in error ? String(error.code) : String(error);
		return code === "EEXIST" ? { kind: "conflict" } : { kind: "refused", why: "io", detail: code };
	} finally {
		await rm(fresh, { force: true });
	}
}

function stampOf(bytes: Uint8Array): string {
	return createHash("sha256").update(bytes).digest("hex");
}
