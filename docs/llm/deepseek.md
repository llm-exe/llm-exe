---
title: "Use Deepseek Models in TypeScript with llm-exe"
description: "Call Deepseek chat models like deepseek-flash and deepseek-v4-pro from TypeScript with llm-exe. Covers typed shorthands, authentication, and model options."
---

# Deepseek

When using Deepseek models, llm-exe will make POST requests to `https://api.deepseek.com/v1/chat/completions`. All models are supported if you pass `deepseek.chat.v1` as the first argument, and then specify a model in the options.

llm-exe ships typed shorthands for the most common Deepseek models so you do not have to remember the exact model strings:

| Shorthand              | Default model        |
| ---------------------- | -------------------- |
| `deepseek.chat.v1`     | _none — set `model`_ |
| `deepseek.flash`       | `deepseek-flash`     |
| `deepseek.v4-pro`      | `deepseek-v4-pro`    |

### Deprecated shorthands

These shorthands still resolve, but emit a [deprecation warning](/llm/deprecations)
when used. Migrate to an active shorthand above.

| Shorthand           | Default model       | Status                                                                                                                                         |
| ------------------- | ------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------- |
| `deepseek.chat`     | `deepseek-chat`     | Dropped from DeepSeek's docs but still served. Migrate to `deepseek.flash`, which runs in thinking mode by default and needs a larger `maxTokens` |
| `deepseek.v4-flash` | `deepseek-v4-flash` | DeepSeek retired the model behind this id. The id is still accepted, and requests are served by DeepSeek-V4.1-Flash. Migrate to `deepseek.flash` |

## Basic Usage

### Deepseek Chat

```ts
const llm = useLlm("deepseek.chat.v1", {
  model: "deepseek-flash", // specify a model
});
```

### Deepseek Chat By Model

```ts
const llm = useLlm("deepseek.flash", {
  // other options,
  // no model needed, using deepseek-flash model
});
```

```ts
const llm = useLlm("deepseek.v4-pro", {
  // other options,
  // no model needed, using deepseek-v4-pro model
});
```

<ImportModelNames provider="deepseek" />

## Authentication

To authenticate, you need to provide a Deepseek API Key. You can provide the API key various ways, depending on your use case.

1. Pass in as execute options using `deepseekApiKey`
2. Pass in as setup options using `deepseekApiKey`
3. Use a default key by setting an environment variable of `DEEPSEEK_API_KEY`

Generally you pass the LLM instance off to an LLM Executor and call that. However, it is possible to interact with the LLM object directly, if you wanted.

```ts
// call the LLM directly with formatted messages, not the prompt object
await llm.call(prompt.format({ input: "Hello" }));
```

## Deepseek-Specific Options

In addition to the generic options, the following options are Deepseek-specific and can be passed in when creating a llm function.

| Option           | Type    | Default       | Description                                                    |
| ---------------- | ------- | ------------- | -------------------------------------------------------------- |
| model            | string  | —             | The model to use. Must be specified when using `deepseek.chat.v1`. Can be any valid chat model. See Deepseek Docs |
| deepseekApiKey   | string  | undefined     | API key for Deepseek. See [authentication](/llm/deepseek#authentication) |
| topP             | number  | undefined     | Maps to `top_p`. See Deepseek Docs                             |
| stopSequences    | array   | undefined     | Maps to `stop`. See Deepseek Docs                              |
| frequencyPenalty | number  | undefined     | Maps to `frequency_penalty`. See Deepseek Docs                 |
| logitBias        | object  | undefined     | Maps to `logit_bias`. See Deepseek Docs                        |
| useJson          | boolean | undefined     | When `true`, sets `response_format` to `json_object`           |
| effort           | string  | undefined     | Maps to `reasoning_effort`. Valid values: `"low"`, `"high"`, `"max"`. Sent for `deepseek-flash`, `deepseek-v4-pro`, and legacy `deepseek-v4-*` ids; ignored for `deepseek-chat`. |

See [Deepseek API Reference](https://api-docs.deepseek.com/) for details on these parameters.

## Thinking and provider-specific body fields

Disable thinking with `extraBody`:

```ts
const llm = useLlm("deepseek.flash", {
  extraBody: { thinking: { type: "disabled" } },
});
```

To control thinking effort instead, set `effort: "low"`, `"high"`, or `"max"`.
See [DeepSeek thinking mode](https://api-docs.deepseek.com/guides/thinking_mode/).

`extraBody` accepts raw request fields and is shallow-merged after normal options
and executor schema/tool mappings. Its fields take precedence; nested objects are
replaced in full. See [generic options](/llm/generic).

## Schema-typed JSON

A JSON parser with a schema requests `response_format: { type: "json_object" }`
on DeepSeek's chat completions endpoint, which does not support `json_schema`.
The parser retains TypeScript inference and validates the response locally by
default. Include instructions for the expected JSON shape in your prompt;
JSON mode does not enforce that shape on the server.
