# Set up a repository for operations

Some documents are about the work around the code: a server, an account, a certificate. Keep them in one repository, and Docsite-Internal shows each of them at the repository that it belongs to.

## Before you begin

You need a Git repository for these documents. It must be directly in `~/git`, or in a folder of [the setting](reference.md#the-setting). The steps use the names `ops-docs` for it and `shop` for the repository that a document is about. Take your own names, as the list in Docsite-Internal shows them.

## Name the repository

1. Run `pi-roam paths`. If you start Pi Roam with `--pi` or `--dir`, add that option. The line `config` names the configuration folder.
2. Write this into `tenant.docsite.json` in that folder. If the file is there already, add only the line with `operations`, and a comma between the two lines.

	```json
	{
		"operations": "ops-docs"
	}
	```

3. Open the list of the repositories. If it says **Wrong setting in tenant.docsite.json**, the name is not in the list. Correct it.

## Add a document

1. In `ops-docs`, write the file `docs/shop/harb-36-renew-the-certificate.md`. The folder has the name of the repository. The file has the key of the ticket in lower case, and then the title.
2. Tell Git about the file with `git add`. Before that, it does not show.
3. Open the repository `shop`. The document is in the part **Operations**.

Put a document that belongs to no repository into `docs/no-repository/`. It shows only at `ops-docs`, which shows all the other documents too.

The plugin `tenant.issues-to-jira` can write such a document from a Jira ticket. Its page says [how](../../issues-to-jira/README.md#from-a-ticket-to-a-document).

## Names that need care

- Write `%25` for each `%` in the name of the repository.
- Then write `%2F` for each `/`. A name has this sign when the list shows the whole folder, for example `~/git/shop`. Its documents are in `docs/~%2Fgit%2Fshop/`.
- A repository whose name starts with a dot cannot show documents of operations.
- A repository with the name `no-repository` shows the documents that belong to none.
