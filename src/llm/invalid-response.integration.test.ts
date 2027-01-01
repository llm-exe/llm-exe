// Keys are read from env when configs are imported; give the
// key-requiring providers a dummy key so calls reach the mocked fetch (#981).
jest.mock("@/utils/modules/getEnvironmentVariable", () => ({
  getEnvironmentVariable: (name: string) =>
    /_API_KEY$/.test(name) ? "test-key" : process.env[name],
}));
jest.mock("@/utils/modules/getAwsAuthorizationHeaders", () => ({
  getAwsAuthorizationHeaders: jest
    .fn()
    .mockResolvedValue({ Authorization: "test" }),
}));

import {
  createChatPrompt,
  createLlmExecutor,
  createParser,
  isLlmExeError,
  useLlm,
} from "@/index";

const originalFetch = global.fetch;
const fetchMock = jest.fn();

beforeEach(() => {
  fetchMock.mockReset();
  global.fetch = fetchMock;
});
afterAll(() => {
  global.fetch = originalFetch;
});

function respondWith(body: string, contentType: string) {
  fetchMock.mockImplementation(
    async () =>
      new Response(body, {
        status: 200,
        headers: { "content-type": contentType },
      })
  );
}

const providers = [
  "openai.chat.v1",
  "anthropic.chat.v1",
  "google.chat.v1",
  "xai.chat.v1",
  "deepseek.chat.v1",
  "amazon:anthropic.chat.v1",
  "amazon:meta.chat.v1",
] as const;

const invalidBodies = [
  ["an HTML page", "<html>Sign in</html>", "text/html"],
  [
    "an error object",
    JSON.stringify({ error: { message: "upstream overloaded", code: 503 } }),
    "application/json",
  ],
  ["an empty object", "{}", "application/json"],
  ["an empty text body", "", "text/plain"],
] as const;

function createTestExecutor(
  provider: (typeof providers)[number],
  numOfAttempts = 1
) {
  const hooks = {
    onSuccess: jest.fn(),
    onError: jest.fn(),
    onComplete: jest.fn(),
  };
  const executor = createLlmExecutor(
    {
      llm: useLlm(provider, {
        model: "test-model",
        numOfAttempts,
        maxDelay: 0,
        ...(provider.startsWith("amazon:") ? { awsRegion: "us-east-1" } : {}),
      } as any),
      prompt: createChatPrompt("Hi"),
      parser: createParser("string"),
    },
    { hooks }
  );
  return { executor, hooks };
}

// Regression coverage for #1072.
describe("HTTP 200 with a body that is not a completion", () => {
  describe.each(providers)("%s", (provider) => {
    it.each(invalidBodies)(
      "rejects %s and fires onError instead of onSuccess",
      async (_name, body, contentType) => {
        respondWith(body, contentType);
        const { executor, hooks } = createTestExecutor(provider);

        await expect(executor.execute({})).rejects.toMatchObject({
          code: "llm.invalid_response_shape",
          context: { provider: provider.replace(/\.v1$/, "") },
        });
        expect(hooks.onSuccess).not.toHaveBeenCalled();
        expect(hooks.onError).toHaveBeenCalledTimes(1);
        expect(hooks.onComplete).toHaveBeenCalledTimes(1);
      }
    );
  });

  it("recovers when a retry returns a valid completion", async () => {
    respondWith(
      JSON.stringify({
        choices: [{ message: { content: "Hello" }, finish_reason: "stop" }],
      }),
      "application/json"
    );
    fetchMock.mockImplementationOnce(
      async () => new Response("<html></html>", { status: 200 })
    );
    const { executor, hooks } = createTestExecutor("openai.chat.v1", 2);

    await expect(executor.execute({})).resolves.toBe("Hello");
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(hooks.onSuccess).toHaveBeenCalledTimes(1);
  });
});

it.each([
  ["openai.chat.v1", { choices: [{ message: { content: "" } }] }],
  ["openai.chat.v1", { choices: [{ message: { content: null } }] }],
  ["xai.chat.v1", { choices: [{ message: { content: "" } }] }],
  ["deepseek.chat.v1", { choices: [{ message: { content: "" } }] }],
  ["anthropic.chat.v1", { content: [], stop_reason: "end_turn" }],
  ["google.chat.v1", { candidates: [{ finishReason: "STOP" }] }],
  ["amazon:meta.chat.v1", { generation: "", stop_reason: "stop" }],
] as const)(
  "%s still resolves a well-formed empty completion: %j",
  async (provider, body) => {
    respondWith(JSON.stringify(body), "application/json");
    const { executor, hooks } = createTestExecutor(provider);

    await expect(executor.execute({})).resolves.toBe("");
    expect(hooks.onSuccess).toHaveBeenCalledTimes(1);
  }
);

describe("ollama.chat.v1 responses", () => {
  const ollamaLine = JSON.stringify({
    model: "test-model",
    message: { role: "assistant", content: "Hello" },
    done: true,
  });

  function callOllama() {
    return useLlm("ollama.chat.v1", {
      model: "test-model",
      numOfAttempts: 1,
    }).call("Hi");
  }

  it.each([
    ["an HTML page", "<html>Sign in</html>", "text/html"],
    ["an empty text body", "", "text/plain"],
    ["an NDJSON error line", '{"error":"overloaded"}', "application/x-ndjson"],
  ])("rejects %s with a typed error", async (_name, body, contentType) => {
    respondWith(body, contentType);

    await expect(callOllama()).rejects.toMatchObject({
      code: "llm.invalid_jsonl_response",
    });
  });

  it("reads a completion sent as application/x-ndjson", async () => {
    respondWith(ollamaLine, "application/x-ndjson");

    expect((await callOllama()).getResultText()).toBe("Hello");
  });

  // Bug (#1076): apiRequest parses application/json bodies, but the Ollama
  // transform expects the raw JSONL text, so it throws a raw TypeError
  // ("jsonl.trim is not a function"). Change to `it` once fixed.
  it.failing(
    "reads a single-object completion sent as application/json",
    async () => {
      respondWith(ollamaLine, "application/json; charset=utf-8");

      expect((await callOllama()).getResultText()).toBe("Hello");
    }
  );

  it.failing("rejects an application/json error body with a typed error", async () => {
    respondWith('{"error":"overloaded"}', "application/json");

    const error = await callOllama().catch((e: unknown) => e);
    expect(isLlmExeError(error)).toBe(true);
  });
});
