// The addresses of the frame, for the server that serves it and for the page that shows it.

import { makerPlugin } from "./plugin.ts";

/** The path of the routes of the frame. */
export const FRAME_PATH = makerPlugin.route("editor");

/** The address of the frame. */
export const FRAME_URL = `${FRAME_PATH}/page`;
