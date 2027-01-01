import { withDefaultModel } from "@/llm/_utils.withDefaultModel";
import { deprecateShorthand } from "@/llm/_utils.deprecationWarning";
import { Config } from "@/types";
import { getEnvironmentVariable } from "@/utils/modules/getEnvironmentVariable";
import { OutputOpenAIChat } from "@/llm/output/openai";
import { LlmExeError } from "@/errors";
import { createOpenAiCompatibleConfiguration } from "./compatible";

/**
 * OpenAI takes function tools for these models only on the Responses API, which
 * llm-exe doesn't use. On Chat Completions they answer 400 at every effort they
 * accept, and with `tool_choice: "none"` too (verified against the live API
 * 2027-01-01). OpenAI's own error points at `reasoning_effort`, which no value
 * fixes, so fail first with one that names a model that works (#1109).
 */
function assertToolsSupported(model: string) {
  if (!/^gpt-6(?:-astra|\.1-sol|\.2-sol|\.3-astra)(?:-|$)/.test(model)) return;

  throw new LlmExeError(
    `${model} does not support function tools on OpenAI's Chat Completions API, which llm-exe uses. Use "openai.gpt-6-luna" or "openai.gpt-6.1-terra" for tool calls.`,
    {
      code: "configuration.incompatible_options",
      context: {
        operation: "assertToolsSupported",
        provider: "openai.chat",
        received: `functions on ${model}`,
        expected: "a model that supports function tools on Chat Completions",
        resolution:
          'Use "openai.gpt-6-luna" or "openai.gpt-6.1-terra" for this call, or remove functions.',
      },
    }
  );
}

const openAiChatV1: Config = createOpenAiCompatibleConfiguration({
  key: "openai.chat.v1",
  provider: "openai.chat",
  endpoint: `https://api.openai.com/v1/chat/completions`,
  apiKeyMapping: ["openAiApiKey", "OPENAI_API_KEY"],
  requireApiKey: true,
  isReasoningModel: (model) =>
    model.startsWith("gpt-5") ||
    model.startsWith("gpt-6") ||
    model.startsWith("o3") ||
    model.startsWith("o4"),
  // "none" is the only effort under which gpt-5.1+ accept temperature / top_p.
  // The original gpt-5 / gpt-5-mini / gpt-5-nano reject "none" itself (their
  // floor is "minimal"); those shorthands are deprecated and shut down
  // 2026-12-11, so the caller owns that combination. The GPT-6 astra and sol
  // models reject "none" too. It is still forwarded, so the
  // caller gets OpenAI's 400 instead of silently running with reasoning on.
  reasoningEfforts: ["none", "minimal", "low", "medium", "high"],
  // gpt-5 / o-series 400 on the legacy `max_tokens`
  // ("Use 'max_completion_tokens' instead").
  reasoningMaxTokensKey: "max_completion_tokens",
  // gpt-5.x 400 on any non-default temperature / top_p while reasoning is
  // active; gpt-5.5 and gpt-5.6 reject them even with reasoning_effort unset.
  // Only an explicit "none" is accepted across the family (verified against
  // the live API 2026-10-08), so that is the only effort under which they are
  // forwarded.
  reasoningSamplingAllowedEfforts: ["none"],
  // gpt-6-luna 400s on function tools in /v1/chat/completions unless
  // reasoning_effort is "none" ("Function tools with reasoning_effort are not
  // supported"), and its default effort is not "none". It is the migration
  // target for the gpt-4o / gpt-4.1 shorthands, so default to "none" when tools
  // are sent and the caller left `effort` unset (#964).
  // gpt-6.1-terra behaves the same way (#1103, verified against the live API
  // 2027-01-01). The astra and sol models reject "none", so for them
  // assertToolsSupported throws instead.
  toolCallDefaultEffort: (model) =>
    model.startsWith("gpt-6-luna") || model.startsWith("gpt-6.1-terra")
      ? "none"
      : undefined,
  assertToolsSupported,
});

const openAiChatMockV1: Config = {
  key: "openai.chat-mock.v1",
  provider: "openai.chat-mock",
  endpoint: `http://localhost`,
  options: {
    prompt: {},
    topP: {},
    useJson: {},
    mockResponse: {},
    openAiApiKey: {
      default: getEnvironmentVariable("OPENAI_API_KEY_MOCK"),
    },
  },
  method: "POST",
  headers: `{"Authorization":"Bearer {{openAiApiKey}}", "Content-Type": "application/json" }`,
  mapBody: {
    prompt: {
      key: "messages",
    },
    model: {
      key: "model",
    },
    topP: {
      key: "top_p",
    },
    useJson: {
      key: "response_format.type",
      transform: (v) => (v ? "json_object" : "text"),
    },
  },
  transformResponse: OutputOpenAIChat,
};

export const openai = {
  "openai.chat.v1": openAiChatV1,
  "openai.chat-mock.v1": openAiChatMockV1,
  // GPT-6 family. The bare "openai.gpt-6" alias points at astra, matching the
  // convention set by "openai.gpt-5.6" -> gpt-5.6-sol, so sibling variants can
  // be added later without moving the bare shorthand.
  "openai.gpt-6": withDefaultModel(openAiChatV1, "gpt-6-astra"),
  "openai.gpt-6-astra": withDefaultModel(openAiChatV1, "gpt-6-astra"),
  "openai.gpt-6.3-astra": withDefaultModel(openAiChatV1, "gpt-6.3-astra"),
  "openai.gpt-6.1-sol": withDefaultModel(openAiChatV1, "gpt-6.1-sol"),
  "openai.gpt-6.2-sol": withDefaultModel(openAiChatV1, "gpt-6.2-sol"),
  "openai.gpt-6.1-terra": withDefaultModel(openAiChatV1, "gpt-6.1-terra"),
  "openai.gpt-6-luna": withDefaultModel(openAiChatV1, "gpt-6-luna"),
  // GPT-5 family
  "openai.gpt-5.6": withDefaultModel(openAiChatV1, "gpt-5.6-sol"),
  "openai.gpt-5.6-terra": withDefaultModel(openAiChatV1, "gpt-5.6-terra"),
  "openai.gpt-5.6-luna": withDefaultModel(openAiChatV1, "gpt-5.6-luna"),
  "openai.gpt-5.5": withDefaultModel(openAiChatV1, "gpt-5.5"),
  "openai.gpt-5.4": withDefaultModel(openAiChatV1, "gpt-5.4"),
  "openai.gpt-5.4-mini": withDefaultModel(openAiChatV1, "gpt-5.4-mini"),
  "openai.gpt-5.2": withDefaultModel(openAiChatV1, "gpt-5.2"),
  // Deprecated
  // NOTE: the GPT-4.1 and GPT-4o families shut down 2027-01-14. OpenAI names
  // gpt-6-luna as the replacement for all four.
  ...deprecateShorthand("openai.gpt-4.1", {
    config: withDefaultModel(openAiChatV1, "gpt-4.1"),
    message:
      'Model "openai.gpt-4.1" is deprecated and will shut down on 2027-01-14. Migrate to "openai.gpt-6-luna".',
  }),
  ...deprecateShorthand("openai.gpt-4.1-mini", {
    config: withDefaultModel(openAiChatV1, "gpt-4.1-mini"),
    message:
      'Model "openai.gpt-4.1-mini" is deprecated and will shut down on 2027-01-14. Migrate to "openai.gpt-6-luna".',
  }),
  ...deprecateShorthand("openai.gpt-4o", {
    config: withDefaultModel(openAiChatV1, "gpt-4o"),
    message:
      'Model "openai.gpt-4o" is deprecated and will shut down on 2027-01-14. Migrate to "openai.gpt-6-luna".',
  }),
  ...deprecateShorthand("openai.gpt-4o-mini", {
    config: withDefaultModel(openAiChatV1, "gpt-4o-mini"),
    message:
      'Model "openai.gpt-4o-mini" is deprecated and will shut down on 2027-01-14. Migrate to "openai.gpt-6-luna".',
  }),
  // NOTE: openai.gpt-4.1-nano and openai.gpt-4 were removed after OpenAI shut
  // down gpt-4.1-nano and gpt-4 (gpt-4-0613) on 2026-10-23. Use
  // openai.gpt-6-luna, or useLlm("openai.chat.v1", { model }) for any model.
  // NOTE: gpt-5-mini / gpt-5-nano / o3 resolve to undated aliases whose only
  // shipped snapshots (gpt-5-mini-2025-08-07, gpt-5-nano-2025-08-07,
  // o3-2025-04-16) shut down 2026-12-11. OpenAI's announcement lists the dated
  // snapshots rather than the aliases, so these still resolve and call as
  // before — the warning is notice, not a removal.
  ...deprecateShorthand("openai.gpt-5-mini", {
    config: withDefaultModel(openAiChatV1, "gpt-5-mini"),
    message:
      'Model "openai.gpt-5-mini" is deprecated and will shut down on 2026-12-11. Migrate to "openai.gpt-5.6-terra".',
  }),
  ...deprecateShorthand("openai.gpt-5-nano", {
    config: withDefaultModel(openAiChatV1, "gpt-5-nano"),
    message:
      'Model "openai.gpt-5-nano" is deprecated and will shut down on 2026-12-11. Migrate to "openai.gpt-5.6-luna".',
  }),
  ...deprecateShorthand("openai.o3", {
    config: withDefaultModel(openAiChatV1, "o3"),
    message:
      'Model "openai.o3" is deprecated and will shut down on 2026-12-11. Migrate to "openai.gpt-5.6".',
  }),
  ...deprecateShorthand("openai.o4-mini", {
    config: withDefaultModel(openAiChatV1, "o4-mini"),
    message:
      'Shorthand "openai.o4-mini" is deprecated and may be removed in a future release.',
  }),
};
