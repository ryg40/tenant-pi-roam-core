# Set up a real Jira

Connect Pi Roam to Jira Cloud or Data Center, and make a first ticket in a test project. You must be an owner of a running Pi Roam.

If you used version 0.5.0 with a real Jira, go to [Update from version 0.5.0](#update-from-version-050).

## Before you begin

Check these points:

- **Permission.** Ask the person who runs your Jira whether you may use an API token. Read [what Atlassian says about tokens](protection.md#where-your-jira-token-goes).
- **Rights.** Your Jira account needs the [rights to browse the project and to make your changes](reference.md#the-rights-in-jira).
- **A test project.** Choose one with a board, where a wrong ticket does no harm. This version has [not yet written to a real Jira](reference.md#what-was-tried).

## Make the token

- For Cloud, make an API token in your Atlassian account settings. If it has scopes, note the ID of your site, and read [which scope a service project needs](reference.md#the-rights-in-jira). Its page `/_edge/tenant_info` shows the ID.
- For Data Center, make a personal access token in your Jira profile.

Keep the token in a safe place.

## Write the file

If you start Pi Roam with `--pi` or `--dir`, add that option to each `pi-roam` command on this page. A restart keeps `--port`, `--host`, and `--public-host`, but after a stop you must add them again.

1. Switch the plugin on:

	```sh
	pi-roam plugin on tenant.jira-board
	```

2. Run `pi-roam paths`. The line `config` names the configuration folder.
3. Make the file `tenant.jira-board.json` in that folder.

	For Cloud:

	```json
	{
		"jira": {
			"way": "cloud",
			"address": "https://jira.example.com",
			"email": "ada@example.com",
			"key": "$JIRA_TOKEN"
		}
	}
	```

	For Data Center:

	```json
	{
		"jira": {
			"way": "data-center",
			"address": "https://jira.example.com",
			"key": "$JIRA_TOKEN"
		}
	}
	```

4. Replace `address` with the address of your Jira. For Data Center, include its path if it has one, such as `/jira`.
5. For Cloud, replace `email` with the email address of your Atlassian account.
6. For a token with scopes, add the line `"cloudId": "ID",` above `"key"`, with the ID of your site.
7. Leave `$JIRA_TOKEN` as it is. The token never goes into this file.

## Look at the board

[Open the board](../README.md#open-the-board). It must say **Set JIRA_TOKEN on the server**. If not, repair the file first.

Warning: Do not give the token to the server before you see this line. While the plugin is off or cannot read its file, new sessions can get the token.

## Give the token to the server

Do not write the token into your shell profile. The agents in your terminals would get it.

### You start Pi Roam by hand

Run this line in bash or zsh. If you start Pi Roam with `--pi` or `--dir`, add that option after `restart`. If `key` in your file names another variable, write that name in all four places.

```sh
printf 'Jira token: '; read -rs JIRA_TOKEN && JIRA_TOKEN="$JIRA_TOKEN" pi-roam restart; unset JIRA_TOKEN
```

Paste the token and press Enter. Neither the terminal nor your shell history shows it. Pi Roam does not save it, so use this line for each start and restart, also after an update.

### A service starts Pi Roam

These steps are for the systemd service `pi-roam.service` of your own user. For a system service, use `sudo systemctl` without `--user`, and replace `%h` with your home folder.

Warning: Do not use `pi-roam restart`. It starts the server outside of the service, without the token.

1. Make a file that only you can read:

	```sh
	touch ~/.config/jira-token.env && chmod 600 ~/.config/jira-token.env
	```

2. Add this line to the file, with your token after the `=`. Use the name from `key`.

	```ini
	JIRA_TOKEN=
	```

3. Run `systemctl --user edit pi-roam.service`, and add these lines:

	```ini
	[Service]
	EnvironmentFile=%h/.config/jira-token.env
	```

4. Restart the service:

	```sh
	systemctl --user restart pi-roam.service
	```

## Make a first ticket

1. Open the board again. In **Jira settings**, tick only your test project.
2. Press **Open the board**, then **New ticket**. The head of the window must name your test project.
3. Fill in the form, and press **Create ticket**.
4. Look at the ticket in Jira. If it is right, press the gear of the board, and tick your other projects.

## Use a new token

To change the variable or the Jira, or to add `cloudId` for a token with scopes, first do steps 1 and 2 of [Disconnect your Jira](#disconnect-your-jira). Then change the file, and [look at the board](#look-at-the-board).

1. Without a service, run [the line that asks for the token](#you-start-pi-roam-by-hand), with `--pi` or `--dir` if you start Pi Roam with that option. With a service, put the new token into its file, and restart the service.
2. Open the board. After a new `cloudId`, tick your projects again.
3. If you replaced the token, delete the old one in Jira.

## Disconnect your Jira

Warning: Take the token away before you switch the plugin off, remove its file, or change to the demo. Otherwise new sessions can get it.

If you start Pi Roam with `--pi` or `--dir`, add that option to each command.

1. Without a service, run `pi-roam restart`. With a service, remove the line with the token from its file, and restart the service.
2. Open the board. It must say **Set JIRA_TOKEN on the server**.
3. Remove `tenant.jira-board.json`, or run `pi-roam plugin off tenant.jira-board`.
4. If nothing else uses the token, delete it in Jira.

## Update from version 0.5.0

Warning: The new version cannot read a file with the line `project`, and then gives your token to new sessions. If it runs already, do not start or resume a session before step 4 is done.

See [which options each command needs](#write-the-file).

1. Run `pi-roam paths`. The line `config` names the configuration folder.
2. If `tenant.jira-board.json` in that folder has the line `project`, remove it.
3. Open the board. If it says **Fix tenant.jira-board.json**, repair the file.
4. Without a service, run [the line that asks for the token](#you-start-pi-roam-by-hand). With a service, restart the service.
5. Reload each open page of Pi Roam, and open the board.
6. Tick your projects in **Jira settings**, and press **Open the board**.
