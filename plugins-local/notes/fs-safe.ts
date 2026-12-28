// Shared safe filesystem primitives: bounded non-blocking UTF-8 reads without following symbolic links and symlink-free
// path checks.

import { constants, type Stats } from "node:fs";
import { lstat, open, realpath } from "node:fs/promises";
import type { RefusalReason } from "./own.ts";

const CHANGED_RETRIES = 3;

/** Structured refusal shared across filesystem checks. */
export type Refused<R extends string = RefusalReason> = {
	readonly kind: "refused";
	readonly reason: R;
	readonly detail: string;
};

/** Constructs a `Refused` result. */
export const refused = <R extends string>(reason: R, detail = ""): Refused<R> => ({
	kind: "refused",
	reason,
	detail,
});

/** Result of safely opening, validating, and reading a UTF-8 file. */
export type SafeRead =
	| { readonly kind: "absent" }
	| { readonly kind: "ok"; readonly text: string; readonly bytes: Uint8Array; readonly stats: Stats }
	| Refused<"file-symlink" | "file-not-regular" | "too-large" | "not-utf8" | "io">;

/** Node error code, or `"IO"` when the thrown value carries none. */
export function errnoCode(error: unknown): string {
	// Trust boundary: Node filesystem errors are untyped `unknown` values.
	return error instanceof Error && "code" in error && typeof error.code === "string" ? error.code : "IO";
}

/** Whether `path` exists as a plain file or directory (never a symbolic link). */
export async function isPlain(path: string, want: "file" | "dir"): Promise<boolean> {
	const info = await lstat(path).catch(() => undefined);
	if (info === undefined || info.isSymbolicLink()) return false;
	return want === "file" ? info.isFile() : info.isDirectory();
}

/** Whether `dir` exists as a plain directory with no symbolic link in any component. */
export async function isRealDir(dir: string): Promise<boolean> {
	try {
		const info = await lstat(dir);
		return !info.isSymbolicLink() && info.isDirectory() && (await realpath(dir)) === dir;
	} catch {
		return false;
	}
}

/** Safely reads a plain UTF-8 file up to `maxBytes` without following symbolic links or blocking on FIFOs. */
export async function readSafeFile(filePath: string, maxBytes: number): Promise<SafeRead> {
	for (let attempt = 0; ; attempt++) {
		let ls: Stats;
		try {
			ls = await lstat(filePath);
		} catch (error) {
			const code = errnoCode(error);
			return code === "ENOENT" ? { kind: "absent" } : refused("io", code);
		}
		if (ls.isSymbolicLink()) return refused("file-symlink");
		if (!ls.isFile()) return refused("file-not-regular");
		if (ls.size > maxBytes) return refused("too-large", String(ls.size));

		let handle: Awaited<ReturnType<typeof open>>;
		try {
			handle = await open(filePath, constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0) | (constants.O_NONBLOCK ?? 0));
		} catch (error) {
			const code = errnoCode(error);
			if (code === "ENOENT") return { kind: "absent" };
			return code === "ELOOP" ? refused("file-symlink") : refused("io", code);
		}
		try {
			const fs = await handle.stat();
			if (!fs.isFile()) return refused("file-not-regular");
			if (fs.dev !== ls.dev || fs.ino !== ls.ino) {
				if (attempt < CHANGED_RETRIES) continue;
				return refused("io", "CHANGED");
			}
			if (fs.size > maxBytes) return refused("too-large", String(fs.size));

			// Read at most `maxBytes + 1` bytes so a file growing mid-read stays bounded in memory.
			const buf = Buffer.allocUnsafe(Math.min(fs.size + 1, maxBytes + 1));
			let total = 0;
			while (total < buf.byteLength) {
				const { bytesRead } = await handle.read(buf, total, buf.byteLength - total, total);
				if (bytesRead === 0) break;
				total += bytesRead;
			}
			if (total > maxBytes) return refused("too-large", String(total));
			const bytes = buf.subarray(0, total);
			try {
				const text = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(bytes);
				return { kind: "ok", text, bytes, stats: fs };
			} catch {
				return refused("not-utf8");
			}
		} catch (error) {
			return refused("io", errnoCode(error));
		} finally {
			await handle.close().catch(() => {});
		}
	}
}
