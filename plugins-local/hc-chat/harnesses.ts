// What the chat engine needs of the environment for one harness only: nothing in the core edition. What the page calls
// each harness: only Pi has a name here, and a chat.

/** The variables that say where a harness keeps its sessions. */
export const HARNESS_ENVIRONMENT: readonly string[] = [];

/** What the page calls a harness, by its program. */
export const PROGRAM_LABELS: ReadonlyMap<string, string> = new Map([["pi", "Pi"]]);

/** Whether the page offers the chat of an agent with this program: the engine refuses each other one. */
export const offersChat = (program: string): boolean => PROGRAM_LABELS.has(program);
