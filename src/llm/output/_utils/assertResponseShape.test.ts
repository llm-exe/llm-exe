import { LlmExeError } from "@/errors";
import { assertResponseShape } from "./assertResponseShape";

const info = {
  operation: "OutputTest",
  provider: "openai.chat",
  expected: "a non-empty choices array",
};

function getError(response: unknown, reason?: string): LlmExeError<any> {
  try {
    assertResponseShape(false, response, { ...info, reason });
  } catch (e) {
    return e as LlmExeError<any>;
  }
  throw new Error("expected assertResponseShape to throw");
}

describe("assertResponseShape", () => {
  it("does nothing when the shape is valid", () => {
    expect(() => assertResponseShape(true, {}, info)).not.toThrow();
  });

  it("throws llm.invalid_response_shape with context", () => {
    const error = getError({
      error: { message: "upstream overloaded", code: 503 },
    });
    expect(error).toBeInstanceOf(LlmExeError);
    expect(error.code).toBe("llm.invalid_response_shape");
    expect(error.message).toBe(
      "Invalid response from openai.chat: expected a non-empty choices array. upstream overloaded"
    );
    expect(error.context).toMatchObject({
      ...info,
      received: ["error"],
      responseExcerpt:
        '{"error":{"message":"upstream overloaded","code":503}}',
    });
  });

  it.each([
    ["<html></html>", "string", "<html></html>"],
    ["", "string", undefined],
    [null, "null", undefined],
    [undefined, "undefined", undefined],
    [[], "array", "[]"],
    [{}, [], "{}"],
  ])("describes a %j body", (response, received, excerpt) => {
    const { context } = getError(response);
    expect(context?.received).toEqual(received);
    if (excerpt) expect(context?.responseExcerpt).toBe(excerpt);
  });

  it("prefers an explicit reason over the body's error message", () => {
    const error = getError({ error: { message: "other" } }, "Prompt was blocked");
    expect(error.message).toContain(". Prompt was blocked");
    expect(error.message).not.toContain("other");
  });

  it("truncates long bodies", () => {
    const { context } = getError("x".repeat(5000));
    expect(context?.responseExcerpt.length).toBeLessThan(600);
  });

  it("redacts credentials echoed in the body", () => {
    const secret = "sk-abcdefghijklmnopqrstuvwxyz123456";
    const error = getError({
      error: { message: `Bad key: Bearer ${secret}` },
      api_key: secret,
    });
    expect(error.message).not.toContain(secret);
    expect(JSON.stringify(error.context)).not.toContain(secret);
  });
});
