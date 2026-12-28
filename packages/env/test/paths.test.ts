import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { envPathsOn, FAMILY_VARIABLE, piFoldersOn, remoteToolsDir, remoteUploadsDir } from "../src/paths.ts";

/** The layout's shared fixture (docs/paths.md), which the daemon's and Pi Roam's tests check too. */
type Fixture = {
	cases: {
		name: string;
		platform: NodeJS.Platform;
		home: string;
		env: Record<string, string>;
		expect: {
			pi: { config: string; data: string; state: string; cache: string };
			env: { data: string; state: string };
			tools: string;
			uploads: string;
		};
	}[];
};

const fixture = JSON.parse(readFileSync(new URL("../docs/platform-paths.json", import.meta.url), "utf8")) as Fixture;

// Each case of the fixture: pi-env's folders exactly, and a Pi's folders one name below the family folder of their kind
// (Pi Roam checks the names below).
for (const { name, platform, home, env, expect: expected } of fixture.cases)
	describe(name, () => {
		it("envPathsOn", () => {
			expect(envPathsOn(platform, env, home)).toEqual({
				...expected.env,
				tools: expected.tools,
				uploads: expected.uploads,
			});
		});

		it("piFoldersOn", () => {
			const folders = piFoldersOn(platform, env, home);
			const separator = platform === "win32" ? "\\" : "/";
			for (const kind of ["config", "data", "state", "cache"] as const) {
				const path = expected.pi[kind];
				expect(path.slice(0, folders[kind].length), kind).toBe(folders[kind]);
				// "", the Pis' folder, the Pi's name.
				expect(path.slice(folders[kind].length).split(separator), kind).toHaveLength(3);
			}
		});
	});

// Not a case of the fixture: the daemon, whose tests read it, knows no family.
describe("the family core on macOS", () => {
	const home = "/Users/ada";
	const core = { [FAMILY_VARIABLE]: "core" };

	it("keeps every kind and pi-env's own files in folders of its name", () => {
		expect(piFoldersOn("darwin", core, home)).toEqual({
			config: "/Users/ada/.config/pi-roam-core",
			data: "/Users/ada/Library/Application Support/Pi Roam Core",
			state: "/Users/ada/Library/Logs/Pi Roam Core",
			cache: "/Users/ada/Library/Caches/Pi Roam Core",
		});
		expect(envPathsOn("darwin", core, home)).toEqual({
			data: "/Users/ada/Library/Application Support/Pi Roam Core/env",
			state: "/Users/ada/Library/Logs/Pi Roam Core/env",
			tools: "/Users/ada/Library/Application Support/Pi Roam Core/tools",
			uploads: "/Users/ada/Library/Application Support/Pi Roam Core/uploads",
		});
	});

	it("is the usual one when the variable is empty", () => {
		expect(piFoldersOn("darwin", { [FAMILY_VARIABLE]: "" }, home)).toEqual(piFoldersOn("darwin", {}, home));
	});

	it.each(["Core", "full", " core", "../Pi"])("refuses the family %j", (family) => {
		expect(() => piFoldersOn("darwin", { [FAMILY_VARIABLE]: family }, home)).toThrow();
	});

	it("counts on macOS alone", () => {
		expect(piFoldersOn("linux", core, "/home/ada")).toEqual(piFoldersOn("linux", {}, "/home/ada"));
	});
});

describe("remoteToolsDir", () => {
	it.each<[string, Parameters<typeof remoteToolsDir>[0], string]>([
		["macOS", { platform: "darwin", home: "/Users/ada" }, "/Users/ada/Library/Application Support/Pi/tools"],
		["Linux", { platform: "linux", home: "/home/ada" }, "/home/ada/.local/share/pi/tools"],
		["Android", { platform: "android", home: "/h" }, "/h/.local/share/pi/tools"],
		["Windows", { platform: "windows", home: "C:\\Users\\ada" }, "C:\\Users\\ada\\AppData\\Local\\Pi\\tools"],
		[
			"Windows, LOCALAPPDATA",
			{ platform: "windows", home: "C:\\Users\\ada", dataHome: "D:\\Local" },
			"D:\\Local\\Pi\\tools",
		],
	])("%s", (_name, remote, tools) => {
		expect(remoteToolsDir(remote)).toBe(tools);
	});
});

describe("remoteUploadsDir", () => {
	it.each<[string, Parameters<typeof remoteUploadsDir>[0], string]>([
		["macOS", { os: "macos", home: "/Users/ada" }, "/Users/ada/Library/Application Support/Pi/uploads"],
		["Linux", { os: "linux", home: "/home/ada" }, "/home/ada/.local/share/pi/uploads"],
		["Android", { os: "android", home: "/h" }, "/h/.local/share/pi/uploads"],
		["Windows", { os: "windows", home: "C:\\Users\\ada" }, "C:\\Users\\ada\\AppData\\Local\\Pi\\uploads"],
		[
			"Windows, LOCALAPPDATA",
			{ os: "windows", home: "C:\\Users\\ada", dataHome: "D:\\Local" },
			"D:\\Local\\Pi\\uploads",
		],
		[
			"Windows, LOCALAPPDATA not absolute",
			{ os: "windows", home: "C:\\Users\\ada", dataHome: "Local" },
			"C:\\Users\\ada\\AppData\\Local\\Pi\\uploads",
		],
	])("%s", (_name, info, uploads) => {
		expect(remoteUploadsDir(info)).toBe(uploads);
	});
});
