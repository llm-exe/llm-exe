---
title: "Build Callable Tools for LLM Agents in TypeScript | llm-exe"
description: "Wrap TypeScript functions and executors into callable tools with createCallableExecutor, then group them with useExecutors to validate and invoke tools by name."
---

## Callable Executor Wrapper

When building LLM agents that need to call tools or functions, `createCallableExecutor` wraps your executors (or plain functions) into a standardized interface. Use `useExecutors` to group them into a collection you can query and invoke by name.

### Creating a callable executor

Use `createCallableExecutor` to wrap a handler function or an existing executor.

**Config properties:**

| Property | Type | Required | Description |
|----------|------|----------|-------------|
| `name` | `string` | Yes | Unique name used to look up and invoke the function |
| `description` | `string` | Yes | Description of what the function does (shown to the LLM) |
| `input` | `string` | Yes | Text description of the expected input, for your own use (for example, when you list tools in a prompt). It is not sent as the tool's schema |
| `handler` | `function \| BaseExecutor` | Yes | The function to execute, or an existing executor instance. The type marks it optional, but leaving it out throws `callable.invalid_handler` |
| `parameters` | `Record<string, any>` | No | JSON Schema object for the tool's arguments. This is what the model sees when you pass the callable in `functions`. Without it, the model is told the tool takes no arguments |
| `attributes` | `Record<string, any>` | No | Your own metadata, readable as `.attributes` on the callable. It is not added to the result of a call |
| `visibilityHandler` | `function` | No | Controls whether this function is visible in a given context |
| `validateInput` | `function` | No | Validates input before execution |

```ts
import { createCallableExecutor, createLlmExecutor, useLlm, createChatPrompt, createParser } from "llm-exe";

// Wrap a plain function
const searchCallable = createCallableExecutor({
  name: "searchInternet",
  description: "Search the internet for information",
  input: "The search query",
  parameters: {
    type: "object",
    properties: {
      query: { type: "string", description: "The search query" },
    },
    required: ["query"],
  },
  handler: async (input: { query: string }) => {
    // your search logic here
    return { results: [`Result for: ${input.query}`] };
  },
});

// Or wrap an existing LlmExecutor
const summarizeExecutor = createLlmExecutor({
  llm: useLlm("openai.chat.v1", { model: "gpt-6-luna" }),
  prompt: createChatPrompt("Summarize: {{input}}"),
  parser: createParser("string"),
});

const summarizeCallable = createCallableExecutor({
  name: "summarize",
  description: "Summarize the given text",
  input: "The text to summarize",
  parameters: {
    type: "object",
    properties: {
      input: { type: "string", description: "Text to summarize" },
    },
    required: ["input"],
  },
  handler: summarizeExecutor,
});
```

### Grouping with `useExecutors`

`useExecutors` groups callables into a collection with lookup and invocation methods:

```ts
import { useExecutors } from "llm-exe";

const executors = useExecutors([
  searchCallable,
  summarizeCallable,
]);

// Check if a function exists
executors.hasFunction("searchInternet"); // true

// Get a function by name
const fn = executors.getFunction("searchInternet");

// Call a function by name. A string that starts with `{` is parsed as JSON,
// and invalid JSON is an error. Any other string is passed as { input: "<string>" }.
const result = await executors.callFunction(
  "searchInternet",
  JSON.stringify({ query: "llm-exe docs" })
);
// result: { result: any, attributes: any }

// Get all functions (useful for building tool lists)
const allFunctions = executors.getFunctions();
```

### Passing callables as tools

Pass `getFunctions()` as the `functions` option of a [tool calling executor](/executor/openai-functions). The model receives each callable's `name`, `description` and `parameters`:

```ts
import { createLlmFunctionExecutor, guards } from "llm-exe";

const assistant = createLlmFunctionExecutor({
  llm: useLlm("openai.gpt-6-luna", { effort: "none" }),
  prompt: createChatPrompt<{ question: string }>("{{{question}}}"),
});

const reply = await assistant.execute(
  { question: "What is llm-exe?" },
  { functions: executors.getFunctions(), functionCall: "auto" }
);

if (guards.hasFunctionCall(reply)) {
  for (const item of reply) {
    if (guards.isFunctionCall(item)) {
      // callFunction takes a string, so stringify the parsed arguments
      await executors.callFunction(item.name, JSON.stringify(item.input));
    }
  }
}
```

### Optional features

**Visibility handler** — conditionally show/hide functions based on context:

```ts
const adminCallable = createCallableExecutor({
  name: "deleteUser",
  description: "Delete a user account",
  input: "The ID of the user to delete",
  parameters: {
    type: "object",
    properties: {
      userId: { type: "string", description: "The ID of the user to delete" },
    },
    required: ["userId"],
  },
  handler: async (input: { userId: string }) => { /* ... */ },
  visibilityHandler: (input, context, attributes) => {
    return attributes?.role === "admin";
  },
});

// Only returns functions visible for the given context
const visible = executors.getVisibleFunctions(input, { role: "admin" });
```

**Input validation** — validate input before execution:

```ts
const callable = createCallableExecutor({
  name: "sendEmail",
  description: "Send an email",
  input: "The recipient, subject and body of the email",
  parameters: {
    type: "object",
    properties: {
      to: { type: "string", description: "Recipient email address" },
      subject: { type: "string", description: "Email subject line" },
      body: { type: "string", description: "Email body content" },
    },
    required: ["to", "subject", "body"],
  },
  handler: async (input: { to: string; subject: string; body: string }) => { /* ... */ },
  validateInput: async (input) => {
    if (!input.to) {
      return { result: false, attributes: { error: "Missing 'to' field" } };
    }
    return { result: true, attributes: {} };
  },
});

const validation = await executors.validateFunctionInput(
  "sendEmail",
  JSON.stringify({ subject: "Hi" })
);
// validation: { result: false, attributes: { error: "Missing 'to' field" } }
```

`callFunction` runs `validateInput` for you before the handler. If validation fails, it returns the validation error message (here `"Missing 'to' field"`) and the handler doesn't run. Call `validateFunctionInput` yourself only when you want the validation result without running the handler.

### Callable Errors

Callable executor failures use structured `LlmExeError` codes:

| Code | Meaning |
| --- | --- |
| `callable.invalid_handler` | The callable was created without a valid function or executor handler |
| `callable.handler_not_found` | `useExecutors` could not find a callable with the requested name |
| `callable.validation_failed` | Callable input validation failed |
| `callable.invalid_input` | The string input starts with `{` but is not valid JSON |

Use `isLlmExeError` to check callable failure codes.

```ts
import { createCallableExecutor, isLlmExeError } from "llm-exe";

try {
  // no handler, so this throws
  createCallableExecutor({
    name: "sendEmail",
    description: "Send an email",
    input: "{}",
  });
} catch (error) {
  if (isLlmExeError(error, "callable.invalid_handler")) {
    console.error(error.context?.functionName); // "sendEmail"
  }
}
```

::: warning `callFunction` does not throw
If the function doesn't exist or its handler throws, `callFunction` resolves to the error message as a plain string, even though its declared return type is `{ result, attributes }`. A `try/catch` around it won't see the error. `validateFunctionInput` doesn't throw either: it returns `{ result: false, attributes: { error } }`.
:::

Check for a missing function with `hasFunction`, and for a failed call with `typeof`:

```ts
if (!executors.hasFunction(name)) {
  // Ask the model to choose one of the available functions.
}

const response = await executors.callFunction(name, input);
if (typeof response === "string") {
  // The call failed, and `response` is the error message.
}
```

### Using with an LLM agent loop

A typical agent pattern: the LLM decides which function to call, and you execute it:

```ts
const executors = useExecutors([
  finalAnswerCallable,
  interactWithUserCallable,
  searchInternetCallable,
  takeNotesCallable,
]);

const functionWithCallableExecutors = async (input: {
  action: string;
  input: string;
  thought: string;
}) => {
  return executors.callFunction(input.action, input.input);
};
```
