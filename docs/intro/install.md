---
title: "Install llm-exe | Getting Started"
description: "Install llm-exe with npm and make your first LLM call in TypeScript. A quick-start example showing prompts, executors, and typed responses in minutes."
---

# Install

Install llm-exe using npm.
```txt
npm i llm-exe
```

```ts
import * as llmExe from "llm-exe"

// or 

import { /* specific modules */ } from "llm-exe"
```

## API Key

Set your provider's API key in the environment (for example `OPENAI_API_KEY` for OpenAI), or pass it as an option: `useLlm("openai.gpt-6-luna", { openAiApiKey: "..." })`. Without a key, the call throws an `LlmExeError` (code `configuration.missing_option`) saying `OPENAI_API_KEY is not set`. See [LLM providers](/llm/) for each provider's key.

To try llm-exe offline, use `useLlm("openai.chat-mock.v1")`. It makes no network call. Pass `mockResponse` to choose its reply, for example `useLlm("openai.chat-mock.v1", { mockResponse: "Arrr!" })`.

## Basic Example
Below is a simple example. It uses top-level `await`, which needs ESM. For CommonJS, see [the note below](#commonjs).

```ts
import {
  useLlm,
  createChatPrompt,
  createLlmExecutor
} from "llm-exe";

const llm = useLlm("openai.gpt-6-luna");

// The first argument is the system message.
// Add a user message that references your input variable.
const prompt = createChatPrompt<{ input: string }>("Talk like a pirate.")
  .addUserMessage("{{{input}}}");

const executor = createLlmExecutor({
  llm,
  prompt,
});

const response = await executor.execute({ input: "Hello!" });
/**
 *
 * The prompt sent to the LLM would be:
 *
 * [
 *   { role: 'system', content: 'Talk like a pirate.' },
 *   { role: 'user',   content: 'Hello!' }
 * ]
 *
 */

/**
 *
 * Output from LLM executor:
 * Arrr, matey! Speak up, fer me ears be as keen as a sea serpent's!
 * Avast ye, what be your query?
 */
```

::: tip
Passing a value as `{ input }` does **not** automatically append a user message — your prompt must reference it (for example with <code v-pre>{{{input}}}</code> in a template or by calling <code v-pre>.addUserMessage("{{{input}}}")</code>). The chat prompt always renders exactly the messages you build.
:::

### CommonJS

CommonJS has no top-level `await`. Define `llm`, `prompt`, and `executor` as above, then make the call inside an async function:

```ts
async function main() {
  const response = await executor.execute({ input: "Hello!" });
  console.log(response);
}
main();
```
