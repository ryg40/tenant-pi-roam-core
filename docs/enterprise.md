# Use in a company

Decide on this page whether your company can use the core edition of Pi and Pi Roam.

| You want to | Read |
| --- | --- |
| Set Pi Roam up in a company network | [Set up Pi Roam in a company](enterprise-set-up.md) |
| Look up an address, a file, a default, or a source of the build | [Reference for a company](enterprise-reference.md) |
| Know the licenses | [What each license covers](licenses.md) |
| Know which releases get fixes, or report a vulnerability | [Security policy](../SECURITY.md) |

## What an agent can do

An agent runs commands with the rights of the user who starts it. Pi has no sandbox, and it asks for no approval before a command. A harmful text in a file or on a web page can also give the agent orders. So give Pi its own user, container, or virtual machine: [Run Pi in an isolated environment](../packages/coding-agent/docs/containerization.md).

## What leaves the computer

- **Your model provider** gets each request to a model, with the texts and files that the agent read for it.
- **No program sends telemetry, usage statistics, or crash reports.** The setting `enableAnalytics` is off, and no code sends anything for it.
- **Some programs contact other addresses,** for example for model lists. An HTML widget that an agent wrote can contact any `https` address from your browser. The reference names [each address and how you stop it](enterprise-reference.md#what-the-programs-contact). No single switch covers both Pi and Pi Roam.

## Who can do what in Pi Roam

Nobody gets data without a sign-in. A person has one of four roles, for the whole Pi or for a part of it:

| Role | Can |
| --- | --- |
| Viewer | Read the sessions and the files in their folders, and watch their terminals. Change the shared data of an HTML widget, such as the answers in a form |
| Participant | Also give orders to the agents, stop them, and change documents and widgets |
| Editor | Also type in terminals, open every file that the account of Pi Roam can read, and make, move, rename, remove, and configure things |
| Admin | Also give roles and invite links to other people |

So a Viewer is not read-only. The reference lists [what else a Viewer and a Participant can change](enterprise-reference.md#what-a-viewer-and-a-participant-can-change).

An owner of the Pi is Admin everywhere. Owners also install plugins, whose code runs in the server, and use the pages with the terminals of hc.

**Make a person Participant or Editor only if you trust them with the whole account.** A Participant can order an agent to run a command, and an Editor can type it. On the computer of Pi Roam, the command `pi-roam login` gives them the sign-in link of an owner.

## What this release does not have

- Single sign-on with SAML, OpenID Connect, or LDAP
- An audit log of sign-ins and actions
- A sandbox, or an approval for each command
- A limit for wrong sign-in attempts, and a rotation of the log
- A central administration of many computers
- A command for a rollback. To go back, build and install the older tag, and read [Go back to the build before](go-back.md) first
- A support contract, a promised response time, or a certification

## Addresses that the build contacts

Your network must allow [the addresses of the build](enterprise-reference.md#what-the-build-contacts) on the computer that builds.
