import { get } from "@/utils/modules/get";
import { safeRequestUrl } from "@/utils/modules/redactSecrets";
import { apiRequest } from "@/utils/modules/request";
import { replaceTemplateStringSimple } from "@/utils/modules/replaceTemplateStringSimple";
import { mapBody } from "@/llm/_utils.mapBody";
import { parseHeaders } from "@/llm/_utils.parseHeaders";
import {
  LlmExeError,
  isLlmExeError,
  statusToLlmProviderCode,
} from "@/errors";

import {
  Config,
  GenericFunctionCall,
  GenericLLm,
  IChatMessages,
  LlmProvider,
  LlmProviderKey,
  LlmExecutorWithFunctionsOptions,
} from "@/types";

import { OutputDefault } from "./output/default";
import { BaseLlmOutput } from "./output/base";
import { mapOptions } from "./_utils.mapOptions";

export async function useLlm_call(
  state: GenericLLm & { provider: LlmProvider; key: LlmProviderKey },
  messages: string | IChatMessages,
  _options: LlmExecutorWithFunctionsOptions<GenericFunctionCall> | undefined,
  config: Config<any>,
  signal?: AbortSignal,
) {
  // Fail fast on a missing API key instead of a provider 401 after a network
  // round trip (#981). Only configs that declare `apiKey` are checked.
  if (config.apiKey) {
    const { option, env } = config.apiKey;
    const value: unknown = get(state, option);
    if (typeof value !== "string" || value.trim() === "") {
      const message = env
        ? `${env} is not set (or pass ${option})`
        : `${option} is not set`;
      throw new LlmExeError(message, {
        code: "configuration.missing_option",
        context: {
          operation: "useLlm_call",
          provider: config.provider,
          key: config.key,
          option,
          resolution: env
            ? `Set the ${env} environment variable or pass "${option}" in the useLlm options.`
            : `Pass "${option}" in the useLlm options.`,
        },
      });
    }
  }

  const transformBody = mapBody(
    config.mapBody,
    Object.assign({}, state, {
      prompt: messages,
    })
  );

  const applyOptions = mapOptions(
    transformBody,
    _options,
    config,
    state.model,
    state.extraBody,
  );

  // Merge raw provider fields last, before serialization and AWS signing.
  // This is intentionally shallow: an explicit nested object replaces its mapping.
  const body = JSON.stringify({ ...applyOptions, ...state.extraBody });

  // Encode the model id in the endpoint path: a Bedrock ARN model id contains
  // ":" and "/", which otherwise break the request path (see issue #722).
  const url = replaceTemplateStringSimple(config.endpoint, state, {
    encodeKeys: ["model"],
  });

  const headers = await parseHeaders(config, state, {
    url,
    headers: {},
    body: body,
  });

  const { transformResponse = OutputDefault } = config;

  if (config.provider === "openai.chat-mock") {
    const content = "mockResponse" in state ? state.mockResponse : undefined;
    const mockResponse = {
      id: "0123-45-6789",
      model: "model",
      created: new Date().getTime(),
      usage: { completion_tokens: 0, prompt_tokens: 0, total_tokens: 0 },
      choices: [
        {
          message: {
            role: "assistant",
            content:
              typeof content === "string"
                ? content
                : `Hello world from LLM! The input was ${JSON.stringify(messages)}`,
          },
        },
      ],
    };
    return BaseLlmOutput(transformResponse(mockResponse, config, {}));
  }

  try {
    const response = await apiRequest(url, {
      method: config.method,
      body: body,
      headers: headers,
      ...(signal ? { signal } : {}),
    });
    // A JSON null is readable by apiRequest but is not an LLM completion.
    if (response.data === null) {
      throw new LlmExeError(
        "The provider returned null. Check that the endpoint returns a completion.",
        {
          code: "llm.invalid_response_shape",
          context: {
            operation: "useLlm_call",
            provider: state.provider,
            model: state.model,
            url: safeRequestUrl(url),
            received: null,
          },
        }
      );
    }
    return BaseLlmOutput(
      transformResponse(response.data, config, response.headers)
    );
  } catch (e) {
    // apiRequest stays generic and throws request.http_error. Re-throw as the
    // matching llm.provider_* code so consumers can branch on err.code.
    // Anything else (including transformResponse errors) passes through.
    if (!isLlmExeError(e, "request.http_error")) throw e;
    const ctx = (e.context ?? {}) as Record<string, unknown>;
    const status = typeof ctx.status === "number" ? ctx.status : undefined;
    const code = status
      ? statusToLlmProviderCode(status)
      : "llm.provider_http_error";
    throw new LlmExeError(e.message, {
      code,
      context: {
        ...ctx,
        operation: "useLlm_call",
        provider: state.provider,
        model: state.model,
      },
      cause: e,
    });
  }
}
