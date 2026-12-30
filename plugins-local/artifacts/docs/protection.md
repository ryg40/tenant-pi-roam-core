# What a stored page can do

A stored HTML page is a program that runs in your browser. This page says what its scripts can reach, what they can send away, and who can load a page or its picture.

## Its scripts run at once

You need no click to start a script: it runs when the page opens. So store only pages that you trust.

A script can send these to another computer, and you see nothing of it:

- the text of the page
- your network address
- the address of its own frame, which names the computer of your Pi and is good for one load

The page has no permission to load anything or to make a request. That does not stop every way out. WebRTC, a technique for calls between browsers, stays open. A browser can also connect before it asks for the permission, for example at `<link rel="preconnect">`. And when you press something, a script can open a tab with text in its address.

## What the page cannot do

The page has an origin of its own, `null`. So its scripts reach nothing of Pi Roam, no sign-in, and no other stored page. Two places say this to the browser: the `sandbox` of the frame, and the content policy in the answer of the server.

| What | servr | The plugin `pi.html-widgets` | Artifactr |
| --- | --- | --- | --- |
| Scripts | At once | At once | At once |
| Reaches the site around it (`allow-same-origin`) | No | No | No |
| Loads and requests | Open | Only `https` | None (`default-src 'none'`) |
| WebRTC | Open | Open | Open |
| Forms and downloads | Yes | No | No |
| Web links | Open | No | In a new tab |
| `alert` and other dialogs | Yes | Yes | No |

The price of the policy is that a page shows without a script, style, or font that it loads from the network.

Markdown is different. Pi Roam draws it, HTML in it stays text, and a `javascript:` link is no link.

## Where links lead

Artifactr puts a small script in front of the page, and of each page inside it that stands in a `srcdoc`. At each press it decides where the link opens. A `target` in the page does not count.

| Link | What happens |
| --- | --- |
| To the web, `http://` or `https://`, also one that a script adds later | It opens a new tab. The tab does not get the address of the Pi |
| Inside the page, `#...` | It stays in the page |
| Any other: relative, `mailto:`, `file:` | Nothing |

A page in a `srcdoc` without quote marks does not get this script. A web link in it opens no tab. In the place of this inner page, the browser shows a message that it blocked the content.

## Who can load a page

Artifactr makes the address of a frame only for an owner. The address holds its own sign-in, so whoever has all of it can use it. It is good for one load, within 60 seconds.

The server answers it only in a frame. In a tab of its own, the page could go to another site and take its content along in the address.

## Who can load a picture

The small pictures in the list have addresses with their own sign-in too. Somebody who gets such an address can see that one picture, and nothing else.

- It works for one hour at most. It ends sooner when you sign out, when you are no longer an owner, or when the server restarts.
- It also ends when you archive or delete the page here. After a change outside of this plugin, it ends with the next read of the store.
- Behind a relay that checks who you are, the other person must also be you.
- A picture that a browser already has does not disappear.
