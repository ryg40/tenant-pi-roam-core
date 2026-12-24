# Security policy

## Supported versions

Only the newest release (`core-vX.Y.Z`) of this fork gets fixes. A fix comes as a new release.

## Report a vulnerability

Use **Report a vulnerability** in the Security tab of this repository. Such a report is private.

When the tab does not have this button, open an issue that only asks for a private contact. Write nothing about the problem there.

In the private report, give the release, the affected file or command, the steps that show the problem, and what an attacker gets.

This is a personal project. It promises no response time and pays no reward. A problem that upstream Pi has too belongs to upstream: follow [its policy](https://github.com/earendil-works/pi/blob/main/SECURITY.md).

## Limits of trust

Pi is a coding agent that runs with the rights of the user who starts it. It has no sandbox. These are no vulnerabilities by themselves:

- An agent runs a command, or changes a file, that its user can run or change.
- A file of a repository or a web page gives instructions to the agent (prompt injection).
- A plugin, an extension or a skill that the user installed does something bad. It runs with the rights of the user.
- Somebody who can write into the home folder of the user changes what Pi does.
- Pi Roam is open to the internet because somebody put it there.

A vulnerability is a way over one of these borders, for example:

- A person without a sign-in, or a guest of Pi Roam, gets data or an action that only the owner has.
- A web page in the browser of the owner acts on Pi Roam.
- A secret goes to a place where the user did not send it.
