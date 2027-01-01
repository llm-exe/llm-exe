---
title: "Manage Chat History and Conversation State in TypeScript | llm-exe"
description: "Use the Dialogue class to manage chat history for multi-turn LLM conversations in TypeScript. Add messages, load history, and append LLM replies."
---

# Dialogue

The `Dialogue` class manages conversation history for multi-turn LLM interactions. It's used internally by `state`, but you can also use it independently with `createDialogue`.

## Creating a dialogue

```ts
import { createDialogue } from "llm-exe";

const dialogue = createDialogue("chat");
```

## Adding messages

All message methods return `this` for chaining:

```ts
dialogue
  .setSystemMessage("You are a helpful assistant.")
  .setUserMessage("What is TypeScript?")
  .setAssistantMessage("TypeScript is a typed superset of JavaScript.");
```

### Available methods

| Method | Description |
|--------|-------------|
| `setUserMessage(content, name?)` | Add a user message. Content can be a string or detailed content array. |
| `setAssistantMessage(content)` | Add an assistant message. Accepts a string or `OutputResultsText`. |
| `setSystemMessage(content)` | Add a system message. |
| `setToolMessage(content, name, id?)` | Add a tool/function result message. |
| `setToolCallMessage({ name, arguments, id?, thoughtSignature? })` | Add a tool call (function invocation) message. `thoughtSignature` only matters for [Gemini](/executor/openai-functions#replying-with-tool-results). |
| `setFunctionCallMessage(input)` | Add a function call message (legacy format also supported). |
| `setMessageTurn(user, assistant, system?)` | Add a complete turn (user + assistant + optional system). |
| `setHistory(messages)` | Append an array of messages to the dialogue. It does not replace what is already there. |
| `getHistory()` | Get a copy of all messages as an `IChatMessages` array. Pushing to the copy doesn't change the dialogue. |
| `resetValue()` | Clear the history back to empty, for example between requests when one dialogue is reused. |
| `addFromOutput(output)` | Add the reply (text and tool calls) from an LLM `OutputResult` or `BaseLlmCall`. Doesn't add the user message. |

## Adding LLM output directly

`addFromOutput` appends the LLM's reply to the history. It only adds the reply, so add the user message yourself before each call:

```ts
dialogue.setUserMessage("What is TypeScript?");

const output = await llm.call(dialogue.getHistory());
dialogue.addFromOutput(output);

// history is now:
// [
//   { role: "user", content: "What is TypeScript?" },
//   { role: "assistant", content: "..." },
// ]
```

This handles both text responses and tool/function calls, adding them in the order they were returned.

## Loading existing history

Use `setHistory` to load a full conversation from an array:

```ts
dialogue.setHistory([
  { role: "user", content: "Hi" },
  { role: "assistant", content: "Hello! How can I help?" },
  { role: "user", content: "Tell me a joke" },
]);
```

This appends. Call `resetValue()` first to replace the existing messages, for example when you reload a saved chat into a dialogue that is already in use.

## Using with state

Dialogues integrate with the state module:

```ts
import { createState } from "llm-exe";

const state = createState();
const chatHistory = state.createDialogue("chatHistory");

chatHistory.setUserMessage("Hello!");
chatHistory.setAssistantMessage("Hi there!");

// Retrieve later
const history = state.getDialogue("chatHistory").getHistory();
```

## Examples

<GenericOutput example="state.dialogue.basic.exampleOne">

<<< ../../examples/state/dialogue/basic.ts#exampleOne
</GenericOutput>


<GenericOutput example="state.dialogue.functions.dialogueWithFunctionCall">

<<< ../../examples/state/dialogue/functions.ts#dialogueWithFunctionCall
</GenericOutput>
