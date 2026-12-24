// The server side: the kit's switches, a value for each thing; the object that each session's worker asks; and the
// state of the sources for an owner.

import {
	allow,
	type Ctx,
	constant,
	defineFacet,
	deny,
	type FacetHost,
	forbidden,
	invalid,
	type PiRoamPrincipal,
	type Self,
} from "@earendil-works/pi-roam/v1";
import { admitOwner, ConfigFiles, configFile, thingServer } from "@earendil-works/pi-roam/v1/server";
import { agentsHoldWork } from "@earendil-works/pi-roam/v1/server/control";
import { Programs, SourceFailure } from "./child.ts";
import { KitKind, Off, PARTS, type Part } from "./contract.ts";
import { checkMemory, readMemory, searchMemory } from "./memory.ts";
import { KitFile, settingsOf } from "./own.server.ts";
import { KitSession, KitSources, type Source, type SourceState, type TextPart } from "./own.ts";
import { onlyOwners, onlyOwnersNow } from "./owners.ts";
import { kitPlugin } from "./plugin.ts";
import { judge, LanguageRules } from "./rules.ts";
import { reportForm, skillsOf, skillsText } from "./skills.ts";

/** The parts that a thing of the kit switches off. */
const Switches = kitPlugin.thingValue(KitKind, "switches", { version: 1, schema: Off, empty: [] });

export default defineFacet((host: FacetHost<PiRoamPrincipal>, self) => {
	const programs = new Programs();
	/** The memory's own: a memory server that hangs holds back no command. */
	const memoryPrograms = new Programs();
	const language = new LanguageRules(programs);
	self.contribute(ConfigFiles, [KitFile]);

	thingServer(host, KitKind, {
		values: [Switches],
		implement: ({ thing, self }) => {
			const switches = Switches.at(self, thing);
			return {
				off: () => switches.value,
				switchPart: async ({ part, on }, ctx) => {
					await switches.update((off) => inOrder(on ? off.filter((each) => each !== part) : [...off, part]), ctx);
					return null;
				},
			};
		},
		making: async ({ thing, input }, ctx) => {
			await Switches.start(thing, inOrder(input.off), ctx);
		},
	});

	host.serve(
		KitSession,
		({ session }, _principal, _admitted, own) => {
			const settings = follow(own);
			const ofOwner = async (ctx: Ctx<PiRoamPrincipal>) => {
				if (!(await onlyOwnersNow(session, ctx)))
					throw forbidden("kit: the memory is only for a session that only owners can open");
			};
			return {
				owners: onlyOwners(own, session),
				judge: async ({ lines }, ctx) => {
					const { denied, question } = await judge(programs, settings().source, lines).catch(refuse);
					if (denied === null && question === null) return null;
					// The words of a rule are the owner's: a session with other people learns only that a rule refuses.
					if (!(await onlyOwnersNow(session, ctx))) return "a rule of the owner";
					return denied ?? `${question} (this rule wants an answer of the owner, and nobody is asked here)`;
				},
				text: async ({ part }, ctx) => {
					if (!(await onlyOwnersNow(session, ctx))) return "";
					// The other parts name files on this machine: of use only to agents that work here.
					if (part !== "language" && !(await agentsHoldWork(session, ctx))) return "";
					const text = await textOf(part, settings()).catch((error: unknown) => missing(part, whyOf(error)));
					// Who can open the session may have changed while the files were read.
					return (await onlyOwnersNow(session, ctx)) ? text : "";
				},
				searchMemory: async ({ query }, ctx) => {
					await ofOwner(ctx);
					const notes = await searchMemory(memoryPrograms, settings().source, query).catch(refuse);
					await ofOwner(ctx);
					return { notes };
				},
				readMemory: async ({ uri }, ctx) => {
					await ofOwner(ctx);
					const note = await readMemory(memoryPrograms, settings().source, uri).catch(refuse);
					await ofOwner(ctx);
					return note;
				},
			};
		},
		{
			admit: ({ session }, principal) =>
				constant(
					principal.kind === "worker" && principal.session === session
						? allow({})
						: deny("kit: only for the session's own agents"),
				),
		},
	);

	host.serve(
		KitSources,
		(_params, _principal, _admitted, own) => {
			const settings = follow(own);
			const sources = own.writable<SourceState[] | null>(null);
			const check = async () => {
				sources.set(await Promise.all(CHECKED.map((source) => stateOf(source, settings()))));
				return null;
			};
			own.onLive(async () => void (await check()));
			return { sources: own.derive([sources], ([now]) => now), check };
		},
		{ admit: admitOwner },
	);

	/** The text of `part` for a prompt. */
	async function textOf(part: TextPart, { source, skills }: ReturnType<typeof settingsOf>): Promise<string> {
		switch (part) {
			case "language":
				return language.text(source);
			case "report":
				return `Before your first answer that reports results to a person, read the file ${await reportForm(source)} and apply its form.`;
			case "skills": {
				const found = await skillsOf(source, skills);
				return found.length === 0 ? "" : skillsText(found);
			}
		}
	}

	/** Reads `source` once, as a session would. Each error is its state: one source never hides the others. */
	async function stateOf(source: Source, settings: ReturnType<typeof settingsOf>): Promise<SourceState> {
		try {
			return { kind: "ready", source, count: await countOf(source, settings) };
		} catch (error) {
			return { kind: "failed", source, why: error instanceof SourceFailure ? error.message : "the plugin failed" };
		}
	}

	/** Reads `source`; how many rules or skills it holds, `null` for the others. */
	async function countOf(source: Source, settings: ReturnType<typeof settingsOf>): Promise<number | null> {
		switch (source) {
			case "rules":
				return (await judge(programs, settings.source, ["true"])).count;
			case "skills":
				return (await skillsOf(settings.source, settings.skills)).length;
			case "memory":
				await checkMemory(memoryPrograms, settings.source);
				return null;
			case "language":
			case "report":
				await textOf(source, settings);
				return null;
		}
	}
});

/** The sources in the order that Settings shows them. */
const CHECKED: readonly Source[] = ["rules", "language", "report", "skills", "memory"];

/** The settings of the config file, as they are at each call. */
function follow(own: Self<PiRoamPrincipal>): () => ReturnType<typeof settingsOf> {
	const settings = own.follow(configFile(own, KitFile).attach);
	return () => settingsOf(settings.value);
}

/** `off` in the order of `PARTS`, each once. */
function inOrder(off: readonly Part[]): Part[] {
	return PARTS.filter((part) => off.includes(part));
}

/** What a prompt says of a part whose source can't be read. */
function missing(part: TextPart, why: string): string {
	const what = { language: "The language rules", report: "The report form", skills: "More skills" }[part];
	return `${what} of the owner can't be read now: ${why}. Tell the person once.`;
}

/** Why a source gave no answer; an error of this plugin's own code goes on. */
function whyOf(error: unknown): string {
	if (error instanceof SourceFailure) return error.message;
	throw error;
}

/** Refuses a call with the reason of a source's failure. */
function refuse(error: unknown): never {
	throw invalid("args", `kit: ${whyOf(error)}`);
}
