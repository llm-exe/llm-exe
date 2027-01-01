---
title: "Use Anthropic Claude in TypeScript with llm-exe"
description: "Connect Anthropic Claude models like claude-sonnet-5 to your TypeScript app with llm-exe. Covers setup, API key authentication, and Claude-specific options."
---

# Anthropic

When using Anthropic models, llm-exe will make POST requests to `https://api.anthropic.com/v1/messages`.

## Setup

### Anthropic Chat

```ts
const llm = useLlm("anthropic.chat.v1", {
  model: "claude-sonnet-5", // specify a model
});
```

### Anthropic Chat By Model

```ts
const llm = useLlm("anthropic.claude-sonnet-5", {
  // other options,
  // no model needed, using claude-sonnet-5
});
```

::: warning Deprecated shorthands
Anthropic retires `claude-opus-4-5` on **2027-01-22**. Switch from `anthropic.claude-opus-4-5` to `anthropic.claude-opus-5-5`, or to `anthropic.claude-opus-5-6` if your organization meets its [data retention requirement](#anthropic-specific-options).

Anthropic retired `claude-sonnet-4-5` on 2026-11-30, so requests made with `anthropic.claude-sonnet-4-5` now fail. Switch to `anthropic.claude-sonnet-5-5` or `anthropic.claude-sonnet-5-6`.

Both shorthands still resolve and emit a [deprecation warning](/llm/deprecations) on first use. These dates are for the Claude API. Amazon Bedrock sets its own schedule.
:::

<ImportModelNames provider="anthropic" />


## Authentication

To authenticate, you need to provide an Anthropic API Key. You can either provide the API key various ways, depending on your use case.

- Pass in as execute options using `anthropicApiKey`
- Pass in as setup options using `anthropicApiKey`
- Use a default key by setting an environment variable of `ANTHROPIC_API_KEY`

## Basic Usage

Generally you pass the LLM instance off to an LLM Executor and call that. However, it is possible to interact with the LLM object directly, if you wanted.

```ts
// given array of chat messages, calls chat completion
await llm.call([]);

// given string prompt, calls completion
await llm.call("");
```

## Anthropic-Specific Options

<!--@include: ./anthropic.options.part.md-->