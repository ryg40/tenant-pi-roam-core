# Radius is not in this fork

Radius is a hosted service of the makers of Pi. Pi and Pi Roam of this fork do not offer, list, or contact it, also not during a build. This page says what they refuse, what their checks do not see, and what the program `pi-env` can still do.

The unused code of Radius stays in the tree, so a merge of upstream has few conflicts. If you used Radius on a computer before, [take that computer off Radius](leave-radius.md). If you start Pi Roam with `--pi` or `--dir`, use the same option on each `pi-roam` command of this page.

## What Pi and Pi Roam refuse

An address is at Radius when its host is `radius.pi.dev` or a name below it. The same name in a path, in a list such as `NO_PROXY`, or in another text is not refused.

| Part | What happens |
| --- | --- |
| `RADIUS_API_KEY`, a stored sign-in at Radius, or a Radius gateway in `models.json` | They cause no request, and their data stays in its files. `pi-roam config check` gives the reason for a gateway while the Pi runs. `pi auth logout radius` removes the sign-in |
| A provider or a model in `models.json` with an address at Radius | It is left out. The form of Pi Roam refuses the address |
| A provider with such an address that Pi Roam stored before | It gets no key and no request. Its page says why, and you can change the address there |
| A sign-in that names such an address, also the company domain of GitHub Copilot or the address in its token | It is refused before Pi renews it or sends its key |
| `AZURE_OPENAI_BASE_URL` and `AWS_ENDPOINT_URL` | Pi and Pi Roam refuse such an address |
| `LLAMA_BASE_URL` | Pi refuses such an address |
| A saved or default model of Radius or of a gateway | Pi warns you and takes another model |
| An MCP server at Radius | Pi leaves it out. Pi Roam keeps its row with the reason. It also does not contact a server whose sign-in came from the plugin `pi.radius` |
| The plugin `pi.radius` | Pi Roam does not load it, and nobody can switch it on |
| A backup at Radius | The Pi has no backup now, and its Backup page says so. Choose a folder there. This build cannot restore the old backup |

One more check sees each request that Pi or Pi Roam sends with `fetch` or the built-in `WebSocket` through the global dispatcher of Node. This includes a redirect and a request of an extension. The check is in `packages/ai/src/utils/radius-address.ts`.

To use Radius again, undo the changes that [the table of local changes](upstream-changes.md#radius) names, and run `npm run generate:models`.

## What the checks do not see

Each of these needs a setting, an extension, or a command that names Radius. If a contact must be impossible, block `radius.pi.dev` in your network.

- **A proxy.** When `httpProxy`, `HTTPS_PROXY`, or `HTTP_PROXY` names `radius.pi.dev`, Pi connects to it as the proxy for other addresses.
- **A request with its own dispatcher,** or one after an extension replaced the global dispatcher of Node.
- **A thread,** such as the script thread of code mode. It has its own global dispatcher.
- **A package that does not use `fetch`,** such as the sign-in of the AWS and Google libraries. The model requests to Amazon Bedrock have a check of their own.
- **Another program,** such as `git`, `npm`, SSH, a browser, an MCP server that runs as a program, or `pi-env`.
- **Another name or an IP address** that leads to the same server.

## The program pi-env

Pi Roam comes with the daemon `pi-env` of upstream, unchanged. Its commands `install`, `enroll`, and `agent` contact Radius. Nothing in Pi or Pi Roam runs them.

- **In the core edition,** the install puts a launcher at the path of the program: `~/.local/share/pi/install/pi-env/<version>/pi-env-<system>/pi-env`. It refuses the three commands. `status` and `uninstall` work, because an old enrollment needs them. The program itself is in `daemon/` of the same version folder, and Pi Roam starts it there.
- **The full edition** has no launcher.
- **The launcher prevents a mistake.** It does not stop a person or an agent that starts the file in `daemon/`, or the copy that Pi Roam puts on a computer over SSH.
- **On macOS,** the agent of `pi-env` can start through an app that has the key `PiEnvAgent` in its `Info.plist`. The apps of this fork do not have the key. The app of upstream has it since 1.12.0. If an app of ours opens again each time that it ends, an agent from an app of upstream at the same path starts it. Run [`pi-env uninstall`](leave-radius.md#after-the-update).

[What the install checks](install-reference.md#the-folder-of-pi-env) says how an install keeps these programs right.
