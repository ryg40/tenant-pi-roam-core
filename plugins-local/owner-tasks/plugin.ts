// The plugin's own names: its objects, its page and its texts are made from here.

import { plugin } from "@earendil-works/pi-roam/v1";

/** The plugin `tenant.owner-tasks`. */
export const ownerTasksPlugin = plugin("tenant.owner-tasks");

/** Where the service worker of the notices is served, and where the page registers it. */
export const WORKER_PATH = ownerTasksPlugin.route("worker.js");
