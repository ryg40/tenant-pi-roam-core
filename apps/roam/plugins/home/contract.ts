// The home plugin's app token (`@earendil-works/pi-roam/v1/home`): the home app's name for the page, server and plugins.
// Data only: every facet imports it.

import { homePlugin } from "./plugin.ts";

// The plugin's message catalog, for translations (`translations`).
export { messages } from "./messages.ts";

/** The home app (`pi.home.app`), a global app drawing home as a launcher. */
export const HomeApp = homePlugin.app("app");

/**
 * The start app (`pi.home.start`), a Pi's default in the core edition: it draws nothing and leads on in place, an owner through the first run
 * to where Coding leads (a `coding` part of Home, `/v1/web/home`), everyone else to the home app.
 */
export const StartApp = homePlugin.app("start");
