# Set up a repository for the releases of the core

This page shows how you make an empty repository at GitHub, protect it, and push the first release of the core edition. You need the GitHub CLI `gh` with a login. Write your own names in place of `<account>/<repo>-core`.

First follow [Make a release](release.md) up to "Publish the release", and then this page. Use one shell for all steps, in the root of the main checkout. Go on to the next step only when no command failed.

1. Let `gh` sign in for Git, with the right to push workflows. Without the scope `workflow`, GitHub refuses the push.

	```sh
	gh auth refresh --hostname github.com --scopes workflow && gh auth setup-git
	```

2. Make the repository, private and empty. It must have no README, no license, and no `.gitignore`. Set it up before the first push, because the push starts the workflows.

	```sh
	repo=<account>/<repo>-core
	gh repo create "$repo" --private --disable-wiki &&
	    gh repo edit "$repo" --enable-projects=false --enable-auto-merge=false &&
	    gh api -X PUT "repos/$repo/actions/permissions" -F enabled=true -f allowed_actions=selected -F sha_pinning_required=true &&
	    gh api -X PUT "repos/$repo/actions/permissions/selected-actions" -F github_owned_allowed=true -F verified_allowed=false &&
	    gh api -X PUT "repos/$repo/actions/permissions/workflow" -f default_workflow_permissions=read -F can_approve_pull_request_reviews=false &&
	    gh api -X PUT "repos/$repo/vulnerability-alerts"
	```

	The last line switches on the alerts of Dependabot. Leave its security updates off, because nobody can merge their pull requests there.
3. Make the remote. Use the HTTPS address, because `promote.sh` refuses an address with an `@`.

	```sh
	SHARED_CORE_URL="https://github.com/$repo.git" sh scripts/setup-remotes.sh &&
	    sh scripts/setup-remotes.sh --check
	```

4. Do steps 1 to 3 of [Publish the release](release.md#publish-the-release), and come back.
5. Check the settings:

	```sh
	gh repo view "$repo" --json visibility,defaultBranchRef,hasWikiEnabled --jq '.visibility, .defaultBranchRef.name, .hasWikiEnabled'
	gh api "repos/$repo/actions/permissions/workflow" --jq .default_workflow_permissions
	gh api "repos/$repo/vulnerability-alerts"
	```

	The first command must print `PRIVATE`, `portable-core`, and `false`. The second must print `read`. The third prints nothing when the alerts are on.
6. Wait for the run of the checks. GitHub needs some seconds to make it. If the first line prints no number, repeat it before you run the second one.

	```sh
	run=$(gh run list --repo "$repo" --workflow core-checks.yml --limit 1 --json databaseId --jq '.[0].databaseId'); echo "$run"
	gh run watch --repo "$repo" --exit-status "$run"
	```

When you make the repository public, the first scan of CodeQL starts by itself.
