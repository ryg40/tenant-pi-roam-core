// Behavioral tests for the Light colours and Dark colours preferences, their localStorage hints, and the first-paint head
// script.
// No style assertions: tests only preference registration, root attribute toggling, storage boundaries, and head script.

import assert from "node:assert/strict";
import { afterEach, describe, it } from "node:test";
import { BACKGROUND_CONTEXT as context } from "@earendil-works/pi-roam/v1";
import { DESKTOP, ids } from "@earendil-works/pi-roam/v1/testing";
import { type PageStandIns, pageStandIns, type StandInPreference } from "@earendil-works/pi-roam/v1/testing/page";
import { useRegistry } from "@earendil-works/pi-roam/v1/web";
import { PageRoot } from "@earendil-works/pi-roam/v1/web/kit";
import { waitFor } from "@testing-library/dom";
import {
	TORCH_ATTRS,
	TORCH_BAR_COLOR,
	TORCH_BAR_COLOR_ATTR,
	TORCH_HEAD_SCRIPT,
	TORCH_PAGES_ATTR,
	TORCH_START_ATTR,
} from "../head-script.ts";
import { DarkColours, LightColours } from "../preferences.ts";
import { REMEMBERED_CHOICES, rememberChoice, rememberedChoice } from "../remembered-choice.ts";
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
		document.documentElement.removeAttribute(TORCH_ATTRS.light);
		document.documentElement.removeAttribute(TORCH_ATTRS.dark);
		document.documentElement.removeAttribute(TORCH_PAGES_ATTR);
		document.documentElement.removeAttribute(TORCH_START_ATTR);
		delete document.documentElement.dataset.colorScheme;
		for (const tag of document.head.querySelectorAll(`[${TORCH_BAR_COLOR_ATTR}]`)) tag.remove();
		localStorage.clear();
	}
});

const LIGHT_TRIGGER = `[data-preference-choice="${LightColours.name}"]`;
const DARK_TRIGGER = `[data-preference-choice="${DarkColours.name}"]`;
const THEME_TRIGGER = '[data-preference-choice="pi.chrome.theme"]';
/** The Torch attributes on the page: `[]` with Pi's own colours. */
const torch = () => Object.values(TORCH_ATTRS).filter((attr) => document.documentElement.hasAttribute(attr));
const LIGHT: readonly string[] = [TORCH_ATTRS.light];
const DARK: readonly string[] = [TORCH_ATTRS.dark];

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

describe("remembered choices and head script", () => {
	it("defaults to torch, rejects corrupt storage values, and keeps the two choices apart", () => {
		assert.equal(rememberedChoice("light"), "torch");
		localStorage.setItem(REMEMBERED_CHOICES.light, "invalid-value");
		assert.equal(rememberedChoice("light"), "torch");
		rememberChoice("light", "pi");
		assert.equal(rememberedChoice("light"), "pi");
		assert.equal(rememberedChoice("dark"), "torch");
		rememberChoice("light", "torch");
		rememberChoice("dark", "pi");
		assert.equal(rememberedChoice("light"), "torch");
		assert.equal(rememberedChoice("dark"), "pi");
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
			assert.equal(rememberedChoice("light"), "torch");
			assert.doesNotThrow(() => rememberChoice("light", "pi"));
			assert.doesNotThrow(() => new Function(TORCH_HEAD_SCRIPT)());
			assert.deepEqual(torch(), LIGHT);
		} finally {
			if (original !== undefined) Object.defineProperty(globalThis, "localStorage", original);
		}
	});
});

describe("the head script and the page", () => {
	it("give the same answer for every pair of choices, Theme and device scheme", async () => {
		let live: ReturnType<typeof stubDarkScheme> | undefined;
		try {
			const opened = await openPreferences([], () => {
				live = stubDarkScheme(false);
			});
			// The stand-in page has a document of its own.
			const root = document.documentElement;
			await waitFor(() => assert.deepEqual(torch(), LIGHT));

			const check = async (light: readonly string[], dark: readonly string[]) => {
				for (const theme of ["light", "dark", "system"] as const) {
					for (const deviceDark of [false, true]) {
						const expected = theme === "dark" || (theme === "system" && deviceDark) ? dark : light;
						const named = `Theme ${theme}, device ${deviceDark ? "dark" : "light"}`;
						live!.setDark(deviceDark);
						if (theme === "system") delete root.dataset.colorScheme;
						else root.dataset.colorScheme = theme;
						await waitFor(() => assert.deepEqual(torch(), expected, `page: ${named}`));
						// The pages of servr ask for the light choice only, whatever the scheme is.
						assert.equal(root.hasAttribute(TORCH_PAGES_ATTR), light === LIGHT, `servr pages: ${named}`);

						// The next load has only what this browser remembers. An attribute that is wrong now must go too.
						localStorage.setItem("pi.chrome.remembered-theme", theme);
						delete root.dataset.colorScheme;
						for (const stale of Object.values(TORCH_ATTRS)) {
							for (const attr of Object.values(TORCH_ATTRS)) root.toggleAttribute(attr, attr === stale);
							root.toggleAttribute(TORCH_PAGES_ATTR, light !== LIGHT);
							new Function(TORCH_HEAD_SCRIPT)();
							assert.equal(root.hasAttribute(TORCH_PAGES_ATTR), light === LIGHT, `head script: ${named}`);
							assert.deepEqual(torch(), expected, `head script: ${named}`);
						}
					}
				}
			};
			await check(LIGHT, DARK);
			await pickFrom(LIGHT_TRIGGER, "pi");
			await check([], DARK);
			await pickFrom(DARK_TRIGGER, "pi");
			await check([], []);
			await pickFrom(LIGHT_TRIGGER, "torch");
			await check(LIGHT, []);
			assert.deepEqual(opened.errors, []);
		} finally {
			live?.restore();
		}
	});
});

describe("the colour of the browser's own bar", () => {
	it("is this plugin's from the first paint and after a change of Theme, and Pi's with Pi's own colours", async () => {
		// The browser takes the first tag. Pi's are there for Light and Dark: its head script and `theme.tsx` put them first.
		const first = () => document.head.querySelector<HTMLMetaElement>('meta[name="theme-color"]');
		const isPis = () => first()?.hasAttribute("data-chosen-theme-color");
		const opened = await openPreferences([], () => {
			document.head.insertAdjacentHTML("afterbegin", '<meta name="theme-color" data-chosen-theme-color>');
			for (const choice of ["pi", "torch"] as const) {
				rememberChoice("light", choice);
				new Function(TORCH_HEAD_SCRIPT)();
				if (choice === "pi") assert.equal(isPis(), true, "head script: Pi's own");
				else assert.equal(first()?.content, TORCH_BAR_COLOR, "head script: Torch");
			}
		});
		for (const theme of ["dark", "light"]) {
			await pickFrom(THEME_TRIGGER, theme);
			await waitFor(() => assert.equal(document.documentElement.dataset.colorScheme, theme));
			await waitFor(() => assert.equal(first()?.content, TORCH_BAR_COLOR, `Theme ${theme}`));
		}
		await pickFrom(LIGHT_TRIGGER, "pi");
		await waitFor(() => assert.equal(isPis(), true, "Pi's own"));
		assert.deepEqual(opened.errors, []);
	});
});

describe("the mark of a load that starts on a servr page", () => {
	it("stays while the frame waits for its first page, goes with that page, and does not come back in a later wait", async () => {
		const opened = await openPreferences([], () => {
			document.documentElement.setAttribute(TORCH_START_ATTR, "");
			// Pi's frame while the first address loads: the stand-in page has its page at once.
			document.body.insertAdjacentHTML("beforeend", '<div data-frame="loading" id="wait"></div>');
		});
		const marked = () => document.documentElement.hasAttribute(TORCH_START_ATTR);
		await waitFor(() => assert.deepEqual(torch(), LIGHT));
		assert.equal(marked(), true);

		const frame = document.querySelector<HTMLElement>("#wait")!;
		frame.dataset.frame = "app";
		await waitFor(() => assert.equal(marked(), false));
		frame.dataset.frame = "loading";
		await waitFor(() => assert.equal(marked(), false));
		frame.remove();
		assert.deepEqual(opened.errors, []);
	});
});

describe("Light colours and Dark colours preferences", () => {
	it("appear under Appearance beside Theme, default to Torch, and switch the page live", async () => {
		const p = await openPreferences();
		await waitFor(() => {
			const group = document.querySelector(THEME_TRIGGER)?.closest("[data-preference-group]");
			assert.ok(group, "Theme is in a group");
			assert.ok(group.querySelector(LIGHT_TRIGGER) !== null, "Light colours is in the group of Theme");
			assert.ok(group.querySelector(DARK_TRIGGER) !== null, "Dark colours is in the group of Theme");
		});
		await waitFor(() => assert.deepEqual(torch(), LIGHT));
		await pickFrom(THEME_TRIGGER, "dark");
		await waitFor(() => assert.deepEqual(torch(), DARK));
		await pickFrom(THEME_TRIGGER, "light");
		await waitFor(() => assert.deepEqual(torch(), LIGHT));

		await pickFrom(LIGHT_TRIGGER, "pi");
		await waitFor(() => {
			assert.deepEqual(torch(), []);
			assert.equal(rememberedChoice("light"), "pi");
		});

		await pickFrom(THEME_TRIGGER, "dark");
		await waitFor(() => assert.deepEqual(torch(), DARK));

		await pickFrom(DARK_TRIGGER, "pi");
		await waitFor(() => {
			assert.deepEqual(torch(), []);
			assert.equal(rememberedChoice("dark"), "pi");
		});

		await pickFrom(DARK_TRIGGER, "torch");
		await waitFor(() => assert.deepEqual(torch(), DARK));

		await pickFrom(LIGHT_TRIGGER, "torch");
		await pickFrom(THEME_TRIGGER, "light");
		await waitFor(() => assert.deepEqual(torch(), LIGHT));

		assert.deepEqual(p.errors, []);
	});

	it("apply saved pi preferences on start, each to its own scheme", async () => {
		const p = await openPreferences([
			[LightColours, "torch"],
			[DarkColours, "pi"],
		]);
		await waitFor(() => assert.deepEqual(torch(), LIGHT));
		await pickFrom(THEME_TRIGGER, "dark");
		await waitFor(() => {
			assert.equal(document.documentElement.dataset.colorScheme, "dark");
			assert.deepEqual(torch(), []);
		});
		assert.deepEqual(p.errors, []);
	});

	it("follow a change of the device scheme while the page is open", async () => {
		let live: ReturnType<typeof stubDarkScheme> | undefined;
		try {
			const opened = await openPreferences([], () => {
				live = stubDarkScheme(false);
			});
			await waitFor(() => assert.deepEqual(torch(), LIGHT));

			live!.setDark(true);
			await waitFor(() => assert.deepEqual(torch(), DARK));

			live!.setDark(false);
			await waitFor(() => assert.deepEqual(torch(), LIGHT));

			await pickFrom(THEME_TRIGGER, "light");
			live!.setDark(true);
			await waitFor(() => assert.deepEqual(torch(), LIGHT));

			assert.deepEqual(opened.errors, []);
		} finally {
			live?.restore();
		}
	});
});
