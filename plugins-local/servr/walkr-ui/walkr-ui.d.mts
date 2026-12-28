// Types for the generated Walkr page bundle (`walkr-ui.mjs`, built by `build.mjs`).

/** Walkr server protocol number that this bundle was built against (`packages/walkr/src/paths.js`). */
export const WALKR_PROTOCOL: number;

/** Content digest of the built page and its assets (used in the immutable asset URL path). */
export const WALKR_DIGEST: string;

/** Patched HTML document served for Walkr's same-origin iframe. */
export const WALKR_HTML: string;

/** Static assets served below `/x/tenant.servr/walkr/page/<digest>/`. */
export const WALKR_FILES: Readonly<Record<string, { readonly type: string; readonly body: string }>>;
