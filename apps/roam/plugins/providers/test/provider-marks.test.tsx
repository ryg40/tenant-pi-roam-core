// The providers' marks (`provider-marks.tsx`, the `ProviderMark` token) in a page of its own, drawn through the token as
// other plugins draw it, by kind: a built-in kind with a logo draws it (hidden, its name beside it; read out under the
// built-in name when labelled), every built-in type has one, a compatible endpoint draws the first letter of its name,
// and another plugin's kind draws the icon its plugin registered (the Radius plugin's models provider: Radius's
// four-colour symbol). A built-in kind's icon is its mark, the brain icon for a type pi has not built in.
// Fork: the build has no built-in `radius` type.

import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { KindName } from "@earendil-works/pi-roam/v1";
import { RadiusModels } from "@earendil-works/pi-roam/v1/radius";
import { type ComponentPage, componentPage } from "@earendil-works/pi-roam/v1/testing/component";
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
	/** The page with `marks` drawn, once they are, with the plugins' pages `builtIns` (every one's unless given). */
	async function drawn(marks: readonly ProviderMarkProps[], builtIns?: readonly string[]): Promise<ComponentPage> {
		const page = await componentPage({
			as: "owner",
			// The providers' own token where its plugin's page is loaded.
			components: [componentOf(ProviderMark, ProviderMarkView, { replaces: true })],
			...(builtIns === undefined ? {} : { builtIns }),
		});
		page.render(<Marks marks={marks} />);
		await waitFor(() => assert.equal(document.querySelectorAll("[data-provider-mark]").length, marks.length));
		return page;
	}

	it("draws a type's logo, hidden beside its name, read out under the built-in name when labelled", async () => {
		const shown = await drawn([{ kind: kindOf("anthropic") }, { kind: kindOf("mistral"), labelled: true }], []);
		const anthropic = document.querySelector('[data-provider-mark="anthropic"]');
		assert.equal(anthropic?.tagName.toLowerCase(), "svg");
		assert.equal(anthropic?.getAttribute("aria-hidden"), "true");
		assert.ok((anthropic?.querySelectorAll("path").length ?? 0) > 0, "its paths");
		assert.ok(shown.screen.getByRole("img", { name: "Mistral" }) !== null, "labelled: its built-in name");
	});

	it("has a logo for every built-in type", async () => {
		await drawn(
			WITH_LOGOS.map((type) => ({ kind: kindOf(type) })),
			[],
		);
		for (const type of WITH_LOGOS)
			assert.equal(document.querySelector(`[data-provider-mark="${type}"]`)?.tagName.toLowerCase(), "svg", type);
	});

	it("draws the first letter of the name for a compatible endpoint", async () => {
		await drawn([{ kind: CompatibleKind.name, name: "acme" }], []);
		assert.equal(document.querySelector(`[data-provider-mark="${CompatibleKind.name}"]`)?.textContent, "A");
	});

	it("draws another plugin's kind by the icon its plugin registered: Radius's symbol for its models", async () => {
		await drawn([{ kind: RadiusModels.name }]);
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
		const page = await componentPage({ as: "owner", builtIns: [] });
		page.render(<Icon />);
		await waitFor(() => assert.ok(document.querySelector('svg[data-provider-mark="openrouter"]') !== null));
	});
});
