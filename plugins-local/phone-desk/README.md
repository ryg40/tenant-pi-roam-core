# Phone desk

Phone desk lets the Android app Pi Roam show and answer the questions of your agents, and chat with your coordinators. A coordinator is an agent that leads a project. The plugin has no page of its own. It gives the app web addresses on your Pi, and only the owners of the Pi can read or change something there.

| You want to | Read |
| --- | --- |
| Know which questions you can answer on the phone | [Which questions the phone can answer](#which-questions-the-phone-can-answer) |
| Write a program that uses the same addresses | [Reference of the routes](docs/reference.md) |

## What it needs

No release of this repository has the app. The plugin is not built into Pi Roam, so [install it](../../docs/plugins.md#installed-with-a-command) yourself. It needs `python3`, and hc, the program that holds the terminals. It also works with these plugins of the same build:

| Plugin | Needed | What it gives the phone |
| --- | --- | --- |
| `tenant.hc-agents` | Yes | The agents, and which of them wait for you |
| `tenant.hc-chat` | Yes | The questions and the chats |
| `tenant.hc-window` | No | The names of the spaces, and the roles of the agents |
| `tenant.hc-terminal` | No | The page of a terminal |

## Sign in on the phone

If another person used the app on this phone, that person must sign out first. The app does not know which owner is signed in, so the next person sees the texts of the one before.

1. On a device where you are signed in, open **Your settings**, and choose **Sign in another device**. The link that you get must begin with `https`.
2. Open the link in the browser of the phone. It works one time.
3. Press **Open in the Pi Roam app**. **Sign in in this browser** uses the link for the browser.

The page with this choice does not use up the link. The secret in the link goes only to the app with the package name `dev.tenant.roam`. Browsers that are not on Android get the usual sign-in page.

## Which questions the phone can answer

The phone can answer the same questions as the chat page of `tenant.hc-chat`. Your choices depend on whether the question has an open record. This is a file about a question that waits. The question hook of the tenantext kit writes such files.

| Question | On the phone |
| --- | --- |
| It has an open record | You choose an answer or write your own words, as soon as the agent asks |
| It has no open record, but the chat page can answer it | You choose an answer, but cannot write your own words. This does not work for Pi |
| It has no open record, and the agent did not write it into its session file yet | Only the terminal can answer. Some programs write the question only after the answer |
| It is a permission or a login, or the chat is a guess | Only the terminal can answer |

Without an open record, `tenant.hc-chat` types the answer into the terminal and checks the screen before each key. If the terminal does not show the question as it opened, for example because somebody moved the cursor, the phone says that the answer was not taken. You can press again.

Warning: Do not move the cursor in the terminal while you answer a question without an open record on the phone or on the chat page. Between the check and the key, a moved cursor can choose another answer.
