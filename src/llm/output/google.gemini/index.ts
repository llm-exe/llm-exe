import { Config, GoogleGeminiResponse, OutputUsage } from "@/types";
import { assertResponseShape } from "../_utils/assertResponseShape";
import { formatOptions } from "../_util";
import { formatResult } from "./formatResult";

export function OutputGoogleGeminiChat(
  result: GoogleGeminiResponse,
  _config?: Config<any>
) {
  // Gemini answers a blocked prompt with promptFeedback and no candidates.
  const blockReason = result?.promptFeedback?.blockReason;
  assertResponseShape(
    Array.isArray(result?.candidates) && result.candidates.length > 0,
    result,
    {
      operation: "OutputGoogleGeminiChat",
      provider: _config?.provider ?? "google.chat",
      expected: "a non-empty candidates array",
      reason: blockReason ? `Prompt was blocked: ${blockReason}` : undefined,
    }
  );

  const id = result.responseId;
  const name =
    result.modelVersion || _config?.options.model?.default || "gemini";
  const created = new Date().getTime();

  const [_content, ..._options] = result.candidates;
  const stopReason = _content?.finishReason?.toLowerCase();
  const content = formatResult(_content, id);
  const options = formatOptions(_options, formatResult);

  const cacheRead = result?.usageMetadata?.cachedContentTokenCount;
  const usage: OutputUsage = {
    output_tokens: result?.usageMetadata?.candidatesTokenCount,
    input_tokens: result?.usageMetadata?.promptTokenCount,
    total_tokens: result?.usageMetadata?.totalTokenCount,
    ...(cacheRead != null ? { cache_read_input_tokens: cacheRead } : {}),
  };

  return {
    id,
    name,
    created,
    usage,
    stopReason,
    content,
    options,
  };
}
