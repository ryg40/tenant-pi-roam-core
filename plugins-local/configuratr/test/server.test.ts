// The setup of the agents on a real server, over a scratch home: owners only, no secret, and no change of a file that
// changed since its review.

import assert from "node:assert/strict";
import { after, before, describe, it } from "node:test";
import {
	type Ctx,
	BACKGROUND_CONTEXT as context,
	isChordError,
	type PiRoamPrincipal,
} from "@earendil-works/pi-roam/v1";
import { ids } from "@earendil-works/pi-roam/v1/testing";
import { AgentSetup, type Change, KitModules, type Setup } from "../own.ts";
import { SECRETS } from "./scratch-home.ts";
import { readAgain, startSetup } from "./scratch-pi.ts";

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
			const marks = ({ skills }: Setup) => skills.map(({ cells }) => cells.pi.on);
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
				assert.deepEqual(broken.files.find(({ harness }) => harness === "pi")?.settings, []);
				assert.deepEqual(broken.accounts, before.accounts);
			});
			assert.deepEqual(await readAgain(held, ctx), before);
		}));
});

describe("secrets", () => {
	it("keeps them out of what the page reads, and refuses to change a value that holds one", () =>
		pi.asOwner(async (held, setup, ctx) => {
			const theme: Change = { kind: "setting", harness: "pi", key: "theme", entry: null, value: "dark" };
			await assert.rejects(held.review(theme, ctx), isHidden);
			const shown = JSON.stringify(setup);
			for (const [name, secret] of Object.entries(SECRETS)) assert.ok(!shown.includes(secret), name);
			// What is left shows that the files were read.
			assert.ok(setup.extensions.some(({ name, on }) => name === "npm:pack@1.2.3" && !on));
			assert.deepEqual(setup.accounts.find(({ service }) => service === "codex")?.accounts, [
				{ label: "Codex 1", active: false, login: "unknown", plan: null },
			]);
		}));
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
			await held.save({ ticket }, ctx);
			const saved = await pi.home.pi.text();
			assert.equal(JSON.parse(saved).defaultModel, "sol");
			assert.deepEqual(await pi.home.pi.backups(), [text]);
			await assert.rejects(held.save({ ticket }, ctx));
			assert.equal(await pi.home.pi.text(), saved);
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
			// Another order together with another item: both lists, so that the review shows all that the save writes.
			assert.deepEqual(
				review.lines.map(({ sign, text }) => [sign, JSON.parse(text.slice(text.indexOf(": ") + 2))]),
				[
					["-", "sol"],
					["+", "luna"],
					["-", ["a", "b", "c"]],
					["+", ["c", "b", "d"]],
				],
			);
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
