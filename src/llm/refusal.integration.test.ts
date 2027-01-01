// Keys are read from env when configs are imported; give the
// key-requiring providers a dummy key so calls reach the mocked request.
jest.mock("@/utils/modules/getEnvironmentVariable", () => ({
  getEnvironmentVariable: (name: string) =>
    /_API_KEY$/.test(name) ? "test-key" : undefined,
}));

import {
  createChatPrompt,
  createCustomParser,
  createLlmExecutor,
  createParser,
  useLlm,
} from "@/index";
import { apiRequest } from "@/utils/modules/request";

jest.mock("@/utils/modules/request", () => ({ apiRequest: jest.fn() }));
const request = jest.mocked(apiRequest);

const refusal = "I can't help with that.";

beforeEach(() => {
  request.mockReset();
  request.mockResolvedValue({
    data: {
      id: "response",
      model: "test-model",
      created: 1,
      choices: [
        {
          message: { role: "assistant", content: null, refusal },
          finish_reason: "stop",
        },
      ],
      usage: { prompt_tokens: 1, completion_tokens: 1, total_tokens: 2 },
    },
    headers: {},
  });
});

it("gives a custom parser the refusal text", async () => {
  const executor = createLlmExecutor({
    llm: useLlm("openai.chat.v1", { model: "test-model" }),
    prompt: createChatPrompt("Hi"),
    parser: createCustomParser("completeText", (text, context) => {
      const refused: string | undefined =
        context.execution.handlerOutput?.getResult().refusal;
      if (refused) {
        throw new Error(`Refused: ${refused}`);
      }
      return text;
    }),
  });
  await expect(executor.execute({})).rejects.toThrow(`Refused: ${refusal}`);
});

it("gives executor hooks the refusal and leaves the parser output unchanged", async () => {
  let observed: string | undefined;
  const executor = createLlmExecutor(
    {
      llm: useLlm("openai.chat.v1", { model: "test-model" }),
      prompt: createChatPrompt("Hi"),
      parser: createParser("string"),
    },
    {
      hooks: {
        onSuccess: (execution) => {
          observed = execution.handlerOutput?.getResult().refusal;
        },
      },
    }
  );
  expect(await executor.execute({})).toBe("");
  expect(observed).toBe(refusal);
});
