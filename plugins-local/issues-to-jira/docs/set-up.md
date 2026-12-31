# Set up the issue trackers

Connect the page to GitHub, Gitea, or Forgejo, and make a first ticket in a test project. You must be an owner of a running Pi Roam.

If you start Pi Roam with `--pi` or `--dir`, add that option to each `pi-roam` command on this page.

If you used version 0.1.1, go to [Update from version 0.1.1](#update-from-version-011).

## Before you begin

1. In the full edition, [install both plugins](../../../docs/check-a-plugin.md) from the same build, `tenant.jira-board` first. The core edition has them already.
2. [Set up a real Jira](../../jira-board/docs/set-up.md) in the Jira board. In **Jira settings**, tick only a test project. A project without a tick gets no ticket.
3. In the core edition, switch this plugin on:

	```sh
	pi-roam plugin on tenant.issues-to-jira
	```

If you read only public repositories, and their `origin` names `github.com`, you need no key and no file. Go to [Make a first ticket](#make-a-first-ticket).

## Make the keys

Make a key (an access token) at each tracker, with these rights:

| You want to | The key may |
| --- | --- |
| See the issues of private repositories | Read issues |
| Write the ticket as a comment below an issue | Read and write issues |
| [Make an issue from a ticket](ticket-to-issue.md) | Read and write issues, and read the repository |
| [Write a document](ticket-to-document.md) into a repository with a remote at this tracker | Read the repository |

At Forgejo and Gitea, the right to read the repository is `read:repository`.

## Write the file

1. Run `pi-roam paths`. The line `config` names the configuration folder.
2. Make the file `tenant.issues-to-jira.json` in that folder.

	For GitHub:

	```json
	{
		"trackers": {
			"github.com": { "kind": "github", "api": "https://api.github.com", "key": "$TRACKER_KEY" }
		}
	}
	```

	For Forgejo or Gitea:

	```json
	{
		"trackers": {
			"git.example.com": { "kind": "forgejo", "api": "https://git.example.com/api/v1", "key": "$TRACKER_KEY" }
		}
	}
	```

3. Replace the host if the `origin` of your repositories names another one, such as an alias of SSH, also for GitHub. Write it in lower case. For Forgejo or Gitea, replace the address of the API too.
4. Leave `$TRACKER_KEY` as it is. The key itself never goes into this file. For a tracker without a key, leave out `key`. For several trackers, put all of them into `trackers`, each with a variable of its own that no other program uses.
5. Run `pi-roam config check`, and repair what it names. While the file has a mistake, none of its trackers is used.

A change of the file counts at once.

## Give the keys to the server

Warning: Do not give a key to the server while the plugin is off, while its file has a mistake, or in a variable that the file does not name. New sessions can get the key then.

Do not write a key into your shell profile. The agents in your terminals would get it.

- **A service starts Pi Roam.** For each `key` in your file, add a line to [the file with your Jira token](../../jira-board/docs/set-up.md#a-service-starts-pi-roam): its name without the `$`, an `=`, and the key. For `$TRACKER_KEY`, the line begins with `TRACKER_KEY=`. Then restart the service.
- **You start Pi Roam by hand.** The line of the Jira board gives only the Jira token. Use this line in its place for each start and restart, also after an update. If `key` in one of your files names another variable, write that name in all four places. For each further key, add its parts.

	```sh
	printf 'Jira token: '; read -rs JIRA_TOKEN && printf '\nTracker key: ' && read -rs TRACKER_KEY && JIRA_TOKEN="$JIRA_TOKEN" TRACKER_KEY="$TRACKER_KEY" pi-roam restart; unset JIRA_TOKEN TRACKER_KEY
	```

## Make a first ticket

1. [Make the ticket](issues-to-tickets.md#make-the-tickets) of one finished issue in your test project.
2. Look in Jira. There must be one ticket, and its fields and the form of its description must be right.
3. After a minute, press **Ticket…** at another issue, and choose **Another ticket…**. The search must find the new ticket.
4. If all is right, tick your other projects in **Jira settings**.

## Remove or change a key

Warning: Take the key from the server before you change its variable, remove its tracker, or switch the plugin off. Otherwise new sessions can get it.

1. With a service, remove the line with the key from its file, and restart the service. Without one, restart Pi Roam without this key.
2. Change the file, or switch the plugin off.
3. For another variable, [give the key to the server](#give-the-keys-to-the-server) again.

## Update from version 0.1.1

Warning: Version 0.1.1 cannot read the drafts after the update. If you may want to go back, make a backup of the data of the Pi first.

Your links and drafts stay. The connection to Jira and the texts of the templates now belong to the Jira board. The way over an MCP server is gone.

1. In the full edition, [install both plugins](../../../docs/check-a-plugin.md) from the same build, `tenant.jira-board` first.
2. [Set up a real Jira](../../jira-board/docs/set-up.md).
3. Copy what you want to keep from `templates` in `tenant.issues-to-jira.json` into the settings of the Jira board.
4. If the server has the variable that `jira` in this file names, and the Jira board uses another one, take the old one from the server [in the same way](#remove-or-change-a-key).
5. Remove `jira` and `templates` from the file, and keep `trackers`.
6. If you start Pi Roam by hand and your trackers have keys, [give the keys to the server](#give-the-keys-to-the-server) again.

**Look in Jira** cannot clear up a lost answer of an MCP server. [Look for the ticket yourself](issues-to-tickets.md#when-the-look-cannot-tell).
