# Check a computer

`scripts/fork-doctor.sh` says what is wrong with the setup of a computer. It prints one line for each check, and each `FAULT` names its repair.

```sh
sh scripts/fork-doctor.sh                       # this computer
sh scripts/fork-doctor.sh local <ssh host>      # and one over SSH, which needs no checkout
PI_ROAM_FAMILY=core sh scripts/fork-doctor.sh   # on a Mac: the app Pi Roam Core
```

The script only reads. It starts and stops nothing. It prints no secret and no text of another program, only versions, states, counts, and the names of files and plugins.

| Exit code | Meaning |
| --- | --- |
| 0 | No fault |
| 1 | A fault |
| 2 | Wrong use, or a computer did not answer |

## What it checks

It checks Node, hc, tenant-pi with the files that `kit` needs, and the default Pi of the user. For this Pi it checks the version, the edition, the server, each plugin, the configuration files, and the programs that the plugins call.

| It finds | It says |
| --- | --- |
| A part that it cannot read, while the server runs | `FAULT` |
| No server runs | `FAULT` for the server, and a `note` for each part that only a running server knows |
| The server runs another build than the installed one | `FAULT`. If a service runs the server, restart the service, and not Pi Roam as the repair says |
| A plugin that fails, or an entry of a configuration file that does not apply | `FAULT` |
| A plugin that is off | `note` |
| A plugin of the full edition that the Pi does not have | `FAULT`. If you do not want the plugin, install it and switch it off |
| A plugin of the core that the Pi does not have | `FAULT` for a [built-in plugin](core-edition.md#built-in-plugins), `note` for each other one |
| A plugin without the configuration file that it needs | `FAULT` with an example of the file |
| Plugins that the Pi still reads from another build | `note` with their names |
| No tenant-pi | `FAULT` in the full edition, or when `kit` is on. Otherwise `note` |
| No `servr` or `artifactr` on `PATH` | `ok` if the configuration file of the plugin names a place that exists, and `FAULT` if that place does not exist. Without such a setting, `note` in the core and `FAULT` in the full edition |
| A build folder without a plugin, or without `kit/needed-file.txt` | `FAULT`. Install the build again |

## Limits

- It finds a program on `PATH`, in `~/.local/bin`, `/opt/homebrew/bin`, or `/usr/local/bin`. The server of the Pi can have another `PATH`.
- For the app Pi Roam Core, run it on that Mac and not over SSH, because the variable does not go along. It compares nothing with an install by `fork-install.sh`.
