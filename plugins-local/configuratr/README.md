# Configuratr

Configuratr shows how the agents of the Pi's computer are set up: their settings, their skills, the role models of Herdr, and the modules of the kit tenant-pi. You can change many of these values, each one after a preview. Only an owner of the Pi can open the page.

| You want to | Read |
| --- | --- |
| Connect the page with servr | [Set up Configuratr](docs/set-up.md) |
| Change a value, or take a save back | [Change a value](docs/change-a-value.md) |
| Look up a section, a time, or a limit | [Reference](docs/reference.md) |
| Know what the page hides, and where a copy of your settings lies | [What Configuratr protects](docs/protection.md) |
| Change the plugin, or build its page again | [Work on Configuratr](docs/develop.md) |

Press **Configuratr** in the title bar. The page is light, also on a dark device, until you choose the theme **Dark** in Preferences.

## Open in the browser

The button with the globe opens the same page of servr. servr asks for its own sign-in, and the link has no token. The button is there only when the key `publicOrigin` in `tenant-servr/config.json` on this computer is an `https` address. The file lies in the `XDG_CONFIG_HOME` of the Pi server if that is an absolute path, else in `~/.config`.
