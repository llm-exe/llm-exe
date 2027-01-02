import {
  LlmExeError,
  parseProviderErrorGeneric,
  safeProviderErrorBody,
  safeProviderString,
} from "@/errors";

const EXCERPT_MAX_LENGTH = 500;

function describeResponse(response: unknown): string | string[] {
  if (response === null) return "null";
  if (Array.isArray(response)) return "array";
  if (typeof response === "object") return Object.keys(response as object);
  return typeof response;
}

function getExcerpt(response: unknown): string | undefined {
  const safe = safeProviderErrorBody(response);
  return safeProviderString(
    typeof safe === "string" ? safe : JSON.stringify(safe),
    EXCERPT_MAX_LENGTH
  );
}

/**
 * Providers and gateways can answer HTTP 200 with a body that is not a
 * completion or an embedding (an error object, an HTML page, `{}`). Throws
 * instead of letting the output transform normalize that into an empty,
 * successful result.
 *
 * `isValid` should only cover the provider's result container. A
 * well-formed response whose content is empty is legitimate.
 */
export function assertResponseShape(
  isValid: boolean,
  response: unknown,
  info: {
    operation: string;
    provider: string;
    expected: string;
    /** Provider-reported reason for the missing completion, when known. */
    reason?: string;
    /** Defaults to the LLM code. */
    code?: "llm.invalid_response_shape" | "embedding.invalid_response_shape";
  }
): asserts isValid {
  if (isValid) return;

  const detail =
    safeProviderString(info.reason) ??
    parseProviderErrorGeneric({ bodyJson: response }).message;

  const code = info.code ?? "llm.invalid_response_shape";
  const kind =
    code === "embedding.invalid_response_shape" ? "an embedding" : "a completion";

  throw new LlmExeError(
    `Invalid response from ${info.provider}: expected ${info.expected}` +
      (detail ? `. ${detail}` : ""),
    {
      code,
      context: {
        operation: info.operation,
        provider: info.provider,
        expected: info.expected,
        received: describeResponse(response),
        responseExcerpt: getExcerpt(response),
        resolution: `The request succeeded but the body is not ${kind}. Check responseExcerpt, and any proxy or gateway in front of the provider.`,
      },
    }
  );
}
