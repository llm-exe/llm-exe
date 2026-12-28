import { BaseParser, NumberParser } from "@/parser";
import { LlmExeError } from "@/errors";

/**
 * Tests the NumberParser class
 */
describe("llm-exe:parser/NumberParser", () => {
  it("creates class with expected properties", () => {
    const parser = new NumberParser();
    expect(parser).toBeInstanceOf(BaseParser);
    expect(parser).toBeInstanceOf(NumberParser);
    expect(parser).toHaveProperty("name");
    expect(parser.name).toEqual("number");
  });
  it("parses simple string correctly", () => {
    const parser = new NumberParser();
    expect(parser.parse("1")).toEqual(1);
  });
  it("parses multi-digit numbers", () => {
    const parser = new NumberParser();
    expect(parser.parse("42")).toEqual(42);
    expect(parser.parse("100")).toEqual(100);
    expect(parser.parse("1234567")).toEqual(1234567);
  });
  it("parses decimal numbers", () => {
    const parser = new NumberParser();
    expect(parser.parse("3.14")).toEqual(3.14);
    expect(parser.parse("0.5")).toEqual(0.5);
  });
  it("parses comma numbers", () => {
    const parser = new NumberParser();
    expect(parser.parse("1,000")).toEqual(1000);
    expect(parser.parse("1,234,567")).toEqual(1234567);
  });
  it.each([
    ["1,2,3", 3],
    ["1, 2, 3", 3],
    ["10,20,300", 3],
    ["1,10,100", 3],
    ["1.5,2.5", 2],
    ["The answer is 42. Ref 12,34,567", 4],
  ])("reports %j as multiple values", (input, matchCount) => {
    const parser = new NumberParser();
    let error: unknown;
    try {
      parser.parse(input);
    } catch (caught) {
      error = caught;
    }
    expect(error).toBeInstanceOf(LlmExeError);
    expect((error as LlmExeError).context).toMatchObject({
      reason: "ambiguous_number",
      match: "extract",
      matchCount,
    });
  });
  it("parses a number followed by a comma in prose", () => {
    const parser = new NumberParser();
    expect(parser.parse("Answer: 42, final")).toEqual(42);
    expect(parser.parse("Total: 1,500, final.")).toEqual(1500);
  });
  it("parses scientific notation", () => {
    const parser = new NumberParser();
    expect(parser.parse("1e3")).toEqual(1000);
    expect(parser.parse("-2.5e2")).toEqual(-250);
    expect(parser.parse("1.5e10")).toEqual(15000000000);
  });
  it("parses leading decimals", () => {
    const parser = new NumberParser();
    expect(parser.parse(".5")).toEqual(0.5);
    expect(parser.parse("-.25")).toEqual(-0.25);
  });
  it("parses negative numbers", () => {
    const parser = new NumberParser();
    expect(parser.parse("-7")).toEqual(-7);
    expect(parser.parse("-3.14")).toEqual(-3.14);
    expect(parser.parse("-1")).toEqual(-1);
  });
  it("parses negative one from surrounding text", () => {
    const parser = new NumberParser();
    expect(parser.parse("the answer is -1")).toEqual(-1);
  });
  it("extracts number from surrounding text", () => {
    const parser = new NumberParser();
    expect(parser.parse("The answer is 42.")).toEqual(42);
    expect(parser.parse("Score: 99 points")).toEqual(99);
  });
  it("throws LlmExeError if no number found", () => {
    const parser = new NumberParser();
    expect(() => parser.parse("No Number")).toThrow(LlmExeError);
  });
  it("throws LlmExeError with parser error code when no number found", () => {
    const parser = new NumberParser();
    try {
      parser.parse("not a number");
      throw new Error("Expected an error to be thrown");
    } catch (e) {
      expect(e).toBeInstanceOf(LlmExeError);
      expect((e as LlmExeError).code).toEqual("parser.parse_failed");
      expect((e as LlmExeError).context).toEqual({
        operation: "NumberParser.parse",
        parser: "number",
        reason: "no_numeric_value",
        expected: "number",
        match: "extract",
        inputLength: 12,
      });
    }
  });
  it("throws parser.parse_failed for empty input", () => {
    const parser = new NumberParser();
    try {
      parser.parse("");
      throw new Error("Expected an error to be thrown");
    } catch (e) {
      expect(e).toBeInstanceOf(LlmExeError);
      expect((e as LlmExeError).context).toEqual({
        operation: "NumberParser.parse",
        parser: "number",
        reason: "empty_input",
        expected: "number",
        inputLength: 0,
      });
    }
  });
  it("throws parser.parse_failed for whitespace-only input", () => {
    const parser = new NumberParser();
    expect(() => parser.parse("   ")).toThrow(LlmExeError);
  });
  it("throws parser.parse_failed for multiple numbers", () => {
    const parser = new NumberParser();
    try {
      parser.parse("from 1 to 10");
      throw new Error("Expected an error to be thrown");
    } catch (e) {
      expect(e).toBeInstanceOf(LlmExeError);
      expect((e as LlmExeError).context).toEqual({
        operation: "NumberParser.parse",
        parser: "number",
        reason: "ambiguous_number",
        expected: "one numeric value",
        match: "extract",
        inputLength: 12,
        matchCount: 2,
      });
    }
  });
  it("rejects Indian-style comma grouping instead of partially parsing it", () => {
    const parser = new NumberParser();
    try {
      parser.parse("1,00,000");
      throw new Error("Expected an error to be thrown");
    } catch (e) {
      expect(e).toBeInstanceOf(LlmExeError);
      expect((e as LlmExeError).context).toMatchObject({
        reason: "ambiguous_number",
        match: "extract",
        matchCount: 3,
      });
    }
  });
  it("throws parser.parse_failed for runtime number input", () => {
    const parser = new NumberParser();
    try {
      // @ts-expect-error runtime contract: parser rejects non-string input.
      parser.parse(42);
      throw new Error("Expected an error to be thrown");
    } catch (e) {
      expect(e).toBeInstanceOf(LlmExeError);
      expect((e as LlmExeError).context).toEqual({
        operation: "NumberParser.parse",
        parser: "number",
        reason: "invalid_input_type",
        expected: "string",
        received: "number",
      });
    }
  });
  it("throws parser.parse_failed for null input", () => {
    const parser = new NumberParser();
    expect(() => {
      // @ts-expect-error runtime contract: parser rejects null input.
      parser.parse(null);
    }).toThrow(LlmExeError);
  });
  it("describes array invalid input type in parser context", () => {
    const parser = new NumberParser();
    try {
      // @ts-expect-error runtime contract: parser rejects array input.
      parser.parse([]);
      throw new Error("Expected an error to be thrown");
    } catch (e) {
      expect(e).toBeInstanceOf(LlmExeError);
      expect((e as LlmExeError).context).toMatchObject({
        operation: "NumberParser.parse",
        parser: "number",
        reason: "invalid_input_type",
        received: "array",
      });
    }
  });

  describe("multi-number text", () => {
    it("throws for multiple integers instead of guessing which one to use", () => {
      const parser = new NumberParser();
      expect(() => parser.parse("first 7 then 12 then 99")).toThrow(
        LlmExeError
      );
    });

    it("throws for multiple decimals instead of guessing which one to use", () => {
      const parser = new NumberParser();
      expect(() => parser.parse("price 3.14 sale 9.99")).toThrow(LlmExeError);
    });

    it("matches a negative number embedded in text", () => {
      const parser = new NumberParser();
      expect(parser.parse("temperature was -5 degrees")).toEqual(-5);
    });

    it("returns the integer part when followed by trailing dot but no decimal digits", () => {
      // The regex requires \d+ after the dot, so "5." matches as just 5
      const parser = new NumberParser();
      expect(parser.parse("Total: 5.")).toEqual(5);
    });
  });

  describe("edge cases", () => {
    it("ignores leading plus sign and matches digits only", () => {
      // The regex /-?\d+(\.\d+)?/ has no `+?` so a plus prefix is dropped.
      const parser = new NumberParser();
      expect(parser.parse("+42")).toEqual(42);
    });

    it("parses scientific notation as a single number", () => {
      const parser = new NumberParser();
      expect(parser.parse("answer is 1e5")).toEqual(100000);
    });

    it("throws on empty string input", () => {
      const parser = new NumberParser();
      expect(() => parser.parse("")).toThrow(LlmExeError);
    });

    it("throws on whitespace-only input", () => {
      const parser = new NumberParser();
      expect(() => parser.parse("   \n\t   ")).toThrow(LlmExeError);
    });

    it("handles zero correctly", () => {
      const parser = new NumberParser();
      expect(parser.parse("0")).toEqual(0);
      expect(parser.parse("the value is 0 today")).toEqual(0);
    });

    it("handles negative zero as -0 (Object.is distinct, equal-by-numeric)", () => {
      // The regex captures "-0" and toNumber preserves the sign,
      // so the parser returns -0 (not +0). Use Object.is to verify.
      const parser = new NumberParser();
      const result = parser.parse("-0");
      expect(result).toBe(-0);
      expect(Object.is(result, -0)).toBe(true);
    });

    it("preserves precision for decimals", () => {
      const parser = new NumberParser();
      expect(parser.parse("0.00001")).toEqual(0.00001);
      expect(parser.parse("1234.5678")).toEqual(1234.5678);
    });

    it("throws when a negative number and another number are both present", () => {
      const parser = new NumberParser();
      expect(() => parser.parse("answer--5 not 3")).toThrow(LlmExeError);
    });

    it.each(["the answer is 1e400", "-1e400"])(
      "throws invalid_number when %p overflows to Infinity",
      (input) => {
        const parser = new NumberParser();
        let error: LlmExeError | undefined;
        try {
          parser.parse(input);
        } catch (e) {
          error = e as LlmExeError;
        }
        expect(error).toBeInstanceOf(LlmExeError);
        expect(error?.code).toBe("parser.parse_failed");
        expect(error?.message).toBe("Invalid numeric value found in input.");
        expect(error?.context).toMatchObject({
          reason: "invalid_number",
          match: "extract",
        });
      },
    );
  });
});

describe("match: exact", () => {
  it("accepts a bare integer", () => {
    const parser = new NumberParser({ match: "exact" });
    expect(parser.parse("42")).toEqual(42);
  });
  it("accepts a bare decimal", () => {
    const parser = new NumberParser({ match: "exact" });
    expect(parser.parse("3.14")).toEqual(3.14);
  });
  it("accepts a comma-grouped number", () => {
    const parser = new NumberParser({ match: "exact" });
    expect(parser.parse("1,000")).toEqual(1000);
  });
  it("accepts a value after trim", () => {
    const parser = new NumberParser({ match: "exact" });
    expect(parser.parse("  42  ")).toEqual(42);
  });
  it("rejects a number embedded in prose", () => {
    const parser = new NumberParser({ match: "exact" });
    try {
      parser.parse("The answer is 42.");
      throw new Error("Expected an error to be thrown");
    } catch (e) {
      expect(e).toBeInstanceOf(LlmExeError);
      expect((e as LlmExeError).context).toMatchObject({
        reason: "not_exact",
        match: "exact",
        matchCount: 1,
      });
      expect((e as LlmExeError).context?.resolution).toContain(
        'match: "extract"',
      );
    }
  });
  it("uses reason not_exact with an extract hint for 'about 42'", () => {
    const parser = new NumberParser({ match: "exact" });
    let error: LlmExeError | undefined;
    try {
      parser.parse("about 42");
    } catch (e) {
      error = e as LlmExeError;
    }
    expect(error).toBeInstanceOf(LlmExeError);
    expect(error?.code).toBe("parser.parse_failed");
    expect(error?.context).toMatchObject({
      reason: "not_exact",
      matchCount: 1,
    });
    expect(error?.context?.resolution).toBe(
      'The input has text around the number. Use createParser("number", { match: "extract" }) to pull the number out of surrounding text.',
    );
    // The hint is surfaced in the message as well as context (#979).
    expect(error?.message).toBe(
      'Input is not an exact numeric value. The input has text around the number. Use createParser("number", { match: "extract" }) to pull the number out of surrounding text.',
    );
    // Extract mode does succeed on the same input.
    expect(new NumberParser({ match: "extract" }).parse("about 42")).toBe(42);
  });
  it("keeps reason no_numeric_value when the input has no number", () => {
    const parser = new NumberParser({ match: "exact" });
    let error: LlmExeError | undefined;
    try {
      parser.parse("no idea");
    } catch (e) {
      error = e as LlmExeError;
    }
    expect(error).toBeInstanceOf(LlmExeError);
    expect(error?.context?.reason).toBe("no_numeric_value");
    expect(error?.context).not.toHaveProperty("matchCount");
    expect(error?.context).not.toHaveProperty("resolution");
    expect(error?.message).toBe("Input is not an exact numeric value.");
  });
  it("rejects multiple numbers", () => {
    const parser = new NumberParser({ match: "exact" });
    expect(() => parser.parse("1 2")).toThrow(LlmExeError);
  });
  it("uses not_exact without an extract hint when there are multiple numbers", () => {
    const parser = new NumberParser({ match: "exact" });
    let error: LlmExeError | undefined;
    try {
      parser.parse("between 1 and 2");
    } catch (e) {
      error = e as LlmExeError;
    }
    expect(error?.context).toMatchObject({
      reason: "not_exact",
      matchCount: 2,
    });
    expect(error?.context).not.toHaveProperty("resolution");
    expect(error?.message).toBe("Input is not an exact numeric value.");
  });
  it("rejects currency and unit text", () => {
    const parser = new NumberParser({ match: "exact" });
    expect(() => parser.parse("$5")).toThrow(LlmExeError);
    expect(() => parser.parse("5 dollars")).toThrow(LlmExeError);
  });
  it("rejects invalid comma grouping", () => {
    const parser = new NumberParser({ match: "exact" });
    expect(() => parser.parse("1,00,000")).toThrow(LlmExeError);
  });
  it.each(["1e400", "-1e400"])(
    "throws invalid_number when %p overflows to Infinity",
    (input) => {
      const parser = new NumberParser({ match: "exact" });
      let error: LlmExeError | undefined;
      try {
        parser.parse(input);
      } catch (e) {
        error = e as LlmExeError;
      }
      expect(error).toBeInstanceOf(LlmExeError);
      expect(error?.code).toBe("parser.parse_failed");
      expect(error?.message).toBe("Invalid numeric value found in input.");
      expect(error?.context).toMatchObject({
        reason: "invalid_number",
        match: "exact",
      });
    },
  );
});

/**
 * #1000: the non-finite guard is reachable. A token that overflows to
 * Infinity matches the numeric pattern and must throw invalid_number.
 */
describe("non-finite overflow (invalid_number)", () => {
  function captureError(fn: () => unknown): LlmExeError {
    try {
      fn();
    } catch (e) {
      return e as LlmExeError;
    }
    throw new Error("expected parse to throw");
  }

  it.each(["1e400", "-1e400", "+1e400", "1,000e400"])(
    "extract mode throws invalid_number for %s",
    (input) => {
      const parser = new NumberParser();
      const err = captureError(() => parser.parse(input));
      expect(err).toBeInstanceOf(LlmExeError);
      expect(err.code).toBe("parser.parse_failed");
      expect(err.message).toBe("Invalid numeric value found in input.");
      expect(err.context).toMatchObject({
        operation: "NumberParser.parse",
        parser: "number",
        reason: "invalid_number",
        expected: "finite number",
        match: "extract",
        inputLength: input.length,
      });
    },
  );

  it("extract mode throws invalid_number when the overflowing token is surrounded by prose", () => {
    const parser = new NumberParser();
    const input = "The answer is 1e400 exactly.";
    const err = captureError(() => parser.parse(input));
    expect(err.context).toMatchObject({
      reason: "invalid_number",
      match: "extract",
      inputLength: input.length,
    });
  });

  it.each(["1e400", "-1e400", "  1e400  "])(
    "exact mode throws invalid_number for %j",
    (input) => {
      const parser = new NumberParser({ match: "exact" });
      const err = captureError(() => parser.parse(input));
      expect(err).toBeInstanceOf(LlmExeError);
      expect(err.code).toBe("parser.parse_failed");
      expect(err.context).toMatchObject({
        operation: "NumberParser.parse",
        parser: "number",
        reason: "invalid_number",
        expected: "finite number",
        match: "exact",
        inputLength: input.length,
      });
    },
  );

  it("still parses large but finite exponents", () => {
    expect(new NumberParser().parse("1e308")).toBe(1e308);
    expect(new NumberParser({ match: "exact" }).parse("-1.5e308")).toBe(
      -1.5e308,
    );
  });

  it("underflow to zero is finite and returned, not rejected", () => {
    expect(new NumberParser().parse("1e-400")).toBe(0);
    expect(new NumberParser({ match: "exact" }).parse("1e-400")).toBe(0);
  });
});

/**
 * #1040: a number with a unit or another dot attached ("2.5GB", "4.0.1") must
 * never come back as a truncated prefix ("2", "4.0").
 */
describe("numbers with a unit or another dot attached (#1040)", () => {
  function captureError(fn: () => unknown): LlmExeError {
    try {
      fn();
    } catch (e) {
      return e as LlmExeError;
    }
    throw new Error("expected parse to throw");
  }

  it.each([
    "3.5k",
    "2.5GB",
    "1.5x faster",
    "12.75USD",
    "98.6F",
    "$2.5M",
    "-2.5k",
    "1,234k",
    "1,234.5k",
    "1.5e3x",
    "4.0.1",
    "version 4.0.1",
    "192.168.1.1",
    "10ms",
  ])("extract mode throws no_numeric_value for %j", (input) => {
    const err = captureError(() => new NumberParser().parse(input));
    expect(err).toBeInstanceOf(LlmExeError);
    expect(err.code).toBe("parser.parse_failed");
    expect(err.message).toBe("No numeric value found in input.");
    expect(err.context).toMatchObject({
      reason: "no_numeric_value",
      match: "extract",
    });
  });

  it.each([
    "It took 1.5s to process 3 items",
    "The 2.5GB file has 3 parts",
    "version 4.0.1 has 3 bugs",
  ])("still counts the attached number in %j as a value", (input) => {
    const err = captureError(() => new NumberParser().parse(input));
    expect(err).toBeInstanceOf(LlmExeError);
    expect(err.context).toMatchObject({
      reason: "ambiguous_number",
      matchCount: 2,
    });
  });

  it.each(["5,1000", "1,2345", "12,3456"])(
    "throws ambiguous_number for %j instead of reading one list item",
    (input) => {
      const err = captureError(() => new NumberParser().parse(input));
      expect(err).toBeInstanceOf(LlmExeError);
      expect(err.context).toMatchObject({
        reason: "ambiguous_number",
        matchCount: 2,
      });
    },
  );

  it.each([
    ["3.5 k", 3.5],
    ["2.5 GB", 2.5],
    ["$2.5", 2.5],
    ["2.5%", 2.5],
    ["The value is 3.5.", 3.5],
    ["Total: 1,234.5, done", 1234.5],
    ["-1,234.5 units", -1234.5],
    ["1.5e3.", 1500],
  ])("still parses %j", (input, expected) => {
    expect(new NumberParser().parse(input)).toBe(expected);
  });

  it.each(["2.5GB", "4.0.1", "1,234k"])(
    "exact mode reports no_numeric_value without an extract hint for %j",
    (input) => {
      const err = captureError(() =>
        new NumberParser({ match: "exact" }).parse(input),
      );
      expect(err).toBeInstanceOf(LlmExeError);
      expect(err.message).toBe("Input is not an exact numeric value.");
      expect(err.context).toMatchObject({
        reason: "no_numeric_value",
        match: "exact",
      });
      expect(err.context).not.toHaveProperty("matchCount");
      expect(err.context).not.toHaveProperty("resolution");
    },
  );

  it("exact mode gives no extract hint when an attached number sits next to another", () => {
    const err = captureError(() =>
      new NumberParser({ match: "exact" }).parse(
        "It took 1.5s to process 3 items",
      ),
    );
    expect(err.context).toMatchObject({ reason: "not_exact", matchCount: 2 });
    expect(err.context).not.toHaveProperty("resolution");
  });
});

describe("negative numbers whose sign is not a leading ASCII hyphen (#1095)", () => {
  function parseOrThrown(input: string): unknown {
    try {
      return new NumberParser().parse(input);
    } catch (error) {
      return error;
    }
  }

  // These pass while the bug exists and fail once it is fixed; change them to
  // `it.each` then. Returning the negative value or throwing are both fine.
  // Returning the positive value is not: the caller cannot tell it is wrong.
  it.failing.each([
    ["\u22125", 5],
    ["The change was \u22123.2%", 3.2],
    ["-$5.00", 5],
  ])("does not silently drop the sign of %j", (input, positive) => {
    expect(parseOrThrown(input)).not.toBe(positive);
  });

  it("keeps the sign when it sits between the currency symbol and the digits", () => {
    expect(new NumberParser().parse("$-5.00")).toBe(-5);
  });

  it("exact mode rejects a unicode minus instead of dropping it", () => {
    expect(() => new NumberParser({ match: "exact" }).parse("\u22125")).toThrow(
      LlmExeError
    );
  });
});
