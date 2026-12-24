// Fork: whether Pi asks for newer versions of upstream and installs them, in the core edition (docs/branches.md, "Off in
// the core"): such a version is not this fork.

/** It asks at its start only with `PI_SKIP_VERSION_CHECK=0`. */
export const ASKS_AT_START: boolean = false;

/** Why `pi update` does not update Pi itself. */
export const SELF_UPDATE_REFUSAL: string | undefined =
	"This Pi is a fork, and the update would put upstream Pi in its place. Get a newer release of the fork as its README.md " +
	'says, "Update". To run a command of your own here, set PI_SELF_UPDATE_COMMAND or the selfUpdateCommand setting.';
