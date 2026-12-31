# Start Pi Roam for the first time

Start your first agent in a terminal of Pi Roam. The core edition must be [installed](../README.md#install). In a checkout that is no core release, `README.core.md` has the steps for that. You need an account or an API key of a model provider.

1. Put `~/.local/bin` on `PATH`, so that you can type `pi-roam`, `pi`, and `hc` without their folder. In bash or zsh, run this line. It works for this shell and for new ones, and changes nothing when the folder is on `PATH` already:

	```sh
	case ":$PATH:" in *":$HOME/.local/bin:"*) ;; *) export PATH="$PATH:$HOME/.local/bin"; printf '\nexport PATH="$PATH:$HOME/.local/bin"\n' >>"$HOME/.${SHELL##*/}rc" ;; esac
	```

2. If you want another port than 8799, write `{ "port": 8860 }` with your number into `~/.config/pi/server/default/pi.json`. Make the folder if it is not there.
3. Start Pi Roam:

	```sh
	~/.local/bin/pi-roam
	```

	It starts the server on `127.0.0.1` and prints a sign-in link. Each further `pi-roam` prints a new link.
4. Open the link in a browser on this computer. Home opens and asks for a model provider.
5. Choose a provider. Sign in there, or give an API key.
6. If the install printed a command for hc, the program that holds the terminals, run it now. On a system other than Linux x64 or a Mac with Apple silicon, [get hc](#get-hc) first.
7. Press **Continue** until the window of the terminals opens. The window starts hc. **Show me around** is an extra tour.
8. Choose **Pi** in the form for a new terminal. The plus button in the title bar opens this form. If you had another `pi` before, that one starts.

	To work only in the terminal, you can run `pi` in a shell instead. In a terminal of hc, this Pi has a chat in Pi Roam too. Another `pi` on `PATH` has one only [with the extension for the chat](../plugins-local/hc-start/README.md#the-chat-of-an-agent).
9. Type `/login` in the terminal of Pi. Pi in the terminal has its own sign-in, apart from that of Pi Roam.

Now Pi waits for your first request. From then on, Pi Roam opens in the window of the terminals. The house in its title bar leads to Home. To change the first page, choose **Start app** in **Preferences**.

Next, you can [chat with the agent of a project](project-chats.md), or look at [the plugins](plugins.md).

## Get hc

On Linux x64 and on a Mac with Apple silicon, the install put hc into `~/.local/bin`. If you had an hc, the install left it as it was.

On another system, install hc from [its source](https://github.com/ryg40/tenant-herdr-core).

## Find a fault

When something does not work, run this in the clone. It only reads, and it names each fault with its repair:

```sh
sh scripts/fork-doctor.sh
```
