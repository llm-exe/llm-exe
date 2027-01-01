import { parseToolArguments } from "./parseToolArguments";
import { LlmExeError } from "@/errors";
import { OpenAiResponse } from "@/interfaces";
import { OutputDeepSeekChat } from "../deepseek";
import { OutputOpenAIChat } from "../openai";
import { OutputXAIChat } from "../xai";

function response(...inputs: string[]): OpenAiResponse {
  return {
    id: "test",
    object: "chat.completion",
    created: 1,
    model: "test",
    service_tier: "default",
    usage: {
      prompt_tokens: 1,
      completion_tokens: 1,
      total_tokens: 2,
      completion_tokens_details: {
        reasoning_tokens: 0,
        audio_tokens: 0,
        accepted_prediction_tokens: 0,
        rejected_prediction_tokens: 0,
      },
    },
    choices: inputs.map((args) => ({
      finish_reason: "tool_calls",
      reasoning_effort: "low",
      message: {
        role: "assistant",
        content: null,
        refusal: null,
        annotations: [],
        tool_calls: [
          {
            id: "call1",
            type: "function",
            function: { name: "refund", arguments: args },
          },
        ],
      },
    })),
  };
}

describe.each([OutputOpenAIChat, OutputXAIChat, OutputDeepSeekChat])(
  "%p tool arguments",
  (normalize) => {
    it("rejects truncated arguments instead of running with defaults", () => {
      const run = () => normalize(response('{"order":"A1","amo'));
      expect(run).toThrow(LlmExeError);
      expect(run).toThrow(
        expect.objectContaining({ code: "llm.invalid_response_shape" })
      );
    });

    it("also rejects malformed arguments in an alternative choice", () => {
      expect(() => normalize(response("{}", "bad JSON"))).toThrow(LlmExeError);
    });

    it("preserves empty arguments and parsed objects", () => {
      const result = normalize(response("", "{}", '{"order":"A1"}'));
      expect(result.content[0]).toMatchObject({ input: {} });
      expect(result.options[0][0]).toMatchObject({ input: {} });
      expect(result.options[1][0]).toMatchObject({ input: { order: "A1" } });
    });

    // Some models send this for a tool without parameters:
    // https://github.com/vllm-project/vllm/issues/43851
    it('reads "null" as no arguments', () => {
      expect(normalize(response("null")).content[0]).toMatchObject({ input: {} });
    });
  }
);

it("keeps decoded objects and fenced JSON supported by compatible providers", () => {
  const input = { items: [1, 2] };
  expect(parseToolArguments(input)).toEqual(input);
  expect(parseToolArguments("```json\n{\"items\":[1,2]}\n```")).toEqual(input);
});

it.each(["[]", "false", "3", '"value"'])(
  "rejects non-object arguments %s",
  (input) => {
    expect(() => parseToolArguments(input)).toThrow(LlmExeError);
  }
);
