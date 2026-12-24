// The providers' marks (`provider-marks.tsx`, the `ProviderMark` token) on page stand-ins, drawn through the token as
// other plugins draw it, by kind: a built-in kind with a logo draws it (hidden, its name beside it; read out under the
// built-in name when labelled), every built-in type has one, a compatible endpoint draws the first letter of its name,
// and another plugin's kind draws the icon its plugin registered (the Radius plugin's models provider: Radius's
// four-colour symbol). A built-in kind's icon is its mark, the brain icon for a type pi has not built in.
// Fork: the build has no built-in `radius` type.

import assert from "node:assert/strict";
import { afterEach, describe, it } from "node:test";
import { BACKGROUND_CONTEXT as context, type KindName } from "@earendil-works/pi-roam/v1";
import { RadiusModels } from "@earendil-works/pi-roam/v1/radius";
import { ids } from "@earendil-works/pi-roam/v1/testing";
import { type PageStandIns, pageStandIns } from "@earendil-works/pi-roam/v1/testing/page";
import { componentOf, NeurologyIcon, useComponent } from "@earendil-works/pi-roam/v1/web";
import { waitFor } from "@testing-library/dom";
import { BUILT_IN_PROVIDERS, builtInKindOf, CompatibleKind } from "../contract.ts";
import { ProviderMark, type ProviderMarkProps } from "../contract.web.ts";
import { ProviderMarkView, providerIcon } from "../provider-marks.tsx";

/** The built-in provider types with a logo: every one. */
const WITH_LOGOS = BUILT_IN_PROVIDERS.map(({ providerType }) => providerType);

/** Built-in provider type `providerType`'s kind. */
function kindOf(providerType: string): KindName {
	return builtInKindOf(providerType)!.name;
}

/** The marks of `marks`, each drawn through the token, as another plugin draws one. */
function Marks({ marks }: { readonly marks: readonly ProviderMarkProps[] }) {
	const Mark = useComponent(ProviderMark);
	if (Mark === undefined) return null;
	return (
		<>
			{marks.map((props) => (
				<Mark key={props.kind} {...props} />
			))}
		</>
	);
}

describe("the provider marks", () => {
	let page: PageStandIns | undefined;
	afterEach(() => page?.close(context));

	/** The page with `marks` drawn, once they are. */
	async function drawn(marks: readonly ProviderMarkProps[], builtIns: readonly string[] = []): Promise<PageStandIns> {
		page = await pageStandIns(
			{
				tree: { workspace: ids.workspace("pi"), kind: ids.kind("pi.things.pi"), name: "Pi" },
				as: { person: ids.person("anna"), name: "Anna", owner: true },
				components: [componentOf(ProviderMark, ProviderMarkView)],
				builtIns,
			},
			context,
		);
		page.render(<Marks marks={marks} />);
		await waitFor(() => assert.equal(document.querySelectorAll("[data-provider-mark]").length, marks.length));
		return page;
	}

	it("draws a type's logo, hidden beside its name, read out under the built-in name when labelled", async () => {
		const shown = await drawn([{ kind: kindOf("anthropic") }, { kind: kindOf("mistral"), labelled: true }]);
		const anthropic = document.querySelector('[data-provider-mark="anthropic"]');
		assert.equal(anthropic?.tagName.toLowerCase(), "svg");
		assert.equal(anthropic?.getAttribute("aria-hidden"), "true");
		assert.ok((anthropic?.querySelectorAll("path").length ?? 0) > 0, "its paths");
		assert.ok(shown.screen.getByRole("img", { name: "Mistral" }) !== null, "labelled: its built-in name");
	});

	it("has a logo for every built-in type", async () => {
		await drawn(WITH_LOGOS.map((type) => ({ kind: kindOf(type) })));
		for (const type of WITH_LOGOS)
			assert.equal(document.querySelector(`[data-provider-mark="${type}"]`)?.tagName.toLowerCase(), "svg", type);
	});

	it("draws the first letter of the name for a compatible endpoint", async () => {
		await drawn([{ kind: CompatibleKind.name, name: "acme" }]);
		assert.equal(document.querySelector(`[data-provider-mark="${CompatibleKind.name}"]`)?.textContent, "A");
	});

	it("draws another plugin's kind by the icon its plugin registered: Radius's symbol for its models", async () => {
		await drawn([{ kind: RadiusModels.name }], ["things", "radius"]);
		await waitFor(() =>
			assert.equal(
				document.querySelectorAll(`[data-provider-mark="${RadiusModels.name}"] [data-radius-symbol] path`).length,
				4,
			),
		);
	});

	it("gives a built-in kind its mark as its icon, the brain icon for a type pi has not built in", async () => {
		assert.equal(providerIcon("acme"), NeurologyIcon);
		const Icon = providerIcon("openrouter");
		assert.notEqual(Icon, NeurologyIcon);
		page = await pageStandIns(
			{
				tree: { workspace: ids.workspace("pi"), kind: ids.kind("pi.things.pi"), name: "Pi" },
				as: { person: ids.person("anna"), name: "Anna", owner: true },
			},
			context,
		);
		page.render(<Icon />);
		await waitFor(() => assert.ok(document.querySelector('svg[data-provider-mark="openrouter"]') !== null));
	});
});
