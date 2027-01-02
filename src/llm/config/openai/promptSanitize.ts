import { IChatMessages } from "@/types";
import { openaiPromptMessageCallback } from "./promptSanitizeMessageCallback";

/**
 * Merge consecutive tool call messages into one. Calls made together are
 * stored as one message each, but the API rejects a request unless all of
 * them share a single assistant message, with their results right after it.
 */
function mergeParallelToolCalls(
  messages: Record<string, any>[]
): Record<string, any>[] {
  const merged: Record<string, any>[] = [];

  for (const message of messages) {
    const previous = merged[merged.length - 1];

    if (message.tool_calls && previous?.tool_calls) {
      merged[merged.length - 1] = {
        ...previous,
        tool_calls: [...previous.tool_calls, ...message.tool_calls],
      };
    } else {
      merged.push(message);
    }
  }

  return merged;
}

export function openaiPromptSanitize(
  _messages: IChatMessages | string,
  _inputBodyObj: Record<string, any>,
  _outputObj: Record<string, any>
) {
  if (typeof _messages === "string") {
    return [{ role: "user", content: _messages }];
  }

  return mergeParallelToolCalls(_messages.map(openaiPromptMessageCallback));
}
