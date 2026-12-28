import { BaseParser, JsonParser } from "@/parser";
import { defineSchema } from "@/utils/modules/defineSchema";
import { LlmExeError } from "@/errors";

/**
 * Tests the JsonParser class
 */
describe("llm-exe:parser/JsonParser", () => {
  it("creates class with expected properties", () => {
    const parser = new JsonParser();
    expect(parser).toBeInstanceOf(BaseParser);
    expect(parser).toBeInstanceOf(JsonParser);
    expect(parser).toHaveProperty("name");
    expect(parser.name).toEqual("json");
  });
  it("parses simple string correctly", () => {
    const parser = new JsonParser();
    const input = JSON.stringify({ name: "Greg", occupation: "developer" });
    expect(parser.parse(input)).toEqual(JSON.parse(input));
  });
  it("parses array JSON correctly", () => {
    const parser = new JsonParser();
    const input = JSON.stringify([{ name: "Greg" }]);
    expect(parser.parse(input)).toEqual(JSON.parse(input));
  });
  it("parses already-parsed plain object input", () => {
    const parser = new JsonParser();
    const input = { name: "Greg" };
    expect(parser.parse(input as any)).toBe(input);
  });
  it("parses already-parsed array input", () => {
    const parser = new JsonParser();
    const input = [{ name: "Greg" }];
    expect(parser.parse(input as any)).toBe(input);
  });
  it("parses simple string correctly", () => {
    const schema = defineSchema({
      type: "object",
      properties: {
        name: { type: "string", default: "unknown" },
        occupation: { type: "string", default: "unemployed" },
      },
      required: ["occupation", "name"],
      additionalProperties: false,
    });
    const parser = new JsonParser({ schema });
    const input = JSON.stringify({ name: "Greg", occupation: "developer" });
    expect(parser.parse(input)).toEqual(JSON.parse(input));
  });

  it("parses simple string correctly", () => {
    const schema = defineSchema({
      type: "object",
      properties: {
        name: { type: "string", default: "unknown" },
        confused: { type: "boolean", default: false },
      },
      required: ["confused", "name"],
      additionalProperties: false,
    });
    const parser = new JsonParser({ schema });
    const input = JSON.stringify({ name: "Greg", confused: true });
    expect(parser.parse(input)).toEqual(JSON.parse(input));
  });

  it("parses schema with error when set", () => {
    const schema = defineSchema({
      type: "object",
      properties: {
        name: { type: "string", default: "unknown" },
        occupation: { type: "string", default: 0 },
      },
      required: ["occupation", "name"],
      additionalProperties: false,
    });
    const parser = new JsonParser({ schema, validateSchema: true });
    const input = JSON.stringify({ name: "Greg", occupation: 0 });
    expect(() => parser.parse(input)).toThrowError(
      "is not of a type(s) string",
    );
  });
  it("includes the failing field path in schema validation errors", () => {
    const schema = defineSchema({
      type: "object",
      properties: {
        answer: { type: "string" },
        n: { type: "number" },
        meta: {
          type: "object",
          properties: { score: { type: "number" } },
        },
      },
      required: ["answer", "n"],
    });
    const parser = new JsonParser({ schema });
    try {
      parser.parse('{"answer":"hi","n":"2","meta":{"score":"x"}}');
      throw new Error("Expected an error to be thrown");
    } catch (e) {
      expect(e).toBeInstanceOf(LlmExeError);
      expect((e as LlmExeError).message).toEqual(
        "instance.n is not of a type(s) number",
      );
      expect((e as LlmExeError).context?.reason).toBe(
        "schema_validation_failed",
      );
      expect((e as LlmExeError).context?.schemaErrors).toEqual([
        "instance.n is not of a type(s) number",
        "instance.meta.score is not of a type(s) number",
      ]);
    }
  });
  it("validates schema by default when schema is provided", () => {
    const schema = defineSchema({
      type: "object",
      properties: {
        name: { type: "string" },
      },
      required: ["name"],
      additionalProperties: false,
    });
    const parser = new JsonParser({ schema });
    try {
      parser.parse(JSON.stringify({ age: 25 }));
      throw new Error("Expected an error to be thrown");
    } catch (e) {
      expect(e).toBeInstanceOf(LlmExeError);
      expect((e as LlmExeError).code).toEqual(
        "parser.schema_validation_failed",
      );
      expect((e as LlmExeError).context).toMatchObject({
        operation: "JsonParser.parse",
        parser: "json",
      });
    }
  });
  it("preserves schema filter/default-only behavior when validateSchema is false", () => {
    const schema = defineSchema({
      type: "object",
      properties: {
        name: { type: "string", default: "unknown" },
      },
      required: ["name"],
      additionalProperties: false,
    });
    const parser = new JsonParser({ schema, validateSchema: false });
    expect(parser.parse(JSON.stringify({ age: 25 }))).toEqual({
      name: "unknown",
    });
  });
  it("throws when a required field with a default is missing", () => {
    const schema = defineSchema({
      type: "object",
      properties: {
        name: { type: "string", default: "unknown" },
      },
      required: ["name"],
      additionalProperties: false,
    });
    const parser = new JsonParser({ schema });
    expect(() => parser.parse("{}")).toThrow(LlmExeError);
    try {
      parser.parse("{}");
      throw new Error("Expected an error to be thrown");
    } catch (e) {
      expect((e as LlmExeError).code).toEqual(
        "parser.schema_validation_failed",
      );
      expect((e as LlmExeError).context).toMatchObject({
        operation: "JsonParser.parse",
        parser: "json",
      });
    }
  });
  it("throws when a required numeric field with a default is missing", () => {
    const schema = defineSchema({
      type: "object",
      properties: {
        count: { type: "number", default: 0 },
      },
      required: ["count"],
      additionalProperties: false,
    });
    const parser = new JsonParser({ schema });
    expect(() => parser.parse("{}")).toThrow(LlmExeError);
  });
  it("does not coerce string values before schema validation", () => {
    const schema = defineSchema({
      type: "object",
      properties: {
        count: { type: "number" },
        active: { type: "boolean" },
      },
      required: ["count", "active"],
      additionalProperties: false,
    });
    const parser = new JsonParser({ schema });
    expect(() =>
      parser.parse(JSON.stringify({ count: "42", active: "false" })),
    ).toThrow(LlmExeError);
  });
  it("rejects additional properties before filtering when additionalProperties is false", () => {
    const schema = defineSchema({
      type: "object",
      properties: {
        name: { type: "string" },
      },
      required: ["name"],
      additionalProperties: false,
    });
    const parser = new JsonParser({ schema });
    expect(() =>
      parser.parse(JSON.stringify({ name: "Greg", age: 25 })),
    ).toThrow(LlmExeError);
  });
  it("preserves additional properties when schema allows them", () => {
    const schema = {
      type: "object",
      properties: {
        name: { type: "string" },
      },
      required: ["name"],
      additionalProperties: true,
    } as const;
    const parser = new JsonParser({ schema });
    expect(parser.parse(JSON.stringify({ name: "Greg", age: 25 }))).toEqual({
      name: "Greg",
      age: 25,
    });
  });
  it("preserves additional properties when additionalProperties is omitted", () => {
    const schema = {
      type: "object",
      properties: {
        name: { type: "string" },
      },
      required: ["name"],
    } as const;
    const parser = new JsonParser({ schema });
    expect(parser.parse(JSON.stringify({ name: "Greg", age: 25 }))).toEqual({
      name: "Greg",
      age: 25,
    });
  });
  it("throws parser.parse_failed for invalid JSON", () => {
    const parser = new JsonParser();
    try {
      parser.parse("This is not JSON at all");
      throw new Error("Expected an error to be thrown");
    } catch (e) {
      expect(e).toBeInstanceOf(LlmExeError);
      expect((e as LlmExeError).code).toEqual("parser.parse_failed");
      const { errorPosition, ...context } = (e as LlmExeError)
        .context as Record<string, unknown>;
      expect(context).toEqual({
        operation: "JsonParser.parse",
        parser: "json",
        reason: "invalid_json",
        expected: "JSON object or array",
        inputLength: 23,
      });
      // Node 18 reports "at position 0" for a bad first character; Node 20+ omits it.
      expect([0, undefined]).toContain(errorPosition);
      expect((e as any).cause).toBeInstanceOf(SyntaxError);
    }
  });
  describe("invalid_json diagnostics (#922)", () => {
    function catchError(fn: () => unknown): LlmExeError {
      try {
        fn();
      } catch (e) {
        return e as LlmExeError;
      }
      throw new Error("Expected an error to be thrown");
    }

    it("hints at match: extract when JSON follows a prose preamble", () => {
      const input = 'Sure! Here is the JSON: {"a":1}';
      const e = catchError(() => new JsonParser().parse(input));
      // The hint is surfaced in the message as well as context (#979).
      expect(e.message).toBe(
        `Invalid JSON input. ${(e.context as any).resolution}`,
      );
      expect(e.context).toMatchObject({ reason: "invalid_json" });
      expect((e.context as any).resolution).toContain('match: "extract"');
      // The hinted option actually works on the same input.
      expect(new JsonParser({ match: "extract" }).parse(input)).toEqual({
        a: 1,
      });
    });

    it("reports the syntax error position without a hint for malformed JSON", () => {
      const e = catchError(() => new JsonParser().parse('{"a": 1,}'));
      expect(e.message).toBe("Invalid JSON input.");
      expect((e.context as any).resolution).toBeUndefined();
      expect(e.context).toMatchObject({ errorPosition: 8 });
    });

    it("maps the position back to the original input past whitespace and fences", () => {
      const e = catchError(() =>
        new JsonParser().parse('  ```json\n{"a": 1,}\n```'),
      );
      // '{' is at index 10 of the raw input; JSON.parse fails 8 chars later.
      expect(e.context).toMatchObject({ errorPosition: 18 });
      // Exact mode already strips the fence, so extract would not help here.
      expect((e.context as any).resolution).toBeUndefined();
    });

    it("hints at match: extract when prose follows the JSON", () => {
      const input = '{"a":1} hope that helps';
      const e = catchError(() => new JsonParser().parse(input));
      expect((e.context as any).resolution).toContain('match: "extract"');
      expect(new JsonParser({ match: "extract" }).parse(input)).toEqual({
        a: 1,
      });
    });

    it("does not hint at match: extract when the embedded JSON is malformed", () => {
      const e = catchError(() => new JsonParser().parse('Here: {"a": 1,}'));
      expect(e.context).toMatchObject({ reason: "invalid_json" });
      expect((e.context as any).resolution).toBeUndefined();
    });

    it.each([
      '{"user": {"name":"A"}, "items": [1,2',
      '{"a": {"b":1}',
      'Sure: {"user": {"name":"A"}, "items": [1,2',
      'Here: {"a":1} and {"b": ',
      '[1, {"a":1}, 2',
    ])("does not hint at match: extract for truncated JSON %j", (input) => {
      const e = catchError(() => new JsonParser().parse(input));
      expect(e.context).toMatchObject({ reason: "invalid_json" });
      expect((e.context as any).resolution).toBeUndefined();
    });

    it("never copies raw input text into the context", () => {
      const input = "Sure! Here is my secret answer {";
      const e = catchError(() => new JsonParser().parse(input));
      expect(JSON.stringify(e.context)).not.toContain("Sure");
      expect(JSON.stringify(e.context)).not.toContain("secret");
    });
  });
  it("throws parser.parse_failed for empty input", () => {
    const parser = new JsonParser();
    try {
      parser.parse("");
      throw new Error("Expected an error to be thrown");
    } catch (e) {
      expect(e).toBeInstanceOf(LlmExeError);
      expect((e as LlmExeError).context).toEqual({
        operation: "JsonParser.parse",
        parser: "json",
        reason: "empty_input",
        expected: "JSON object or array",
        inputLength: 0,
      });
    }
  });
  it("throws parser.parse_failed for JSON primitives", () => {
    const parser = new JsonParser();
    try {
      parser.parse("42");
      throw new Error("Expected an error to be thrown");
    } catch (e) {
      expect(e).toBeInstanceOf(LlmExeError);
      expect((e as LlmExeError).context).toEqual({
        operation: "JsonParser.parse",
        parser: "json",
        reason: "invalid_json_root_type",
        expected: "JSON object or array",
        received: "number",
        inputLength: 2,
      });
    }
  });
  it("throws parser.parse_failed for JSON null root", () => {
    const parser = new JsonParser();
    try {
      parser.parse("null");
      throw new Error("Expected an error to be thrown");
    } catch (e) {
      expect(e).toBeInstanceOf(LlmExeError);
      expect((e as LlmExeError).context).toMatchObject({
        operation: "JsonParser.parse",
        parser: "json",
        reason: "invalid_json_root_type",
        received: "null",
      });
    }
  });
  it("parses exact-response json fences case-insensitively", () => {
    const parser = new JsonParser();
    expect(parser.parse('```JSON\n{"name":"Greg"}\n```')).toEqual({
      name: "Greg",
    });
    expect(parser.parse('```\n[{"name":"Greg"}]\n```')).toEqual([
      { name: "Greg" },
    ]);
  });
  it("does not extract fenced JSON from prose", () => {
    const parser = new JsonParser();
    expect(() =>
      parser.parse('Here is JSON:\n```json\n{"name":"Greg"}\n```'),
    ).toThrow(LlmExeError);
  });
  describe("match: extract", () => {
    it("extracts a JSON object from surrounding text", () => {
      const parser = new JsonParser({ match: "extract" });
      expect(parser.parse('Here is JSON: {"name":"Greg"}')).toEqual({
        name: "Greg",
      });
    });
    it("extracts a JSON array from surrounding text", () => {
      const parser = new JsonParser({ match: "extract" });
      expect(parser.parse('Results: [{"name":"Greg"}]')).toEqual([
        { name: "Greg" },
      ]);
    });
    it("extracts fenced JSON from surrounding text", () => {
      const parser = new JsonParser({ match: "extract" });
      expect(
        parser.parse('Here is JSON:\n```json\n{"name":"Greg"}\n```'),
      ).toEqual({ name: "Greg" });
    });
    it("keeps nested objects and arrays as one match", () => {
      const parser = new JsonParser({ match: "extract" });
      expect(parser.parse('Result: {"outer":{"inner":[{"x":1}]}}')).toEqual({
        outer: { inner: [{ x: 1 }] },
      });
    });
    it("throws when multiple JSON values are found", () => {
      const parser = new JsonParser({ match: "extract" });
      try {
        parser.parse('First: {"a":1}. Second: {"b":2}.');
        throw new Error("Expected an error to be thrown");
      } catch (e) {
        expect(e).toBeInstanceOf(LlmExeError);
        expect((e as LlmExeError).context).toMatchObject({
          reason: "ambiguous_json_match",
          expected: "one JSON object or array",
          match: "extract",
          matchCount: 2,
        });
      }
    });
    it("throws when no JSON value is found", () => {
      const parser = new JsonParser({ match: "extract" });
      try {
        parser.parse("not json");
        throw new Error("Expected an error to be thrown");
      } catch (e) {
        expect(e).toBeInstanceOf(LlmExeError);
        expect((e as LlmExeError).context).toMatchObject({
          reason: "no_json_value",
          expected: "JSON object or array",
          match: "extract",
        });
      }
    });
    it("validates schema after extraction", () => {
      const schema = defineSchema({
        type: "object",
        properties: {
          name: { type: "string" },
        },
        required: ["name"],
        additionalProperties: false,
      });
      const parser = new JsonParser({ schema, match: "extract" });
      expect(parser.parse('Here is JSON: {"name":"Greg"}')).toEqual({
        name: "Greg",
      });
      expect(() => parser.parse('Here is JSON: {"age":25}')).toThrow(
        LlmExeError,
      );
    });
  });
  it("rejects exact-response non-json fenced blocks as invalid JSON", () => {
    const parser = new JsonParser();
    try {
      parser.parse('```ts\n{"name":"Greg"}\n```');
      throw new Error("Expected an error to be thrown");
    } catch (e) {
      expect(e).toBeInstanceOf(LlmExeError);
      expect((e as LlmExeError).code).toEqual("parser.parse_failed");
      expect((e as LlmExeError).context).toMatchObject({
        operation: "JsonParser.parse",
        parser: "json",
        reason: "invalid_json",
      });
      expect((e as Error & { cause?: unknown }).cause).toBeInstanceOf(
        SyntaxError,
      );
    }
  });
  it("throws parser.parse_failed for runtime null", () => {
    const parser = new JsonParser();
    expect(() => parser.parse(null as any)).toThrow(LlmExeError);
  });
  it("throws parser.parse_failed for runtime class instances", () => {
    class Example {
      value = "x";
    }
    const parser = new JsonParser();
    expect(() => parser.parse(new Example() as any)).toThrow(LlmExeError);
  });

  describe("nested and array structures", () => {
    it("returns parsed array for top-level array JSON", () => {
      const parser = new JsonParser();
      expect(parser.parse("[1, 2, 3]")).toEqual([1, 2, 3]);
    });

    it("returns parsed object for nested structures", () => {
      const parser = new JsonParser();
      const input = JSON.stringify({
        outer: { inner: { deep: [1, { x: "y" }] } },
      });
      expect(parser.parse(input)).toEqual({
        outer: { inner: { deep: [1, { x: "y" }] } },
      });
    });
  });

  describe("markdown-wrapped JSON", () => {
    it("strips ```json ... ``` wrapper before parsing", () => {
      const parser = new JsonParser();
      const input = '```json\n{"a": 1, "b": "two"}\n```';
      expect(parser.parse(input)).toEqual({ a: 1, b: "two" });
    });

    it("strips wrapper with extra whitespace around content", () => {
      const parser = new JsonParser();
      const input = '```json\n   {"a": 1}   \n```';
      expect(parser.parse(input)).toEqual({ a: 1 });
    });

    it("strips a plain ``` fence with no language tag", () => {
      const parser = new JsonParser();
      const input = '```\n{"a": 1}\n```';
      expect(parser.parse(input)).toEqual({ a: 1 });
    });
  });

  describe("validateSchema strict mode", () => {
    it("throws when required field is missing", () => {
      const schema = defineSchema({
        type: "object",
        properties: {
          name: { type: "string" },
          age: { type: "number" },
        },
        required: ["name", "age"],
        additionalProperties: false,
      });
      const parser = new JsonParser({ schema, validateSchema: true });
      expect(() => parser.parse(JSON.stringify({ name: "Greg" }))).toThrowError(
        /age/,
      );
    });

    it("throws with first error message when multiple validation errors exist", () => {
      const schema = defineSchema({
        type: "object",
        properties: {
          name: { type: "string" },
          age: { type: "number" },
        },
        required: ["name", "age"],
        additionalProperties: false,
      });
      const parser = new JsonParser({ schema, validateSchema: true });
      // Both fields invalid — should throw on the first one
      expect(() =>
        parser.parse(JSON.stringify({ name: 42, age: "old" })),
      ).toThrow();
    });
  });

  // Regression for issue #635. The report claimed that passing a schema with
  // `required` fields WITHOUT `validateSchema: true` would strip unknown keys
  // but silently accept input missing required fields (e.g. `{"age":25}` => `{}`).
  // That described the old default-falsy behavior. The current contract is the
  // opposite: when a schema is provided, validation — including `required` — is
  // ON by default, and only `validateSchema: false` opts back into the
  // filter/default-only path. These tests pin the issue's exact reproduction so
  // the stale behavior cannot silently return.
  describe("issue #635: required enforced by default when schema provided", () => {
    const schema = defineSchema({
      type: "object",
      properties: { name: { type: "string" } },
      required: ["name"],
    });

    it("throws on input missing a required field by default (no validateSchema)", () => {
      const parser = new JsonParser({ schema });
      try {
        parser.parse('{"age": 25}');
        throw new Error("Expected an error to be thrown");
      } catch (e) {
        expect(e).toBeInstanceOf(LlmExeError);
        expect((e as LlmExeError).code).toEqual(
          "parser.schema_validation_failed",
        );
        expect((e as LlmExeError).message).toMatch(/name/);
        expect((e as LlmExeError).context).toMatchObject({
          operation: "JsonParser.parse",
          parser: "json",
        });
      }
    });

    it("does NOT silently return a partial/empty object by default", () => {
      const parser = new JsonParser({ schema });
      // The bug report's claimed `=> {}` outcome must never happen by default.
      expect(() => parser.parse('{"age": 25}')).toThrow(LlmExeError);
    });

    it("only opts back into filter-without-required when validateSchema: false", () => {
      const parser = new JsonParser({ schema, validateSchema: false });
      // Explicit opt-out: unknown keys stripped, missing required NOT flagged.
      expect(parser.parse('{"age": 25}')).toEqual({});
    });

    it("validateSchema: true matches the default (required enforced)", () => {
      const parser = new JsonParser({ schema, validateSchema: true });
      expect(() => parser.parse('{"age": 25}')).toThrow(LlmExeError);
    });

    it("accepts input that satisfies the required field by default", () => {
      const parser = new JsonParser({ schema });
      expect(parser.parse('{"name": "Greg"}')).toEqual({ name: "Greg" });
    });
  });

  // Issue #1052: pins the validateSchema: false caveats documented on
  // JsonParser.parse. The result can contradict FromSchema<S>.
  describe("issue #1052: validateSchema: false result may not match the schema type", () => {
    const schema = defineSchema({
      type: "object",
      properties: {
        score: { type: "number" },
        label: { type: "string", enum: ["pos", "neg"] },
      },
      required: ["score", "label"],
      additionalProperties: false,
    });

    it("turns a non-numeric number value into NaN and passes an out-of-enum value through", () => {
      const parser = new JsonParser({ schema, validateSchema: false });
      const result = parser.parse('{"score":"high","label":"meh"}');
      expect(result).toEqual({ score: NaN, label: "meh" });
      expect(JSON.stringify(result)).toBe('{"score":null,"label":"meh"}');
    });

    it("leaves out a missing required key", () => {
      const parser = new JsonParser({ schema, validateSchema: false });
      expect(parser.parse('{"score":1}')).toEqual({ score: 1 });
    });

    it("turns an array root into {} for an object schema", () => {
      const parser = new JsonParser({ schema, validateSchema: false });
      expect(parser.parse("[1,2]")).toEqual({});
    });

    it("keeps defaults when an array root is parsed against an object schema", () => {
      const withDefault = defineSchema({
        type: "object",
        properties: { label: { type: "string", default: "pos" } },
      });
      const parser = new JsonParser({
        schema: withDefault,
        validateSchema: false,
      });
      expect(parser.parse("[1,2]")).toEqual({ label: "pos" });
    });

    it("turns null on a nullable number property into NaN", () => {
      const nullable = defineSchema({
        type: "object",
        properties: { score: { type: ["number", "null"] } },
      });
      const parser = new JsonParser({ schema: nullable, validateSchema: false });
      expect(parser.parse('{"score":null}')).toEqual({ score: NaN });
    });

    it("drops keys not in properties even without additionalProperties: false", () => {
      // defineSchema always sets additionalProperties: false, so use a plain schema.
      const openSchema = {
        type: "object",
        properties: { score: { type: "number" } },
      } as const;
      const parser = new JsonParser({ schema: openSchema, validateSchema: false });
      expect(parser.parse('{"score":1,"extra":"x"}')).toEqual({ score: 1 });
    });

    it("rejects all three issue inputs when validation is on (default)", () => {
      const parser = new JsonParser({ schema });
      for (const input of [
        '{"score":"high","label":"meh"}',
        '{"score":1}',
        "[1,2]",
      ]) {
        expect(() => parser.parse(input)).toThrow(LlmExeError);
      }
    });
  });

  describe("extract: JSON-in-string brace-walker edge cases", () => {
    it("ignores braces nested inside JSON string values (escaped quotes)", () => {
      // The string value contains escaped quotes — exercises the escape-mode
      // branches of findBalancedJsonEnd.
      const parser = new JsonParser({ match: "extract" });
      const input = 'Result: {"q":"say \\"hi\\" {to {them}}"} done';
      expect(parser.parse(input)).toEqual({ q: 'say "hi" {to {them}}' });
    });

    it("skips an unbalanced opening brace without an end", () => {
      // The opening { never closes — findBalancedJsonEnd returns undefined and
      // the loop moves on. The second {a:1} is a valid candidate.
      const parser = new JsonParser({ match: "extract" });
      expect(parser.parse('Start: { but then {"a":1}')).toEqual({ a: 1 });
    });

    it("skips mismatched bracket pairs (e.g. opens { but tries to close ])", () => {
      // The { is never matched by a }, so findBalancedJsonEnd returns undefined
      // and we fall through to the no-json-value path.
      const parser = new JsonParser({ match: "extract" });
      expect(() => parser.parse('Bad: {"a":1]')).toThrow(LlmExeError);
    });

    it("skips braces in surrounding text when extraction runs", () => {
      // The bare `{` near 'set' has no closer; the real object after that does.
      const parser = new JsonParser({ match: "extract" });
      expect(parser.parse('open { set then {"b":2} end')).toEqual({ b: 2 });
    });

    it.each([
      ['Here: {name: "x", tags: ["a","b"]}'],
      ['Result: {"user": {"id": 1}, "ok": true,}'],
    ])(
      "does not return an inner fragment of a malformed outer span: %s",
      (input) => {
        const parser = new JsonParser({ match: "extract" });
        expect(() => parser.parse(input)).toThrow(
          expect.objectContaining({
            code: "parser.parse_failed",
            context: expect.objectContaining({
              reason: "no_json_value",
              match: "extract",
            }),
          }),
        );
      },
    );

    it("does not let a matching inner fragment pass schema validation", () => {
      const schema = defineSchema({
        type: "object",
        properties: { id: { type: "number" } },
        required: ["id"],
      });
      const parser = new JsonParser({ schema, match: "extract" });
      expect(() =>
        parser.parse('Result: {"user": {"id": 1}, "ok": true,}'),
      ).toThrow(LlmExeError);
    });

    it("still extracts valid JSON after a malformed balanced span", () => {
      const parser = new JsonParser({ match: "extract" });
      expect(parser.parse('Note [see below]: {"a":1}')).toEqual({ a: 1 });
    });
  });

  describe("extract: truncated JSON (#933)", () => {
    it.each([
      ['{"user": {"name":"A"}, "items": [1,2'],
      ['{"a": {"b":1}'],
      ['Sure: {"order": {"id": 7}, "total": 12'],
      ['[1, {"a":1}, 2'],
      ['Here: {"a":1} and {"b": '],
      ['Here: {"a":1} and {'],
      ['{"a": {"b":1}, "c": "hel'],
      ['{"a": {"b":1}, "c": "x\\'],
      ['{"a": {"b":1}, "c": tr'],
      ['{"a": {"b":1}, "c": -'],
      ['{"a": {"b":1}, "c": 1.'],
    ])("throws truncated_json instead of returning a fragment: %s", (input) => {
      const parser = new JsonParser({ match: "extract" });
      expect(() => parser.parse(input)).toThrow(
        expect.objectContaining({
          code: "parser.parse_failed",
          context: expect.objectContaining({
            reason: "truncated_json",
            match: "extract",
            inputLength: input.length,
          }),
        }),
      );
    });

    it("does not let a schema-matching inner object through", () => {
      const schema = defineSchema({
        type: "object",
        properties: { id: { type: "number" } },
        required: ["id"],
      });
      const parser = new JsonParser({ schema, match: "extract" });
      expect(() =>
        parser.parse('Sure: {"order": {"id": 7}, "total": 12'),
      ).toThrow(
        expect.objectContaining({
          context: expect.objectContaining({ reason: "truncated_json" }),
        }),
      );
    });

    it("still skips a stray bracket in prose that is not JSON", () => {
      const parser = new JsonParser({ match: "extract" });
      expect(parser.parse('Start: { but then {"a":1}')).toEqual({ a: 1 });
      expect(parser.parse('See [ note: {"a":1}')).toEqual({ a: 1 });
    });

    it.each([
      ['Values in [0,1): {"a":1}'],
      ['Range [0, 10) gives {"a":1}'],
      ['Scores [1, 2, then {"a":1}'],
      ['Open { "quoted" text, see {"a":1}'],
    ])(
      "does not treat an unclosed bracket in prose as truncation: %s",
      (input) => {
        const parser = new JsonParser({ match: "extract" });
        expect(parser.parse(input)).toEqual({ a: 1 });
      },
    );

    it("leaves exact mode unchanged (invalid_json)", () => {
      const parser = new JsonParser();
      expect(() => parser.parse('{"a": {"b":1}')).toThrow(
        expect.objectContaining({
          context: expect.objectContaining({ reason: "invalid_json" }),
        }),
      );
    });
  });
});
