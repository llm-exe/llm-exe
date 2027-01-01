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

import { createEmbedding, isLlmExeError } from "@/index";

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

const embeddings = {
  openai: () =>
    createEmbedding("openai.embedding.v1", {
      model: "text-embedding-3-small",
      numOfAttempts: 1,
    }),
  titan: () =>
    createEmbedding("amazon.embedding.v1", {
      model: "amazon.titan-embed-text-v2:0",
      awsRegion: "us-east-1",
      numOfAttempts: 1,
    }),
  cohere: () =>
    createEmbedding("amazon:cohere.embedding.v1", {
      model: "cohere.embed-english-v3",
      awsRegion: "us-east-1",
      numOfAttempts: 1,
    }),
};
type Provider = keyof typeof embeddings;

const invalidBodies: [name: string, body: string, contentType: string][] = [
  ["an HTML page", "<html>Sign in</html>", "text/html"],
  [
    "an error object",
    JSON.stringify({ error: { message: "upstream overloaded", code: 503 } }),
    "application/json",
  ],
  ["an empty object", "{}", "application/json"],
  ["an empty text body", "", "text/plain"],
  ["a null body", "null", "application/json"],
];

async function callAndCatch(provider: Provider): Promise<unknown> {
  return embeddings[provider]()
    .call("Hi")
    .then(
      () => undefined,
      (error: unknown) => error
    );
}

describe("embeddings: HTTP 200 with a body that is not an embedding", () => {
  describe.each(["openai", "titan", "cohere"] as const)("%s", (provider) => {
    it.each(invalidBodies)(
      "rejects %s with a typed error",
      async (_name, body, contentType) => {
        respondWith(body, contentType);

        const error = await callAndCatch(provider);

        expect(isLlmExeError(error, "embedding.invalid_response_shape")).toBe(
          true
        );
      }
    );
  });

  it.each<[Provider, string, object]>([
    ["openai", "an empty data array", { data: [] }],
    ["cohere", "an empty v3 list", { embeddings: [] }],
    ["cohere", "an empty v4 list", { embeddings: { float: [] } }],
    ["cohere", "a list that holds null", { embeddings: [null] }],
  ])("%s rejects %s", async (provider, _name, body) => {
    respondWith(JSON.stringify(body), "application/json");

    const error = await callAndCatch(provider);

    expect(isLlmExeError(error, "embedding.invalid_response_shape")).toBe(true);
  });
});

it.each<[Provider, object]>([
  ["openai", { data: [{ embedding: [0.1, 0.2] }], model: "m" }],
  ["titan", { embedding: [0.1, 0.2], inputTextTokenCount: 1 }],
  ["cohere", { embeddings: [[0.1, 0.2]] }],
])("%s resolves a valid embedding response", async (provider, body) => {
  respondWith(JSON.stringify(body), "application/json");

  const result = await embeddings[provider]().call("Hi");

  expect(result.getEmbedding()).toEqual([0.1, 0.2]);
});
