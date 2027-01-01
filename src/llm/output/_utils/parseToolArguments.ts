import { LlmExeError } from "@/errors";
import { helpJsonMarkup } from "@/utils/modules/json";

function isArgumentObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function parseToolArguments(value: unknown): Record<string, unknown> {
  if (value == null || (typeof value === "string" && !value.trim())) return {};
  if (isArgumentObject(value)) return value;

  if (typeof value === "string") {
    try {
      const parsed: unknown = JSON.parse(helpJsonMarkup(value.trim()));
      if (parsed === null) return {};
      if (isArgumentObject(parsed)) return parsed;
    } catch {
      // Do not expose tool arguments in a JSON parser's error message.
    }
  }

  throw new LlmExeError(
    "Invalid tool arguments. Expected a JSON object. Check for a truncated response before retrying.",
    {
      code: "llm.invalid_response_shape",
      context: { operation: "parseToolArguments", expected: "JSON object" },
    }
  );
}
