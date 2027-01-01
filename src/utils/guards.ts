import {
  OutputResult,
  OutputResultContent,
  OutputResultsFunction,
  OutputResultsText,
  IChatMessage,
  IChatUserMessage,
  IChatAssistantMessage,
  IChatSystemMessage,
} from "@/interfaces";

export function isOutputResult(obj: any): obj is OutputResult {
  return !!(
    obj &&
    typeof obj === "object" &&
    "id" in obj &&
    "stopReason" in obj &&
    "content" in obj &&
    Array.isArray(obj.content)
  );
}

export function isOutputResultContentText(obj: any): obj is OutputResultsText {
  return !!(
    obj &&
    typeof obj === "object" &&
    "text" in obj &&
    "type" in obj &&
    obj.type === "text" &&
    typeof obj.text === "string"
  );
}

/**
 * Does a llm response have a tool/function call?
 */
export function isFunctionCall(result: any): result is OutputResultsFunction {
  return !!(
    result &&
    typeof result === "object" &&
    "functionId" in result &&
    "type" in result &&
    result.type === "function_use"
  );
}
export function isToolCall(result: any): result is OutputResultsFunction {
  return isFunctionCall(result);
}

/**
 * Does the response contain at least one tool/function call?
 *
 * Narrows an executor result to `OutputResultContent[]`. The array may also hold
 * text items, so check each item with `isFunctionCall`.
 *
 * Input already typed as `OutputResultContent[]` has nothing to narrow, so that
 * overload returns `boolean`. A predicate would make the `else` branch `never`,
 * even though a text-only array lands there.
 */
export function hasFunctionCall(
  results: readonly OutputResultContent[] | null | undefined
): boolean;
export function hasFunctionCall(
  results: unknown
): results is OutputResultContent[];
export function hasFunctionCall(results: unknown): boolean {
  return Array.isArray(results) && results.some(isToolCall);
}

/** Alias of `hasFunctionCall`. */
export const hasToolCall: typeof hasFunctionCall = hasFunctionCall;

// Chat message type guards
export function isUserMessage(
  message: IChatMessage
): message is IChatUserMessage {
  return message.role === "user";
}

export function isAssistantMessage(
  message: IChatMessage
): message is IChatAssistantMessage {
  return message.role === "assistant" || message.role === "model";
}

export function isSystemMessage(
  message: IChatMessage
): message is IChatSystemMessage {
  return message.role === "system";
}
