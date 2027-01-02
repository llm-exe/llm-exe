import { useLlm } from "./llm";
import { apiRequest } from "@/utils/modules/request";

function call() {
  return useLlm("openai.chat.v1", {
    model: "test",
    openAiApiKey: "test-key",
    numOfAttempts: 2,
    maxDelay: 1,
  }).call("hello");
}

afterEach(() => {
  jest.restoreAllMocks();
});

it.each([
  ["application/json", new SyntaxError("truncated JSON")],
  ["text/plain", new TypeError("terminated")],
] as const)(
  "wraps a failed %s body read and keeps the cause",
  async (type, cause) => {
    const fetch = jest.spyOn(global, "fetch").mockImplementation(async () => {
      const response = new Response("", { headers: { "Content-Type": type } });
      jest
        .spyOn(response, type === "text/plain" ? "text" : "json")
        .mockRejectedValue(cause);
      return response;
    });

    await expect(
      apiRequest("https://example.org/?key=private"),
    ).rejects.toMatchObject({
      code: "request.http_error",
      cause,
      context: { status: 200, url: expect.not.stringContaining("private") },
    });
    fetch.mockClear();
    await expect(call()).rejects.toMatchObject({
      code: "llm.provider_http_error",
      context: { provider: "openai.chat", model: "test", status: 200 },
      cause: { code: "request.http_error", cause },
    });
    expect(fetch).toHaveBeenCalledTimes(2);
  },
);

it("retries a null completion and reports the provider instead of a TypeError", async () => {
  const fetch = jest
    .spyOn(global, "fetch")
    .mockImplementation(
      async () =>
        new Response("null", {
          headers: { "Content-Type": "application/json" },
        }),
    );
  await expect(call()).rejects.toMatchObject({
    code: "llm.invalid_response_shape",
    context: { provider: "openai.chat", model: "test" },
  });
  expect(fetch).toHaveBeenCalledTimes(2);
});
