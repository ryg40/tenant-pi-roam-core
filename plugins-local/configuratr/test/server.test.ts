// The setup of the agents on a real server, over a scratch home: owners only, no secret, and no change of a file that
// changed since its review.

import assert from "node:assert/strict";
import { chmod, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { after, before, describe, it } from "node:test";
import {
	type Ctx,
	BACKGROUND_CONTEXT as context,
	isChordError,
	type PiRoamPrincipal,
	until,
} from "@earendil-works/pi-roam/v1";
import { ids, within } from "@earendil-works/pi-roam/v1/testing";
import { AgentSetup, type Change, KitModules, type Setup } from "../own.ts";
import { SECRETS } from "./scratch-home.ts";
import { readAccountsNow, readAgain, startSetup } from "./scratch-pi.ts";

let pi: Awaited<ReturnType<typeof startSetup>>;

before(async () => {
	pi = await startSetup();
});

after(() => pi?.close());

const model = (value: string): Change => ({ kind: "setting", harness: "pi", key: "defaultModel", entry: null, value });

describe("who may see and change the setup", () => {
	it("gives another person and a session's agent nothing, and no way to change it", async () => {
		const text = await pi.home.pi.text();
		for (const principal of [pi.leo, { kind: "worker", session: ids.session("s1") } as const])
			for (const attempt of [
				async (ctx: Ctx<PiRoamPrincipal>) => void (await ctx.get(AgentSetup, {})),
				async (ctx: Ctx<PiRoamPrincipal>) => void (await ctx.get(KitModules, {})),
				async (ctx: Ctx<PiRoamPrincipal>) => void (await (await ctx.get(AgentSetup, {})).review(model("x"), ctx)),
				async (ctx: Ctx<PiRoamPrincipal>) =>
					void (await (await ctx.get(AgentSetup, {})).explanation({ id: "x-core" }, ctx)),
			])
				await assert.rejects(
					pi.server.host.root(attempt, context, { principal }),
					(error) => isChordError(error) && error.code === "forbidden",
				);
		assert.equal(await pi.home.pi.text(), text);
	});
});

/** Whether `error` is the refusal of a value with a hidden part. */
const isHidden = (error: unknown) => isChordError(error) && error.message.includes("configuratr: hidden");

describe("a file that can't be read", () => {
	it("leaves what comes from it not known, and the rest as it is", () =>
		pi.asOwner(async (held, before, ctx) => {
			const marks = ({ skills }: Setup) => skills.map(({ links }) => links.pi);
			const accountsBefore = await readAccountsNow(held, ctx);
			assert.deepEqual(before.unread, []);
			assert.ok(before.skills.length > 0 && !marks(before).includes(null));
			await pi.home.whileBroken(async () => {
				const broken = await readAgain(held, ctx);
				assert.deepEqual(
					broken.unread.map(({ harness, part }) => [harness, part]),
					[["pi", "settings"]],
				);
				assert.deepEqual(
					marks(broken),
					marks(before).map(() => null),
				);
				assert.equal(broken.settings.find(({ harness }) => harness === "pi")?.state, "not valid");
				assert.deepEqual(broken.settings.find(({ harness }) => harness === "pi")?.keys, []);
				assert.deepEqual(await readAccountsNow(held, ctx), accountsBefore);
			});
			assert.deepEqual(await readAgain(held, ctx), before);
		}));
});

describe("secrets", () => {
	it("keeps them out of what the page reads, explanations and reviews, and refuses to change a value that holds one", () =>
		pi.asOwner(async (held, setup, ctx) => {
			const theme: Change = { kind: "setting", harness: "pi", key: "theme", entry: null, value: "dark" };
			await assert.rejects(held.review(theme, ctx), isHidden);
			const shown = JSON.stringify(setup);
			for (const [name, secret] of Object.entries(SECRETS)) assert.ok(!shown.includes(secret), name);
			assert.equal("skillsVersion" in setup, false, "skillsVersion HMAC must stay on the server");
			assert.ok(!shown.includes("0".repeat(64)), "stand-in skillsVersion token must not reach setup");
			// What is left shows that the files were read and the secret was veiled.
			assert.match(
				setup.settings.find(({ harness }) => harness === "pi")?.keys.find(({ key }) => key === "theme")
					?.valueJson ?? "",
				/\[hidden\]/,
			);
			const explained = await held.explanation({ id: "x-core" }, ctx);
			assert.ok(explained !== null);
			assert.ok(!JSON.stringify(explained).includes(SECRETS.token), "explanation must veil secrets");
			if (process.env.CONFIGURATR_SERVR === undefined) {
				assert.match(explained.guide, /\[hidden\]/, "stand-in explanation token must be veiled");
			}
			const accounts = await readAccountsNow(held, ctx);
			assert.ok(!JSON.stringify(accounts).includes(SECRETS.mail), "accounts must veil mail addresses");
			assert.deepEqual(accounts.find(({ service }) => service === "codex")?.accounts, [
				{ label: "Codex 1", active: false, login: "unknown", plan: null },
			]);
		}));
});

describe("slow accounts", () => {
	it("does not hold back reading the setup while an account program is still running", async () => {
		const slow = await startSetup();
		const slowGate = join(slow.folder, "accounts-go");
		try {
			await writeFile(
				join(slow.folder, "bin", "codex-account"),
				`#!/bin/sh\nwhile [ ! -f '${slowGate}' ]; do sleep 0.05; done\necho 'Codex 1: meter enabled'\n`,
			);
			await chmod(join(slow.folder, "bin", "codex-account"), 0o755);
			await slow.asOwner(async (held, setup, ctx) => {
				assert.ok(setup.settings.length > 0);
				// `held.read` is ready while `codex-account` is still waiting on `slowGate`.
				assert.equal(held.accounts.value.kind, "reading");
				await writeFile(slowGate, "go");
				const accounts = await readAccountsNow(held, ctx);
				assert.deepEqual(accounts.find(({ service }) => service === "codex")?.accounts, [
					{ label: "Codex 1", active: false, login: "unknown", plan: null },
				]);
			});
		} finally {
			await writeFile(slowGate, "go").catch(() => {});
			await slow.close();
			await rm(slowGate, { force: true });
		}
	});
});

describe("slow model lists", () => {
	it("hold back neither the setup nor a review, and come when they are read", async () => {
		const slow = await startSetup();
		const go = join(slow.folder, "lists-go");
		try {
			await writeFile(
				join(slow.folder, "bin", "pi"),
				// servr's own inventory asks for the version, and gets an answer.
				`#!/bin/sh\n[ "$1" = --list-models ] || exit 1\nwhile [ ! -f '${go}' ]; do sleep 0.05; done\necho 'openai  luna  400K  128K  yes  no'\n`,
			);
			await slow.asOwner(async (held, _setup, ctx) => {
				const modules = await ctx.get(KitModules, {});
				await until(modules.read, ({ kind }) => kind !== "reading", within("the modules", ctx));
				assert.ok((await held.review(model("sol"), within("a review", ctx))).changed);
				assert.equal((await held.refresh(ctx)).failure, null);
				assert.equal(modules.known.value, null);
				await writeFile(go, "go");
				const known = await until(modules.known, (lists) => lists !== null, within("the lists", ctx));
				assert.deepEqual(known, [
					{ harness: "pi", short: [], herdr: [], groups: [{ provider: "openai", models: ["luna"] }] },
				]);
			});
		} finally {
			await writeFile(go, "go").catch(() => {});
			await slow.close();
		}
	});
});

/** Whether an error is a refusal whose words for the page have `words`. */
const says = (words: RegExp) => (error: unknown) =>
	isChordError(error) && words.test(`${error.message} ${JSON.stringify(error.details)}`);

/** Writes `values` into the settings of Pi, as another program does. */
const edit = async (values: object) =>
	pi.home.pi.write(`${JSON.stringify({ ...JSON.parse(await pi.home.pi.text()), ...values }, null, 2)}\n`);

describe("a change", () => {
	it("is refused when the file changed after its review", () =>
		pi.asOwner(async (held, _setup, ctx) => {
			const { ticket } = await held.review(model("sol"), ctx);
			const other = (await pi.home.pi.text()).replace('"luna"', '"terra"');
			await pi.home.pi.write(other);
			await assert.rejects(
				held.save({ ticket }, ctx),
				(error) => isChordError(error) && /changed after the preview/.test(JSON.stringify(error.details)),
			);
			assert.equal(await pi.home.pi.text(), other);
			assert.deepEqual(await pi.home.pi.backups(), []);
		}));

	it("is made once for a review, with a copy of the file before it", () =>
		pi.asOwner(async (held, _setup, ctx) => {
			const text = await pi.home.pi.text();
			const { ticket } = await held.review(model("sol"), ctx);
			const saved = await held.save({ ticket }, ctx);
			const afterText = await pi.home.pi.text();
			assert.equal(saved.changed, true);
			assert.equal(JSON.parse(afterText).defaultModel, "sol");
			assert.deepEqual(await pi.home.pi.backups(), [text]);
			await assert.rejects(held.save({ ticket }, ctx));
			assert.equal(await pi.home.pi.text(), afterText);
		}));

	it("passes typed list values to servr without flattening", () =>
		pi.asOwner(async (held, _setup, ctx) => {
			const change: Change = {
				kind: "setting",
				harness: "pi",
				key: "defaultTools",
				entry: null,
				value: ["+grep", "-bash"],
			};
			const review = await held.review(change, ctx);
			const saved = await held.save({ ticket: review.ticket }, ctx);
			assert.equal(saved.changed, true);
			assert.deepEqual(JSON.parse(await pi.home.pi.text()).defaultTools, ["+grep", "-bash"]);
		}));

	it(
		"is refused with the reason when the file can't be copied first",
		{ skip: process.env.CONFIGURATR_SERVR !== undefined && "only the stand-in can fail to copy" },
		() =>
			pi.asOwner(async (held, _setup, ctx) => {
				const text = await pi.home.pi.text();
				const { ticket } = await held.review(model("terra"), ctx);
				await pi.home.whileNoCopy(() =>
					assert.rejects(held.save({ ticket }, ctx), says(/refused.*No space left on device/)),
				);
				assert.equal(await pi.home.pi.text(), text);
			}),
	);

	it("refuses to change a list with an object in it and leaves the file as it is", () =>
		pi.asOwner(async (held, _setup, ctx) => {
			const start = await pi.home.pi.text();
			await edit({ enabledModels: ["openai/luna", { id: "custom" }] });
			const beforeText = await pi.home.pi.text();
			try {
				await assert.rejects(
					held.review(
						{ kind: "setting", harness: "pi", key: "enabledModels", entry: null, value: ["sample"] },
						ctx,
					),
					(error) => isChordError(error) && error.code === "invalid" && !isHidden(error),
				);
				assert.equal(await pi.home.pi.text(), beforeText);
			} finally {
				await pi.home.pi.write(start);
			}
		}));

	it("writes an ARN whole and shows it without its AWS account, in the review, the setup and a refusal", () =>
		pi.asOwner(async (held, _setup, ctx) => {
			const arn = `arn:aws:bedrock:us-east-1:${SECRETS.aws}:application-inference-profile/one`;
			const review = await held.review(model(arn), ctx);
			assert.ok(
				review.lines.some(({ sign, text }) => sign === "+" && text.includes("application-inference-profile")),
			);
			await held.save({ ticket: review.ticket }, ctx);
			assert.equal(JSON.parse(await pi.home.pi.text()).defaultModel, arn);
			const refused = await held.review(model("luna"), ctx).then(
				() => assert.fail("the present value is hidden"),
				(error: unknown) => (isHidden(error) && isChordError(error) ? error : assert.fail(String(error))),
			);
			const { read } = held;
			assert.ok(JSON.stringify(read.value).includes("application-inference-profile"));
			for (const shown of [review, read.value, [refused.message, refused.details]])
				assert.ok(!JSON.stringify(shown).includes(SECRETS.aws));
		}));
});

describe("a copy of before a save", () => {
	it("comes back only where a save can change the file, and the file as it was gets a copy too", () =>
		pi.asOwner(async (held, _setup, ctx) => {
			await edit({ defaultModel: "luna", skills: ["c", "b", "d"] });
			const start = await pi.home.pi.text();
			const { ticket } = await held.review(model("sol"), ctx);
			await held.save({ ticket }, ctx);
			await edit({ packages: ["npm:later@1.0.0"], skills: ["a", "b", "c"] });
			const text = await pi.home.pi.text();
			const [copy] = await held.copies({ file: "pi" }, ctx);
			assert.deepEqual(copy?.changed, ["defaultModel", "skills"]);
			const review = await held.review({ kind: "back", file: "pi", copy: copy.copy }, ctx);
			assert.equal(review.changed, true);
			assert.ok(review.lines.length > 0);
			assert.ok(review.rest);
			await held.save({ ticket: review.ticket }, ctx);
			assert.deepEqual(JSON.parse(await pi.home.pi.text()), {
				...JSON.parse(text),
				defaultModel: "luna",
				skills: ["c", "b", "d"],
			});
			assert.ok((await pi.home.pi.backups()).includes(text));
			await pi.home.pi.write(start);
		}));

	it("is refused after a change of the file, with a hidden value, and by a name that is no copy", () =>
		pi.asOwner(async (held, _setup, ctx) => {
			const start = await pi.home.pi.text();
			const [copy] = await held.copies({ file: "pi" }, ctx);
			assert.ok(copy);
			const back = (name: string): Change => ({ kind: "back", file: "pi", copy: name });
			const { ticket } = await held.review(back(copy.copy), ctx);
			await edit({ defaultModel: "terra" });
			const other = await pi.home.pi.text();
			await assert.rejects(held.save({ ticket }, ctx), says(/changed after the preview/));
			await assert.rejects(held.review(back("../tenant-pi/settings.json"), ctx), says(/not there/));
			assert.equal(await pi.home.pi.text(), other);
			await edit({ theme: "dark" });
			await assert.rejects(held.review(back(copy.copy), ctx), isHidden);
			assert.ok(!JSON.stringify(await held.copies({ file: "pi" }, ctx)).includes(SECRETS.token));
			await pi.home.pi.write(start);
		}));
});
