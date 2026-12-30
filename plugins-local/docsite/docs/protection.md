# What a document can do

An HTML document is a program that runs in your browser, and a repository can come from other people. This page says what a script in a document can reach and send away, and how Docsite-Internal keeps to the files of your repositories.

## The scripts of an HTML document run at once

You need no click to start a script: it runs when the document opens, also in a repository that other people wrote. So open only documents that you trust.

A script can send these to another computer, and you see nothing of it:

- the text of the document
- your network address
- the address of its own frame, which names the computer of your Pi and is good for one load

The document has no permission to load anything or to make a request. That does not stop every way out. WebRTC, a technique for calls between browsers, stays open. A browser can also connect before it asks for the permission, for example at `<link rel="preconnect">`. And when you press something, a script can open a tab with text in its address.

## What a script does not reach

The document has an origin of its own. So its scripts do not reach Pi Roam, the storage of Pi Roam, or another document. The answer of the server says this to the browser with a `sandbox` without `allow-same-origin`, and with the policy `default-src 'none'`.

The address of the frame is for one load, one owner, and a frame only. It is good for 60 seconds.

## Where links lead

Docsite-Internal puts a small script in front of the document, and of each page inside it that stands in a `srcdoc`. At each press it decides where the link opens. A `target` in the document does not count. The reference says [what each link does](reference.md#html-documents). A new tab does not get the address of the Pi.

A page in a `srcdoc` without quote marks does not get this script. A web link in it opens no tab. In the place of this inner page, the browser shows a message that it blocked the content.

## How a path is checked

The page sends only a name and a path. The server decides:

1. The name must be that of a repository in the list. A link in `~/git` is none.
2. The path must be in the list of files that Git tracks, as a regular file that is not ignored. So `..`, a whole path, and a changed name are refused.
3. The real path on the disk must be the written one. So no link is on the way.
4. The server opens the file without following a link, and compares the open file with that path once more.

## A repository is not trusted

The configuration of a repository can name programs. The Git commands here only read, and start no hook, no monitor, no pager, and no transport.

A document can be made so that it is slow to read. Such a text does not stop the Pi.
