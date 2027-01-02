import { createLlmExecutor, createLlmFunctionExecutor } from "@/executor";
import { isLlmExeError } from "@/errors";
import { useLlm } from "@/llm";
import { createCustomParser, createParser } from "@/parser";
import { createChatPrompt } from "@/prompt";

/**
 * Issue #1077: a plain LLM executor accepts `functions`, but a response that
 * was only a tool call used to resolve to "" and the call was lost.
 */
describe("llm-exe:executor unhandled tool calls", () => {
  const originalFetch = globalThis.fetch;
  let message: Record<string, unknown>;

  const toolCall = {
    id: "call_1",
    type: "function",
    function: { name: "get_weather", arguments: '{"city":"Paris"}' },
  };
  const options = {
    functions: [
      {
        name: "get_weather",
        description: "Get the weather for a city",
        parameters: {
          type: "object",
          properties: { city: { type: "string" } },
        },
      },
    ],
  };

  const prompt = createChatPrompt("What is the weather?");
  const llm = useLlm("openai.chat.v1", {
    model: "gpt-4o-mini",
    openAiApiKey: "sk-test",
  });

  beforeEach(() => {
    message = { role: "assistant", content: null, tool_calls: [toolCall] };
    globalThis.fetch = (async () =>
      new Response(
        JSON.stringify({
          id: "chatcmpl-1",
          model: "gpt-4o-mini",
          created: 1,
          choices: [{ index: 0, message, finish_reason: "tool_calls" }],
          usage: { prompt_tokens: 1, completion_tokens: 2, total_tokens: 3 },
        }),
        { status: 200, headers: { "content-type": "application/json" } }
      )) as typeof fetch;
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
  });

  it("throws an error pointing to createLlmFunctionExecutor", async () => {
    const executor = createLlmExecutor({ name: "weather", llm, prompt });

    const error = await executor.execute({}, options).catch((e) => e);

    expect(isLlmExeError(error, "parser.parse_failed")).toBe(true);
    expect(error.message).toContain("createLlmFunctionExecutor");
    expect(error.message).toContain("get_weather");
    expect(error.context).toMatchObject({
      parser: "string",
      reason: "unhandled_tool_call",
      functionName: "get_weather",
      stopReason: "tool_calls",
      usage: { input_tokens: 1, output_tokens: 2, total_tokens: 3 },
    });
  });

  it("reports the tool call instead of a generic json parse failure", async () => {
    const executor = createLlmExecutor({
      llm,
      prompt,
      parser: createParser("json"),
    });

    await expect(executor.execute({}, options)).rejects.toMatchObject({
      code: "parser.parse_failed",
      context: { parser: "json", reason: "unhandled_tool_call" },
    });
  });

  it("fires onError, not onSuccess, and keeps the response on the metadata", async () => {
    const onError = jest.fn();
    const onSuccess = jest.fn();
    const executor = createLlmExecutor(
      { llm, prompt },
      { hooks: { onError, onSuccess } }
    );

    await expect(executor.execute({}, options)).rejects.toThrow();

    expect(onSuccess).not.toHaveBeenCalled();
    expect(onError).toHaveBeenCalledTimes(1);
    expect(
      onError.mock.calls[0][0].handlerOutput.getResult().content[0]
    ).toMatchObject({ type: "function_use", name: "get_weather" });
  });

  it("still returns the text when the response has text and a tool call", async () => {
    message.content = "Let me check.";
    const executor = createLlmExecutor({ llm, prompt });

    await expect(executor.execute({}, options)).resolves.toBe("Let me check.");
  });

  it("still returns an empty string when there is no tool call", async () => {
    message = { role: "assistant", content: "" };
    const executor = createLlmExecutor({ llm, prompt });

    await expect(executor.execute({}, options)).resolves.toBe("");
  });

  it("lets a custom parser read the tool call from the execution context", async () => {
    const parser = createCustomParser<string>("tool-name", (_text, context) => {
      const [call] = context.execution.handlerOutput.getResult().content;
      return call.name;
    });
    const executor = createLlmExecutor({ llm, prompt, parser });

    await expect(executor.execute({}, options)).resolves.toBe("get_weather");
  });

  it("does not affect createLlmFunctionExecutor", async () => {
    const executor = createLlmFunctionExecutor({ llm, prompt });

    await expect(executor.execute({}, options)).resolves.toEqual([
      expect.objectContaining({ type: "function_use", name: "get_weather" }),
    ]);
  });
});
