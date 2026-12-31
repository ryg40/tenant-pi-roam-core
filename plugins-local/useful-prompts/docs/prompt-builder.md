# Use the Prompt Builder

The Prompt Builder makes one text of your request and the prompts that you choose. A model can help you choose them. This page also says what the provider of that model gets.

It is on the page **Useful prompts**, below the list. On a phone, press its heading to open it.

## Make the text

1. Write what you want an agent to do.
2. Choose prompts. Press the box at the start of a row, a set under **Go well together**, or a prompt under **Goes well with**. You can also [let a model choose](#let-a-model-choose).
3. Put the prompts in your order with the arrows. The cross takes one out.
4. Press **See the text**, and read the whole text.
5. Press **Copy** or [**Put it in the chat**](find-and-use.md#put-it-in-the-chat), or [send it to a coordinator](#send-it-to-a-coordinator).

The text begins with your request. The prompts follow in your order, with the changes that you made in them. Without a request, the text has only the prompts.

## Let a model choose

### What your provider gets

The provider is the service that runs the model. Only the button **Find prompts** sends something to it. The line below the button names the model and its provider. That provider gets:

- your request, exactly as you wrote it
- the name, kind, topic, weight, and description of every prompt, and your stars
- the stored texts of up to six prompts, for a concept with its idea, without your changes
- the instructions of the plugin for the model

Nothing takes a password or a key out of your request. Do not press **Find prompts** for a request that the provider must not have.

### Find prompts

1. Read the line below the button. To use another model, press **Change**.
2. Press **Find prompts**. The answer takes about four seconds. **Stop** ends the question, but does not take back what was sent.
3. Read the reason below each prompt that the model chose. It chooses two at most, or says **None fits**.
4. Look through the list yourself too. In a test with 20 real requests, the model found 8 of 12 prompts that fit, and 2 or 3 of its 17 to 19 choices were wrong.

The answer replaces the prompts that you had chosen. If you changed them after the press, it stands beside them, and **Take these** replaces them. When none fits, your prompts stay.

If another model would answer than the one in the line, the plugin sends nothing and says so. Read the new line, and press again.

### Which model answers

The plugin takes the first light model that a signed-in provider offers. If there is none, it takes the model of your new sessions, and the line says so. A model that you choose with **Change** comes before both. **Use the usual model** ends your choice.

The model works in private sessions of Pi Roam without tools. The first one reads the list and names up to six prompts. If it names any, a second one reads their texts and keeps two at most. Pi Roam archives each session after the answer. Your request stays in these transcripts on this Pi.

## Send it to a coordinator

A coordinator is an agent that leads a project. The button **Send to** has the name of its space. You see it only while the plugin `tenant.hc-chat` is on and a coordinator runs whose chat can take a text. A Pi on another computer takes none.

The button sends the text at once, as one message. Read it with **See the text** first.

1. If several coordinators run, choose one beside the button. This browser remembers your choice.
2. Press **Send to**. The message goes also when you then change the text or go to another page of Pi Roam.
3. Read the line below the buttons. If it says that nobody knows whether the message arrived, look at the chat before you send again.

After a message went, the button rests until you change the text or choose another coordinator. When the coordinator takes no message now, a line says why.
