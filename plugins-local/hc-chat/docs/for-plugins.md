# Use the chat from another plugin

This page is for the author of a Pi Roam plugin. It lists the links, components, and objects with which another plugin opens a chat, or gives it a text or a picture. All of them are for owners only.

| Your plugin wants to | Use |
| --- | --- |
| Open a chat | [A link](#link-to-a-chat) |
| Open a chat with a text in its box | [The page slot `offer`](#open-a-chat-with-a-text) |
| Put a text into the box of a chat, and know at once what came of it | [The component `to-box`](#put-a-text-into-a-box) |
| Send a text to a coordinator as one message | [The component `to-coordinator`](#send-a-text-to-a-coordinator) |
| Change the picture of a message | [The component `picture-tool`](#change-the-picture-of-a-message) |
| Read the agents or the prompts of a session | [The objects](#read-the-agents-and-the-prompts) |

A plugin cannot import from another one. Copy the declaration that a section names into your plugin, and change both together. In the copy, write `plugin("tenant.hc-chat")` in place of `hcChatPlugin` and `plugin(hcChatPlugin.name)`, and leave out the import from `./plugin.ts`.

Warning: A text goes to the program of the agent unchanged. One that begins with `/` can run a command there, such as `/clear`, and one with `!` can start the shell mode.

## Link to a chat

`address` is the address of the terminal as `hc` gives it, such as `t7` or `laptop/t7`:

```ts
const path = homePath(address.split("/"), plugin("tenant.hc-chat").app("chat"));
const href = useLinkHref()(path);
```

In the core edition, only Pi has a chat. The list in `harnesses.ts` (`offersChat`) decides it for the links of this plugin.

## Open a chat with a text

Add the text to the page slot `offer` of the address, then open the chat in the same page. The slot is not stored.

```ts
const Offer = plugin("tenant.hc-chat").pageSlot<readonly string[]>("offer", { initial: [] });
slotOf(host, Offer, address).set((before) => [...before, text]);
navigate(path);
```

- The text goes below a draft that is there, as a paragraph of its own. It does not go in a second time when it is the last paragraph already. Nothing is sent.
- While the last message is on its way or not known, the text waits, and the chat says so.
- A waiting text that this message had already, as a whole or as its last paragraph, is dropped.
- The text goes in once the page knows the terminal. A reload before that loses it.

## Put a text into a box

Copy the declaration from `box-contract.ts`. Draw your own button inside the component:

```tsx
<ToBox>{(box) => box && <button onClick={() => box.put(text, ({ isIn, words }) => …)}>Put it in {box.chat}</button>}</ToBox>
```

| Part | Meaning |
| --- | --- |
| `address` | With it, only the chat of this agent counts. If that chat was not open on this page, the text is refused |
| No `address` | The chat that the person sees. Of several, the one used last: by a press, the focus, or its opening. When none shows, the one used last on this page |
| `box.chat` | The name of the chat, or `undefined` when no chat was on this page. A reload forgets it |
| `isIn` | Whether the text stands in the box |
| `words` | What happened, in the language of the person. It does not follow what the person does later |

A chat in a folded page or behind another view does not count as one that the person sees.

- The text goes below the words in the box, as a paragraph of its own. It does not go in a second time when it is the last one. All tabs show it. Nothing is sent.
- The box refuses the text when one of these is true:
  - A message there is on its way or not known.
  - The agent waits for an answer.
  - The chat takes no text, or it cannot be read.
  - Its terminal ended, or its start is not known.
  - Another terminal has the address now.
  - The browser has no room.
- For a chat that is not on the page any more, the page first asks `hc` for the agents and the terminals. The answer can take some seconds. A chat that took no text when it last showed is refused, because `hc` does not say whether that changed.
- Keep your button on the page until the answer comes. When it goes before, the text can stay out, and nobody says so.

## Send a text to a coordinator

Copy the declaration from `coordinator-contract.ts`. No chat has to be on the page. Draw your own buttons:

```tsx
<ToCoordinator>{(to) => to?.all.map(({ address, space, shut }) => (
	<button disabled={shut !== undefined} key={address} onClick={() => to.send(address, text, ({ kind, words }) => …)} title={shut}>Send to {space}</button>
))}</ToCoordinator>
```

| Part | Meaning |
| --- | --- |
| `all` | Each agent with the role `coordinator` whose chat can take a text, also on other machines, in the order of `hc`. The chat engine decides it |
| `space` | The name of its space, else the name of the agent |
| `shut` | Why it takes no message now, as far as the page knows without the chat |
| `usual` | The coordinator whose chat shows on this page, else the one whose chat was used last there, else the only one |
| `send` | Sends the text exactly as it is, as one message of the owner. Call it only from a press |
| `kind` | `sent`, `refused`, or `unknown` |

A coordinator that works gets the message too. The message box stays free, and the words that the person types there stay.

After `refused`, nothing went, and nothing stays in the chat. `send` refuses the text when one of these is true:

- The text is empty or longer than 60,000 bytes.
- The agent waits for an answer.
- A message or a command there is on its way, or a message there is not known.
- A draft, a held message, or a refused message stands in that chat.
- The chat takes no text, or cannot be read within 12 seconds.
- The terminal ended, or another one has its address.
- The agent handed over, or the agent there leads another space now.
- The terminal does not show an empty input.
- The browser has no room.

After `unknown`, the message can have arrived. It stands above the box of that chat with **Send again** and **Drop it**. Each further press is refused until it is settled. When its prompt shows in the open chat, it settles by itself.

`onSaid` comes one time. The page sends the text also when your button goes, or when the person opens another page of this Pi. Only when the person closes or reloads the page before the chat is read, nothing is sent.

The component reads the list of the agents while it is on the page, and each read starts commands of `hc`. Draw it only where the button shows.

## Change the picture of a message

Copy the declaration from `picture-tool.ts`. The component fills the place beside the picture, as `tenant.mark-up` does.

- `picture` is the file, at once, also while it is on its way to the Pi or when it is over 5 MB. After a reload, the place is empty.
- `onOpen` and `onClose` say when the person is at work. Between the two, the tool and the chat stay, also when the link is lost, the chat ends, or another agent takes over.
- `onDone` gives the changed picture and a note back. The new picture and its note take the place of the first one when the picture is on the Pi. Until then the message waits.
- The note stays with the picture and is no part of the text. The agent gets the text, then the note, then the line of the picture.

## Read the agents and the prompts

`own.ts` declares these objects. Another plugin reads them by its own copy of the contract.

| Object | Holds | Read by |
| --- | --- | --- |
| `inbox` (`HcInbox`) | The agents that have a chat in this edition | `tenant.todos` |
| `timeline` (`HcTimeline`) | The prompts of the session of one terminal | `tenant.hc-files` |

`list` (`HcList`) is for the page of this plugin. It sends only the entries that changed.

## Marks on the page

| Mark | For |
| --- | --- |
| `data-hc-thread` | A chat, with its address. A page around the chat can set `--head-size` of this element to 0 |
| `data-hc-thread-head` | The head of a chat. A page around the chat can hide it, as `tenant.hc-window` does. No question and no warning is in it |
| `data-hc-current` | The chat shows its agent as it is now. `tenant.hc-agents` takes it as a look at the agent |
