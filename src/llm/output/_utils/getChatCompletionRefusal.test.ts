import { BaseLlmOutput } from "../base";
import { OutputDeepSeekChat } from "../deepseek";
import { OutputOpenAIChat } from "../openai";
import { OutputXAIChat } from "../xai";

const refusal = "I can't help with that.";

function response(...messages: Record<string, unknown>[]): any {
  return {
    id: "1",
    model: "m",
    created: 1,
    usage: { prompt_tokens: 1, completion_tokens: 1, total_tokens: 2 },
    choices: messages.map((message, index) => ({
      index,
      message: { role: "assistant", ...message },
      finish_reason: "stop",
    })),
  };
}

describe.each([OutputOpenAIChat, OutputXAIChat, OutputDeepSeekChat])(
  "%p refusal",
  (normalize) => {
    it("exposes the refusal text and keeps it out of the content", () => {
      const output = BaseLlmOutput(
        normalize(response({ content: null, refusal }))
      );
      expect(output.getResult()).toStrictEqual({
        id: "1",
        name: "m",
        created: 1,
        usage: { input_tokens: 1, output_tokens: 1, total_tokens: 2 },
        stopReason: "stop",
        content: [],
        options: [],
        refusal,
      });
      expect(output.getResultText()).toBe("");
      expect(output.getResultContent()).toEqual([]);
    });

    it.each([
      ["missing", {}],
      ["null", { refusal: null }],
      ["empty", { refusal: "" }],
      ["not a string", { refusal: { reason: "policy" } }],
    ])("adds no field when the refusal is %s", (_case, fields) => {
      const result = normalize(response({ content: "Hello", ...fields }));
      expect(result).not.toHaveProperty("refusal");
      expect(BaseLlmOutput(result).getResult()).not.toHaveProperty("refusal");
    });

    it("adds no field when the choice has no message", () => {
      const result = normalize({
        ...response({}),
        choices: [{ index: 0, finish_reason: "stop" }],
      });
      expect(result).not.toHaveProperty("refusal");
    });

    it("reports the first choice only, like stopReason", () => {
      const first = normalize(
        response({ content: null, refusal }, { content: "Hello" })
      );
      expect(first.refusal).toBe(refusal);
      expect(first.options).toEqual([[{ type: "text", text: "Hello" }]]);

      const alternate = normalize(
        response({ content: "Hello" }, { content: null, refusal })
      );
      expect(alternate).not.toHaveProperty("refusal");
      expect(alternate.options).toEqual([[]]);
    });
  }
);
