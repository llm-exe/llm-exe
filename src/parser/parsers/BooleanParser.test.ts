import { BaseParser, BooleanParser } from "@/parser";
import { LlmExeError } from "@/errors";

/**
 * Tests the BooleanParser class
 */
describe("llm-exe:parser/BooleanParser", () => {
  let originalDebugEnv: string | undefined;

  beforeEach(() => {
    originalDebugEnv = process.env.LLM_EXE_DEBUG;
    delete process.env.LLM_EXE_DEBUG;
  });

  afterEach(() => {
    if (originalDebugEnv === undefined) {
      delete process.env.LLM_EXE_DEBUG;
    } else {
      process.env.LLM_EXE_DEBUG = originalDebugEnv;
    }
  });

  it("creates class with expected properties", () => {
    const parser = new BooleanParser();
    expect(parser).toBeInstanceOf(BaseParser);
    expect(parser).toBeInstanceOf(BooleanParser);
    expect(parser).toHaveProperty("name");
    expect(parser.name).toEqual("boolean");
  });

  it.each([
    ["true", true],
    ["True", true],
    ["TRUE", true],
    ["TrUe", true],
    ["yes", true],
    ["Yes", true],
    ["YES", true],
    ["y", true],
    ["Y", true],
    ["1", true],
    ["false", false],
    ["no", false],
    ["0", false],
    ["n", false],
  ])('parses "%s" as %s', (input, expected) => {
    const parser = new BooleanParser();
    expect(parser.parse(input)).toEqual(expected);
  });

  it("handles whitespace around value", () => {
    const parser = new BooleanParser();
    expect(parser.parse("  yes  ")).toEqual(true);
    expect(parser.parse("\n\tyes\t\n")).toEqual(true);
    expect(parser.parse("\n true \n")).toEqual(true);
  });

  it("throws parser.parse_failed for empty input", () => {
    const parser = new BooleanParser();
    try {
      parser.parse("");
      throw new Error("Expected an error to be thrown");
    } catch (e) {
      expect(e).toBeInstanceOf(LlmExeError);
      expect((e as LlmExeError).code).toEqual("parser.parse_failed");
      expect((e as LlmExeError).context).toEqual({
        operation: "BooleanParser.parse",
        parser: "boolean",
        reason: "empty_input",
        expected: ["true", "false", "yes", "no", "y", "n", "1", "0"],
        inputLength: 0,
      });
    }
  });

  it("throws parser.parse_failed for whitespace-only input", () => {
    const parser = new BooleanParser();
    try {
      parser.parse("   ");
      throw new Error("Expected an error to be thrown");
    } catch (e) {
      expect(e).toBeInstanceOf(LlmExeError);
      expect((e as LlmExeError).code).toEqual("parser.parse_failed");
      expect((e as LlmExeError).context).toEqual({
        operation: "BooleanParser.parse",
        parser: "boolean",
        reason: "empty_input",
        expected: ["true", "false", "yes", "no", "y", "n", "1", "0"],
        inputLength: 3,
      });
    }
  });

  it("throws parser.parse_failed for unrecognized boolean text", () => {
    const parser = new BooleanParser();
    try {
      parser.parse("maybe");
      throw new Error("Expected an error to be thrown");
    } catch (e) {
      expect(e).toBeInstanceOf(LlmExeError);
      expect((e as LlmExeError).code).toEqual("parser.parse_failed");
      expect((e as LlmExeError).context).toEqual({
        operation: "BooleanParser.parse",
        parser: "boolean",
        reason: "unrecognized_boolean",
        expected: ["true", "false", "yes", "no", "y", "n", "1", "0"],
        match: "exact",
        inputLength: 5,
      });
    }
  });

  it("throws parser.parse_failed instead of extracting boolean values from prose", () => {
    const parser = new BooleanParser();
    expect(() => parser.parse("The answer is true.")).toThrow(LlmExeError);
    expect(() => parser.parse("yes please")).toThrow(LlmExeError);
    expect(() => parser.parse("true story")).toThrow(LlmExeError);
  });

  it("throws parser.parse_failed instead of treating conflicting prose as ambiguous extraction", () => {
    const parser = new BooleanParser();
    try {
      parser.parse("true and false");
      throw new Error("Expected an error to be thrown");
    } catch (e) {
      expect(e).toBeInstanceOf(LlmExeError);
      expect((e as LlmExeError).code).toEqual("parser.parse_failed");
      expect((e as LlmExeError).message).toBe(
        "Input is not an exact boolean value.",
      );
      expect((e as LlmExeError).context).toEqual({
        operation: "BooleanParser.parse",
        parser: "boolean",
        reason: "not_exact",
        expected: ["true", "false", "yes", "no", "y", "n", "1", "0"],
        match: "exact",
        matchCount: 2,
        inputLength: 14,
      });
    }
  });

  it.each(["Yes.", "**Yes**", "Yes, definitely."])(
    "uses reason not_exact with an extract hint for %p (#869)",
    (input) => {
      const parser = new BooleanParser();
      let error: LlmExeError | undefined;
      try {
        parser.parse(input);
      } catch (e) {
        error = e as LlmExeError;
      }
      expect(error).toBeInstanceOf(LlmExeError);
      expect(error?.code).toBe("parser.parse_failed");
      expect(error?.context).toMatchObject({
        reason: "not_exact",
        match: "exact",
        matchCount: 1,
      });
      expect(error?.context?.resolution).toBe(
        'The input has text around the boolean. Use createParser("boolean", { match: "extract" }) to pull the boolean out of surrounding text.',
      );
      expect(error?.message).toBe(
        'Input is not an exact boolean value. The input has text around the boolean. Use createParser("boolean", { match: "extract" }) to pull the boolean out of surrounding text.',
      );
      // Extract mode does succeed on the same input.
      expect(new BooleanParser({ match: "extract" }).parse(input)).toBe(true);
    },
  );

  it.each(["Option 1 is better", "Step 0 failed", "Answer: y"])(
    "keeps reason unrecognized_boolean without a hint when %p has only letter or digit tokens",
    (input) => {
      const parser = new BooleanParser();
      let error: LlmExeError | undefined;
      try {
        parser.parse(input);
      } catch (e) {
        error = e as LlmExeError;
      }
      expect(error?.message).toBe("No boolean value found in input.");
      expect(error?.context?.reason).toBe("unrecognized_boolean");
      expect(error?.context).not.toHaveProperty("resolution");
    },
  );

  it("gives no hint when extract mode would be ambiguous", () => {
    const parser = new BooleanParser();
    let error: LlmExeError | undefined;
    try {
      parser.parse("Yes, I found 0 issues");
    } catch (e) {
      error = e as LlmExeError;
    }
    expect(error?.message).toBe("Input is not an exact boolean value.");
    expect(error?.context).toMatchObject({ reason: "not_exact", matchCount: 2 });
    expect(error?.context).not.toHaveProperty("resolution");
  });

  it("keeps reason unrecognized_boolean when the input has no boolean token", () => {
    const parser = new BooleanParser();
    let error: LlmExeError | undefined;
    try {
      parser.parse("Probably.");
    } catch (e) {
      error = e as LlmExeError;
    }
    expect(error?.message).toBe("No boolean value found in input.");
    expect(error?.context?.reason).toBe("unrecognized_boolean");
    expect(error?.context).not.toHaveProperty("matchCount");
    expect(error?.context).not.toHaveProperty("resolution");
  });

  describe("match: extract", () => {
    it("extracts a boolean value from surrounding text", () => {
      const parser = new BooleanParser({ match: "extract" });
      expect(parser.parse("The answer is true.")).toEqual(true);
      expect(parser.parse("Decision: no.")).toEqual(false);
    });

    it("deduplicates equivalent boolean values", () => {
      const parser = new BooleanParser({ match: "extract" });
      expect(parser.parse("yes, true, and 1")).toEqual(true);
      expect(parser.parse("no, false, and 0")).toEqual(false);
    });

    it("does not match boolean tokens inside larger words", () => {
      const parser = new BooleanParser({ match: "extract" });
      try {
        parser.parse("Yesterday is not an answer.");
        throw new Error("Expected an error to be thrown");
      } catch (e) {
        expect(e).toBeInstanceOf(LlmExeError);
        expect((e as LlmExeError).context).toMatchObject({
          reason: "unrecognized_boolean",
          match: "extract",
        });
      }
    });

    it.each([
      "The data is n/a",
      "I'm not sure (y-axis unclear)",
      "Verdict: false-positive",
      "Rating: 1.5",
      "Confidence 0.75",
      "y'all decide",
      "snake_case_y",
    ])(
      "does not match tokens joined to a word by punctuation in %p",
      (input) => {
        const parser = new BooleanParser({ match: "extract" });
        let error: LlmExeError | undefined;
        try {
          parser.parse(input);
        } catch (e) {
          error = e as LlmExeError;
        }
        expect(error).toBeInstanceOf(LlmExeError);
        expect(error?.context).toMatchObject({
          reason: "unrecognized_boolean",
          match: "extract",
        });
      },
    );

    it.each([
      ["Yes.", true],
      ["The answer is 'no'.", false],
      ["Is it n/a? Yes.", true],
      ["On a 0-10 scale, yes", true],
      ["The 1.5 build passed: true", true],
      ["Yes\u2014the dates match", true],
    ])("still extracts the standalone token from %p", (input, expected) => {
      const parser = new BooleanParser({ match: "extract" });
      expect(parser.parse(input)).toBe(expected);
    });

    it("throws for conflicting extracted boolean values", () => {
      const parser = new BooleanParser({ match: "extract" });
      try {
        parser.parse("true and false");
        throw new Error("Expected an error to be thrown");
      } catch (e) {
        expect(e).toBeInstanceOf(LlmExeError);
        expect((e as LlmExeError).context).toMatchObject({
          reason: "ambiguous_boolean",
          expected: "one boolean value",
          match: "extract",
          matchCount: 2,
        });
      }
    });

    it("reports the number of matched tokens as matchCount", () => {
      const parser = new BooleanParser({ match: "extract" });
      let error: LlmExeError | undefined;
      try {
        parser.parse("yes, no, and true");
      } catch (e) {
        error = e as LlmExeError;
      }
      expect(error).toBeInstanceOf(LlmExeError);
      expect(error?.context).toMatchObject({
        reason: "ambiguous_boolean",
        matchCount: 3,
      });
    });
  });

  it("does not include input excerpts in error context by default", () => {
    const parser = new BooleanParser();
    try {
      parser.parse("sensitive output");
      throw new Error("Expected an error to be thrown");
    } catch (e) {
      expect(e).toBeInstanceOf(LlmExeError);
      expect((e as LlmExeError).context).not.toHaveProperty("inputExcerpt");
    }
  });

  it("includes a bounded input excerpt when debug mode is enabled", () => {
    process.env.LLM_EXE_DEBUG = "true";
    const parser = new BooleanParser();
    const input = "x".repeat(600);
    try {
      parser.parse(input);
      throw new Error("Expected an error to be thrown");
    } catch (e) {
      expect(e).toBeInstanceOf(LlmExeError);
      expect((e as LlmExeError).context).toMatchObject({
        inputLength: 600,
        inputExcerpt: "x".repeat(500),
        inputExcerptTruncated: true,
      });
    }
  });

  it("includes an untruncated input excerpt when debug mode is enabled for short input", () => {
    process.env.LLM_EXE_DEBUG = "true";
    const parser = new BooleanParser();
    try {
      parser.parse("maybe");
      throw new Error("Expected an error to be thrown");
    } catch (e) {
      expect(e).toBeInstanceOf(LlmExeError);
      expect((e as LlmExeError).context).toMatchObject({
        inputLength: 5,
        inputExcerpt: "maybe",
        inputExcerptTruncated: false,
      });
    }
  });

  it.each([
    [true, "boolean"],
    [1, "number"],
    [{ yes: true }, "object"],
    [["yes"], "array"],
  ])("throws parser.invalid_input for runtime %s input", (input, received) => {
    const parser = new BooleanParser();
    try {
      parser.parse(input as unknown as string);
      throw new Error("Expected an error to be thrown");
    } catch (e) {
      expect(e).toBeInstanceOf(LlmExeError);
      expect((e as LlmExeError).code).toEqual("parser.invalid_input");
      expect((e as LlmExeError).message).toEqual(
        `Invalid input. Expected string. Received ${received}.`,
      );
      expect((e as LlmExeError).context).toEqual({
        operation: "BooleanParser.parse",
        parser: "boolean",
        reason: "invalid_input_type",
        expected: "string",
        received,
      });
    }
  });

  it("throws parser.invalid_input for null input", () => {
    const parser = new BooleanParser();
    try {
      parser.parse(null as unknown as string);
      throw new Error("Expected an error to be thrown");
    } catch (e) {
      expect(e).toBeInstanceOf(LlmExeError);
      expect((e as LlmExeError).code).toEqual("parser.invalid_input");
      expect((e as LlmExeError).context).toMatchObject({
        reason: "invalid_input_type",
        received: "null",
      });
    }
  });

  it("throws parser.invalid_input for undefined input", () => {
    const parser = new BooleanParser();
    try {
      parser.parse(undefined as unknown as string);
      throw new Error("Expected an error to be thrown");
    } catch (e) {
      expect(e).toBeInstanceOf(LlmExeError);
      expect((e as LlmExeError).code).toEqual("parser.invalid_input");
      expect((e as LlmExeError).context).toMatchObject({
        reason: "invalid_input_type",
        received: "undefined",
      });
    }
  });
});
