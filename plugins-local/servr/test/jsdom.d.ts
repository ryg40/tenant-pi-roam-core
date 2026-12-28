// Minimal declarations for `jsdom` used by the Walkr unit tests.

declare module "jsdom" {
	export type JSDOMOptions = {
		readonly url?: string;
		readonly pretendToBeVisual?: boolean;
	};

	export class JSDOM {
		constructor(html?: string, options?: JSDOMOptions);
		readonly window: Window & typeof globalThis & { close(): void };
	}
}
