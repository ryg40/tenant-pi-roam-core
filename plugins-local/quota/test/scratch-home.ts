// The plugin on a real server over a made-up home, for the tests: never a real home.

import { createHash } from "node:crypto";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { BACKGROUND_CONTEXT as context, type PiRoamPrincipal, until } from "@earendil-works/pi-roam/v1";
import { testPlugin, within } from "@earendil-works/pi-roam/v1/testing";
import { SHARED as SHARED_FOLDER } from "../files.ts";
import { Quota } from "../own.ts";

const ROOT = fileURLToPath(new URL("../", import.meta.url));

/** The folder of the readings. */
export const SHARED = SHARED_FOLDER.join("/");

const LOGIN = createHash("sha256").update('["pubx","puby"]').digest("hex").slice(0, 24);

/** Invented: none of these may reach a page. */
export const SECRETS = {
	token: "invented-token-1",
	mail: "someone@example.invalid",
	hash: "abcdef012345",
	id: "invented-account-id",
	text: "invented error text",
	key: "pubx",
	login: LOGIN,
};
/** The members that no page may get, for each object of a file. */
export const secret = { token: SECRETS.token, email: SECRETS.mail, accountId: SECRETS.id, error: SECRETS.text };

export const now = Date.now();
export const soon = new Date(now + 3_600_000).toISOString();
/** The files of the accounts that each edition shows. */
const HOME: { readonly [path: string]: unknown } = {
	[`${SHARED}/codex-usage.json`]: {
		...secret,
		snapshot: {
			...secret,
			checkedAt: now,
			accounts: [
				{
					...secret,
					provider: "openai-codex",
					label: SECRETS.mail,
					state: "ok",
					plan: SECRETS.text,
					windows: [{ ...secret, label: SECRETS.text, remainingPercent: 80, resetsAt: soon }],
				},
			],
		},
	},
	[`${SHARED}/openrouter-usage.json`]: { ...secret, key: SECRETS.token, at: now, spent: 3, balance: 18.18 },
	[`${SHARED}/google-ultra-${LOGIN}.json`]: { ...secret, checkedAt: now, remaining: 50, resetsAt: now + 3_600_000 },
	".pi/profiles/tenant-pi/auth.json": {
		"google-ai-ultra": { access: SECRETS.token, dpopKey: { x: "pubx", y: "puby", d: SECRETS.token } },
	},
};

/** Starts the plugin over a home with `HOME` and `more`. */
export async function startQuota(more: { readonly [path: string]: unknown } = {}) {
	const home = await mkdtemp(join(tmpdir(), "quota-"));
	const put = async (path: string, text: string) => {
		await mkdir(dirname(join(home, path)), { recursive: true });
		await writeFile(join(home, path), text);
	};
	for (const [path, value] of Object.entries({ ...HOME, ...more })) await put(path, JSON.stringify(value));
	const before = process.env.HOME;
	process.env.HOME = home;
	const host = await testPlugin(ROOT, { kind: "server" }, context);
	return {
		host,
		put,
		/** What the page gets, held as `principal`, after the first read. */
		read: (principal: PiRoamPrincipal) =>
			host.host.root(
				async (ctx) => {
					const { rows, worst, alarm } = await ctx.get(Quota, {});
					const now = await until(rows, (now) => now !== null, within("the rows", ctx));
					return { rows: now ?? [], worst: worst.value, alarm: alarm.value };
				},
				context,
				{ principal },
			),
		close: async () => {
			await host.close(context);
			await rm(home, { recursive: true, force: true });
			if (before === undefined) delete process.env.HOME;
			else process.env.HOME = before;
		},
	};
}
