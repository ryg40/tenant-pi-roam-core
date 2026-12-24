// Behavioral tests for the Light colours preference, its localStorage hint, and its first-paint head script.
// No style assertions: tests only preference registration, root attribute toggling, storage boundaries, and head script.

import assert from "node:assert/strict";
import { afterEach, describe, it } from "node:test";
import { BACKGROUND_CONTEXT as context } from "@earendil-works/pi-roam/v1";
import { DESKTOP, ids } from "@earendil-works/pi-roam/v1/testing";
import { type PageStandIns, pageStandIns, type StandInPreference } from "@earendil-works/pi-roam/v1/testing/page";
import { useRegistry } from "@earendil-works/pi-roam/v1/web";
import { PageRoot } from "@earendil-works/pi-roam/v1/web/kit";
import { waitFor } from "@testing-library/dom";
import { TORCH_LIGHT_ATTR, TORCH_LIGHT_HEAD_SCRIPT } from "../head-script.ts";
import { LightColours } from "../preferences.ts";
import { REMEMBERED_CHOICE, rememberChoice, rememberedChoice } from "../remembered-choice.ts";
import web from "../web.tsx";

function Root() {
	const Frame = useRegistry(PageRoot);
	return Frame === undefined ? null : <Frame />;
}

let page: PageStandIns | undefined;

afterEach(async () => {
	const opened = page;
	page = undefined;
	try {
		if (opened !== undefined) await opened.close(context);
	} finally {
		document.documentElement.removeAttribute(TORCH_LIGHT_ATTR);
		delete document.documentElement.dataset.colorScheme;
		localStorage.clear();
	}
});

const TRIGGER = `[data-preference-choice="${LightColours.name}"]`;
const THEME_TRIGGER = '[data-preference-choice="pi.chrome.theme"]';
const isTorchActive = () => document.documentElement.hasAttribute(TORCH_LIGHT_ATTR);

async function openPreferences(
	saved: readonly StandInPreference[] = [],
	beforeRender?: () => void,
): Promise<PageStandIns> {
	page = await pageStandIns(
		{
			as: { person: ids.person("anna"), name: "Anna", owner: true },
			builtIns: ["chrome", "things", "layout", "preferences"],
			facets: [{ name: "tenant.torch-light", facet: web }],
			preferences: saved,
			viewport: DESKTOP,
			address: "/?modal=pi.chrome.me/preferences",
		},
		context,
	);
	beforeRender?.();
	page.render(<Root />);
	return page;
}

async function pickFrom(selector: string, value: string): Promise<void> {
	const trigger = await waitFor(() => {
		const found = document.querySelector<HTMLElement>(selector);
		assert.ok(found !== null, `control rendered: ${selector}`);
		return found;
	});
	await page!.user.click(trigger);
	const offered = await waitFor(() => {
		const found = document.querySelector<HTMLElement>(`[data-pick-option="${value}"]`);
		assert.ok(found !== null, `${value} option offered`);
		return found;
	});
	await page!.user.click(offered);
	await waitFor(() => assert.ok(document.querySelector("[data-pick-option]") === null, "menu closed"));
}

/** Controllable `window.matchMedia` stub for `(prefers-color-scheme: dark)`. */
function stubDarkScheme(initial: boolean): { setDark: (dark: boolean) => void; restore: () => void } {
	const original = window.matchMedia;
	let matches = initial;
	const listeners = new Set<(event: MediaQueryListEvent) => void>();
	window.matchMedia = ((query: string) => {
		if (query !== "(prefers-color-scheme: dark)") return original.call(window, query);
		return {
			media: query,
			get matches() {
				return matches;
			},
			onchange: null,
			addEventListener: (_type: string, listener: EventListenerOrEventListenerObject) => {
				if (typeof listener === "function") listeners.add(listener as (event: MediaQueryListEvent) => void);
			},
			removeEventListener: (_type: string, listener: EventListenerOrEventListenerObject) => {
				if (typeof listener === "function") listeners.delete(listener as (event: MediaQueryListEvent) => void);
			},
			addListener: () => {},
			removeListener: () => {},
			dispatchEvent: () => true,
		} as MediaQueryList;
	}) as typeof window.matchMedia;
	return {
		setDark(next: boolean) {
			matches = next;
			const event = { matches: next, media: "(prefers-color-scheme: dark)" } as MediaQueryListEvent;
			for (const listener of [...listeners]) listener(event);
		},
		restore() {
			window.matchMedia = original;
		},
	};
}

describe("remembered choice and head script", () => {
	it("defaults to torch and rejects corrupt storage values", () => {
		assert.equal(rememberedChoice(), "torch");
		localStorage.setItem(REMEMBERED_CHOICE, "invalid-value");
		assert.equal(rememberedChoice(), "torch");
		rememberChoice("pi");
		assert.equal(rememberedChoice(), "pi");
		rememberChoice("torch");
		assert.equal(rememberedChoice(), "torch");
	});

	it("survives inaccessible localStorage without throwing", () => {
		const original = Object.getOwnPropertyDescriptor(globalThis, "localStorage");
		Object.defineProperty(globalThis, "localStorage", {
			configurable: true,
			get() {
				throw new DOMException("blocked", "SecurityError");
			},
		});
		try {
			assert.equal(rememberedChoice(), "torch");
			assert.doesNotThrow(() => rememberChoice("pi"));
			assert.doesNotThrow(() => new Function(TORCH_LIGHT_HEAD_SCRIPT)());
			assert.equal(isTorchActive(), true);
		} finally {
			if (original !== undefined) Object.defineProperty(globalThis, "localStorage", original);
		}
	});

	it("head script marks root iff Torch Light is active for choice, scheme, and device", () => {
		const scheme = stubDarkScheme(false);
		try {
			new Function(TORCH_LIGHT_HEAD_SCRIPT)();
			assert.equal(isTorchActive(), true);

			localStorage.setItem(REMEMBERED_CHOICE, "pi");
			new Function(TORCH_LIGHT_HEAD_SCRIPT)();
			assert.equal(isTorchActive(), false);

			localStorage.setItem(REMEMBERED_CHOICE, "torch");
			document.documentElement.dataset.colorScheme = "dark";
			new Function(TORCH_LIGHT_HEAD_SCRIPT)();
			assert.equal(isTorchActive(), false);

			delete document.documentElement.dataset.colorScheme;
			scheme.setDark(true);
			new Function(TORCH_LIGHT_HEAD_SCRIPT)();
			assert.equal(isTorchActive(), false);

			document.documentElement.dataset.colorScheme = "light";
			new Function(TORCH_LIGHT_HEAD_SCRIPT)();
			assert.equal(isTorchActive(), true);
		} finally {
			scheme.restore();
		}
	});
});

describe("Light colours preference", () => {
	it("appears under Appearance beside Theme, defaults to Torch, and toggles data-torch-light", async () => {
		const p = await openPreferences();
		const appearance = await waitFor(() => {
			const group = document.querySelector('[data-preference-group="Appearance"]');
			assert.ok(group !== null, "Appearance group rendered");
			return group;
		});
		await waitFor(() => {
			assert.ok(appearance.querySelector(THEME_TRIGGER) !== null);
			const row = appearance.querySelector(TRIGGER);
			assert.ok(row !== null, "Light colours row inside Appearance");
			assert.match(row.textContent ?? "", /Light colours.*Torch/);
		});
		assert.equal(isTorchActive(), true);

		await pickFrom(TRIGGER, "pi");
		await waitFor(() => {
			assert.equal(isTorchActive(), false);
			assert.equal(localStorage.getItem(REMEMBERED_CHOICE), "pi");
		});

		await pickFrom(TRIGGER, "torch");
		await waitFor(() => {
			assert.equal(isTorchActive(), true);
			assert.equal(localStorage.getItem(REMEMBERED_CHOICE), "torch");
		});

		await pickFrom(THEME_TRIGGER, "dark");
		await waitFor(() => assert.equal(isTorchActive(), false));

		await pickFrom(THEME_TRIGGER, "light");
		await waitFor(() => assert.equal(isTorchActive(), true));

		assert.deepEqual(p.errors, []);
	});

	it("applies a saved pi preference on start", async () => {
		const p = await openPreferences([[LightColours, "pi"]]);
		await waitFor(() => {
			assert.equal(isTorchActive(), false);
			assert.match(document.querySelector(TRIGGER)?.textContent ?? "", /Pi's own/);
		});
		assert.deepEqual(p.errors, []);
	});

	it("follows a change of the device scheme while the page is open", async () => {
		let live: ReturnType<typeof stubDarkScheme> | undefined;
		try {
			const opened = await openPreferences([], () => {
				live = stubDarkScheme(false);
			});
			await waitFor(() => assert.equal(isTorchActive(), true));

			live!.setDark(true);
			await waitFor(() => assert.equal(isTorchActive(), false));

			live!.setDark(false);
			await waitFor(() => assert.equal(isTorchActive(), true));

			await pickFrom(THEME_TRIGGER, "light");
			live!.setDark(true);
			await waitFor(() => assert.equal(isTorchActive(), true));

			assert.deepEqual(opened.errors, []);
		} finally {
			live?.restore();
		}
	});
});
