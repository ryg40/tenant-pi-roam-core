# Security policy

## Supported versions

Only the newest release (`core-vX.Y.Z`) of this fork gets fixes. A fix comes as a new release.

## Report a vulnerability

In the tab **Security** of this repository, press **Report a vulnerability**. The report is private.

If the tab does not have this button, open an issue that only asks for a private contact. Write nothing about the problem in that issue.

In the private report, give these facts:

- the release
- the affected file or command
- the steps that show the problem
- what an attacker gets

This is a personal project. We promise no response time and pay no reward. A problem that upstream Pi has too belongs to upstream: follow [its policy](https://github.com/earendil-works/pi/blob/main/SECURITY.md).

## Limits of trust

Pi is a coding agent that runs with the rights of the user who starts it. It has no sandbox. So these cases alone are not vulnerabilities:

- An agent runs a command, or changes a file, that its user can run or change.
- A file of a repository or a web page gives instructions to the agent (prompt injection).
- A plugin, an extension, or a skill that the user installed does harm. It runs with the rights of the user.
- Somebody who can write into the home folder of the user changes what Pi does.
- Somebody chose to open Pi Roam to the internet.

A vulnerability gives somebody more than these cases allow, for example:

- A person without a sign-in, or a guest of Pi Roam, gets data or an action that only the owner has.
- A web page in the browser of the owner acts on Pi Roam.
- A secret goes to a place where the user did not send it.
