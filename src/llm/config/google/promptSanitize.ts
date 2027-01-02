import { IChatMessages } from "@/types";
import { googleGeminiPromptMessageCallback } from "./promptSanitizeMessageCallback";
import { LlmExeError } from "@/errors";

/**
 * Merge consecutive messages with the same role by combining their parts arrays.
 * This handles parallel tool calls (multiple model functionCall parts) and
 * parallel tool results (multiple user functionResponse parts) which Gemini
 * requires to be a single message with combined parts.
 */
function mergeConsecutiveSameRole(
  messages: Record<string, any>[]
): Record<string, any>[] {
  if (messages.length <= 1) return messages;

  const merged: Record<string, any>[] = [messages[0]];

  for (let i = 1; i < messages.length; i++) {
    const prev = merged[merged.length - 1];
    const curr = messages[i];

    if (
      curr.role === prev.role &&
      Array.isArray(prev.parts) &&
      Array.isArray(curr.parts)
    ) {
      prev.parts = [...prev.parts, ...curr.parts];
    } else {
      merged.push(curr);
    }
  }

  return merged;
}

/**
 * Gemini rejects a request when the first function call of a step has no
 * thought signature. Google documents this value for calls that never had one,
 * such as history written by hand or saved from another provider.
 * https://aistudio.google.com/docs/thought-signatures?generate-content=true
 */
const PLACEHOLDER_THOUGHT_SIGNATURE = "skip_thought_signature_validator";

function signFirstFunctionCall(
  message: Record<string, any>
): Record<string, any> {
  const firstCall = message.parts.find((part: any) => part.functionCall);
  if (!firstCall || firstCall.thoughtSignature) return message;

  return {
    ...message,
    parts: message.parts.map((part: any) =>
      part === firstCall
        ? { ...part, thoughtSignature: PLACEHOLDER_THOUGHT_SIGNATURE }
        : part
    ),
  };
}

export function googleGeminiPromptSanitize(
  _messages: string | IChatMessages,
  _inputBodyObj: Record<string, any>,
  _outputObj: Record<string, any>
) {
  /**
   * If _messages is a string, return it as is.
   */
  if (typeof _messages === "string") {
    return [{ role: "user", parts: [{ text: _messages }] }];
  }
  if (Array.isArray(_messages)) {
    if (_messages.length === 0) {
      throw new LlmExeError("Empty messages array", {
        code: "prompt.invalid_messages",
        context: {
          operation: "googleGeminiPromptSanitize",
          provider: "google",
          received: "empty array",
          expected: "a non-empty messages array",
          resolution: "Pass at least one message to the prompt.",
        },
      });
    }

    if (_messages.length === 1 && _messages[0].role === "system") {
      // if there is only one message and it is a system message, treat it as a user message
      return [{ role: "user", parts: [{ text: _messages[0].content }] }];
    }

    if (_messages.every((message) => message.role === "system")) {
      // Keep the first system message as the system instruction and send the
      // rest as user content, so Gemini always has something to answer (the
      // same split the Anthropic sanitizer uses for multiple system messages).
      const [firstSystemMessage, ...remainingSystemMessages] = _messages;
      _outputObj.system_instruction = {
        parts: [{ text: firstSystemMessage.content }],
      };
      const result = remainingSystemMessages.map((message) =>
        googleGeminiPromptMessageCallback({ ...message, role: "user" })
      );
      return mergeConsecutiveSameRole(result).map(signFirstFunctionCall);
    }

    const hasSystemInstruction = _messages.some(
      (message) => message.role === "system"
    );

    // if there are system messages, we need to handle them differently
    if (hasSystemInstruction) {
      // remove system messages from the array
      const theSystemInstructions = _messages.filter(
        (message) => message.role === "system"
      );
      const withoutSystemInstructions = _messages.filter(
        (message) => message.role !== "system"
      );

      // add the system instructions from the messages on request.system_instruction
      _outputObj.system_instruction = {
        parts: theSystemInstructions.map((message) => ({
          text: message.content,
        })),
      };

      const result = withoutSystemInstructions.map(
        googleGeminiPromptMessageCallback
      );
      return mergeConsecutiveSameRole(result).map(signFirstFunctionCall);
    }

    const result = _messages.map(googleGeminiPromptMessageCallback);
    return mergeConsecutiveSameRole(result).map(signFirstFunctionCall);
  }

  throw new LlmExeError("Invalid messages format", {
    code: "prompt.invalid_messages",
    context: {
      operation: "googleGeminiPromptSanitize",
      provider: "google",
      received: typeof _messages,
      expected: "string or messages array",
      resolution: "Pass a string or an array of chat messages.",
    },
  });
}
