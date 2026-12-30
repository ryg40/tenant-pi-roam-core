// The form of a new ticket of the demo, as its server gives it while nobody changed the settings.

import type { FacetHost, PiRoamPrincipal } from "@earendil-works/pi-roam/v1";
import { allow, constant } from "@earendil-works/pi-roam/v1";
import { DemoJira } from "../demo.ts";
import { formOf } from "../fields.ts";
import { type FormNow, OneForm, type Template, type TicketForm } from "../own.ts";

const UNCHANGED = { cardOff: [], ticketOff: [], ticketOn: [], form: [], values: [], goal: null };

const TEXTS = (["story", "bug", "task"] as const).map(
	(name): Template => ({ name, hint: "", text: `## A ${name}\n[Say more]`, changed: true, revision: 1 }),
);

/** The form of the type `id` in the first project of the demo. */
export async function demoForm(id: string): Promise<TicketForm> {
	const form = formOf(await new DemoJira().types("1"), id, UNCHANGED, TEXTS);
	if (form === undefined) throw new Error(`the demo has no type ${id}`);
	return form;
}

/** Serves these forms on `host`. `told` hears when the page tells that a person sees one. */
export async function demoForms(told: () => void = () => {}): Promise<(host: FacetHost<PiRoamPrincipal>) => void> {
	const { board } = await new DemoJira().board("1");
	const forms = new Map(await Promise.all(board.types.map(async ({ id }) => [id, await demoForm(id)] as const)));
	const { site, id: project } = board.project;
	return (host) =>
		host.serve(
			OneForm,
			({ type }) => {
				const form = forms.get(type);
				const now: FormNow =
					form === undefined ? { kind: "reading" } : { kind: "form", project: { site, id: project }, form };
				return {
					now: constant(now),
					again: async () => null,
					seen: async () => {
						told();
						return null;
					},
				};
			},
			{ admit: () => constant(allow({})) },
		);
}
