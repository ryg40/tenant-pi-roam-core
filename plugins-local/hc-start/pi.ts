// Pi as a program that can start: its levels, the models of the owner's profile, and the extension for its chat.

import { existsSync } from "node:fs";
import { readFile, stat } from "node:fs/promises";
import { homedir } from "node:os";
import { dirname, isAbsolute, join } from "node:path";
import type { ProgramSetting } from "./config.ts";
import { json, list, text } from "./core.ts";
import { keptExtension } from "./pi-extension.ts";
import type { Takes } from "./programs.ts";

/** Pi without a configuration. */
export const PI_PROGRAM: ProgramSetting = { id: "pi", name: "Pi", run: ["pi"], options: "pi" };

/** What Pi takes. */
export const PI: Takes = {
	resumeOption: "--session",
	// Package commands require the first argument. Only @ still has meaning after --.
	prompt: (message) => (message.startsWith("@") ? ` ${message}` : message),
	levelOption: "--thinking",
	levels: ["off", "minimal", "low", "medium", "high", "xhigh", "max"],
	models: piModels,
	always: async (dataDir) => ["--extension", await keptExtension(dataDir)],
	brought: { command: "pi", path: releasePi },
};

/** The Pi that an install of the core has beside Pi Roam (`scripts/terminal-pi.sh`); none in another install. */
function releasePi(): string | undefined {
	// `<packages>/pi-roam/dist/pi-roam.js`: the real path, so the one of the build that runs.
	const packages = dirname(dirname(dirname(process.argv[1] ?? "")));
	const path = join(packages, "pi-coding-agent", "pi");
	return existsSync(path) ? path : undefined;
}

/** The largest launcher and settings file that are read. */
const MAX_FILE = 256 * 1024;

/** A model that `--model` takes: no pattern of `enabledModels`. */
const MODEL = /^(?!-)[^\s\p{Cc}*?[\]{}!,]{1,200}$/u;

/** The models of the owner's Pi profile; none on another machine. Its folder is the one that the launcher sets, as Herdr finds it. */
async function piModels(launcher: string | undefined): Promise<string[]> {
	if (launcher === undefined) return [];
	// `[^\S\r\n]`, not `\s`: only the spaces of the line itself.
	const line = /^[^\S\r\n]*(?:export\s+)?PI_CODING_AGENT_DIR\s*=\s*["']?([^"'\s;#]+)/m.exec(
		await contentOf(launcher),
	)?.[1];
	const set = (line ?? process.env.PI_CODING_AGENT_DIR ?? "").replace(/^(~|\$HOME|\$\{HOME\})(?=\/)/, () => homedir());
	const folder = isAbsolute(set) ? set : join(homedir(), ".pi", "agent");
	let settings: unknown;
	try {
		settings = JSON.parse(await contentOf(join(folder, "settings.json")));
	} catch {
		return [];
	}
	const models = list(json(settings).enabledModels).map(text);
	return [...new Set(models.filter((model) => MODEL.test(model)))].slice(0, 200);
}

/** The text of a small file; `""` when there is none. */
async function contentOf(path: string): Promise<string> {
	try {
		const { size } = await stat(path);
		return size > MAX_FILE ? "" : await readFile(path, "utf8");
	} catch {
		return "";
	}
}
