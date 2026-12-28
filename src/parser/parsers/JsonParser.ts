import { BaseParserWithJson } from "../_base";
import { FromSchema, JSONSchema } from "json-schema-to-ts";
import { JsonParserOptions } from "@/types";
import {
  applyParserSchemaDefaultsAndFilter,
  enforceParserSchema,
  validateParserSchema,
} from "../_utils";
import { LlmExeError } from "@/errors";

export type JsonParserInput = string | Record<string, unknown> | unknown[];
type JsonParserOutput<S extends JSONSchema | undefined> = S extends JSONSchema
  ? FromSchema<S>
  : Record<string, any>;
type JsonCandidate = {
  parsed: unknown;
};

function isPlainObject(value: unknown): value is Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    return false;
  }

  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

function normalizeExactResponseJsonText(input: string) {
  const trimmed = input.trim();
  const fenceMatch = trimmed.match(
    /^```([a-zA-Z]*)[^\S\r\n]*\r?\n([\s\S]*)```$/,
  );

  if (!fenceMatch) {
    return trimmed;
  }

  const [, language, body] = fenceMatch;
  if (language && language.toLowerCase() !== "json") {
    return trimmed;
  }

  return body.trim();
}

function findBalancedJsonEnd(input: string, start: number) {
  const first = input[start];
  const stack = first === "{" ? ["}"] : first === "[" ? ["]"] : [];
  let inString = false;
  let escaping = false;

  for (let index = start + 1; index < input.length; index += 1) {
    const char = input[index];

    if (inString) {
      if (escaping) {
        escaping = false;
      } else if (char === "\\") {
        escaping = true;
      } else if (char === '"') {
        inString = false;
      }
      continue;
    }

    if (char === '"') {
      inString = true;
      continue;
    }

    if (char === "{" || char === "[") {
      stack.push(char === "{" ? "}" : "]");
      continue;
    }

    if (char !== "}" && char !== "]") {
      continue;
    }

    if (stack[stack.length - 1] !== char) {
      return undefined;
    }

    stack.pop();
    if (stack.length === 0) {
      return index;
    }
  }

  return undefined;
}

function extractJsonCandidates(input: string): JsonCandidate[] {
  const candidates: JsonCandidate[] = [];

  for (let index = 0; index < input.length; index += 1) {
    const char = input[index];
    if (char !== "{" && char !== "[") {
      continue;
    }

    const end = findBalancedJsonEnd(input, index);
    if (end === undefined) {
      continue;
    }

    const candidate = input.slice(index, end + 1);
    try {
      candidates.push({
        parsed: JSON.parse(candidate),
      });
    } catch {
      // Balanced braces can still contain non-JSON content. Skip the whole
      // span rather than descending into it, so a malformed outer object
      // never yields one of its inner fragments.
    }
    index = end;
  }

  return candidates;
}

/**
 * True when some `{` or `[` in the input never closes, which is what a
 * response cut off at max_tokens looks like. Extract mode would then return a
 * nested or partial value, so the error must not suggest it.
 */
function hasUnclosedJsonOpener(input: string): boolean {
  for (let index = 0; index < input.length; index += 1) {
    const char = input[index];
    if (char !== "{" && char !== "[") {
      continue;
    }

    const end = findBalancedJsonEnd(input, index);
    if (end === undefined) {
      return true;
    }
    index = end;
  }

  return false;
}

// One complete JSON token (or whitespace). Numbers are matched loosely: the
// question is only whether text could be JSON, not whether it is valid.
const JSON_TOKEN =
  /\s+|"(?:[^"\\]|\\.)*"|-?\d[\d.eE+-]*|true|false|null|[{}[\],:]/y;

// A token cut off at the end of input: an open string, a lone minus sign, or
// the start of true/false/null.
const PARTIAL_JSON_TOKEN =
  /^(?:"(?:[^"\\]|\\.)*\\?|-|t(?:r(?:u)?)?|f(?:a(?:l(?:s)?)?)?|n(?:u(?:l)?)?)$/;

/**
 * True when `text` holds only JSON tokens up to the end of input, so it could
 * be the start of a JSON value that was cut off. Prose such as `[0, 10) gives`
 * or `{ but then` fails this check.
 */
function isJsonPrefix(text: string): boolean {
  const token = new RegExp(JSON_TOKEN);
  let position = 0;
  while (position < text.length) {
    token.lastIndex = position;
    if (!token.exec(text)) {
      return PARTIAL_JSON_TOKEN.test(text.slice(position));
    }
    position = token.lastIndex;
  }
  return true;
}

/**
 * True when some `{` or `[` never closes and everything from it to the end of
 * input is JSON, i.e. a JSON value cut off mid-way, typically by max_tokens.
 * A bracket in prose (`{ but then`, `[0, 1)`) is not counted, so extract mode
 * can still skip it.
 */
function hasTruncatedJsonOpener(input: string): boolean {
  for (let index = 0; index < input.length; index += 1) {
    const char = input[index];
    if (char !== "{" && char !== "[") {
      continue;
    }

    const end = findBalancedJsonEnd(input, index);
    if (end !== undefined) {
      index = end;
      continue;
    }

    if (isJsonPrefix(input.slice(index))) {
      return true;
    }
  }

  return false;
}

/**
 * Reads the numeric offset from a JSON.parse SyntaxError message, if present.
 * Only the number is kept: newer engines embed a snippet of the raw input in
 * the message, which must not leak into error context. `offset` maps the
 * position from the normalized (trimmed / unfenced) text back to the input.
 */
function getJsonSyntaxErrorPosition(
  cause: unknown,
  offset: number,
): number | undefined {
  if (!(cause instanceof Error)) return undefined;
  const match = /\bposition (\d+)\b/.exec(cause.message);
  return match ? Number(match[1]) + offset : undefined;
}

export class JsonParser<
  S extends JSONSchema | undefined = undefined,
> extends BaseParserWithJson<S, JsonParserOutput<S>, JsonParserInput> {
  private shouldValidateSchema: boolean;
  private match: JsonParserOptions<S>["match"];

  constructor(options: JsonParserOptions<S> = {}) {
    super("json", options);
    this.match = options.match ?? "exact";
    this.shouldValidateSchema =
      !!options.schema && options.validateSchema !== false;
  }

  /**
   * v3 parser contract:
   * Category: strict
   * Mode: exact
   *
   * Parses strict JSON object/array output by default. Pass match: "extract"
   * to extract one JSON object or array from surrounding text. Invalid JSON,
   * empty input, JSON primitives, and non-plain runtime objects throw typed parser errors.
   * Schema validation is on by default when a schema is provided unless
   * validateSchema: false is explicitly set.
   *
   * With validateSchema: false, keys not listed in the schema's properties are
   * dropped (even without additionalProperties: false), "true"/"false" strings
   * on boolean properties become booleans, and defaults are applied. Nothing
   * is checked, so the result can contradict FromSchema<S>:
   * - a number/integer property that isn't a number or numeric string becomes
   *   NaN, including null on a nullable property (JSON.stringify prints NaN as
   *   null)
   * - other mistyped or out-of-enum values pass through unchanged
   * - a missing required key with no default is left out
   * - an array root parsed against an object schema becomes {} plus any
   *   defaults
   *
   */
  parse(
    text: JsonParserInput,
    _attributes?: Record<string, any>,
  ): JsonParserOutput<S> {
    let parsed: unknown;
    let inputLength: number | undefined;

    if (typeof text === "string") {
      inputLength = text.length;
      if (text.trim() === "") {
        throw new LlmExeError(`No JSON value found in input.`, {
          code: "parser.parse_failed",
          context: {
            operation: "JsonParser.parse",
            parser: "json",
            reason: "empty_input",
            expected: "JSON object or array",
            inputLength,
          },
        });
      }

      const normalized = normalizeExactResponseJsonText(text);
      try {
        parsed = JSON.parse(normalized);
      } catch (cause) {
        if (this.match === "extract") {
          // A cut-off JSON value contains complete inner values; returning
          // one of them would be silently wrong data (#933).
          if (hasTruncatedJsonOpener(text)) {
            throw new LlmExeError(
              `JSON value in input appears to be truncated (unclosed { or [).`,
              {
                code: "parser.parse_failed",
                context: {
                  operation: "JsonParser.parse",
                  parser: "json",
                  reason: "truncated_json",
                  expected: "JSON object or array",
                  match: this.match,
                  inputLength,
                },
                cause,
              },
            );
          }
          const candidates = extractJsonCandidates(text);

          if (candidates.length === 1) {
            parsed = candidates[0].parsed;
          } else if (candidates.length > 1) {
            throw new LlmExeError(`Multiple JSON values found in input.`, {
              code: "parser.parse_failed",
              context: {
                operation: "JsonParser.parse",
                parser: "json",
                reason: "ambiguous_json_match",
                expected: "one JSON object or array",
                match: this.match,
                inputLength,
                matchCount: candidates.length,
              },
            });
          } else {
            throw new LlmExeError(`No JSON value found in input.`, {
              code: "parser.parse_failed",
              context: {
                operation: "JsonParser.parse",
                parser: "json",
                reason: "no_json_value",
                expected: "JSON object or array",
                match: this.match,
                inputLength,
              },
              cause,
            });
          }
        } else {
          const errorPosition = getJsonSyntaxErrorPosition(
            cause,
            Math.max(0, text.indexOf(normalized)),
          );
          // Only suggest extract mode when it would find exactly one JSON
          // value here, and never for truncated input.
          const resolution =
            !hasUnclosedJsonOpener(text) &&
            extractJsonCandidates(text).length === 1
              ? 'The input has text around the JSON. Use createParser("json", { match: "extract" }) to pull the JSON out of surrounding text.'
              : undefined;
          // Surface the hint in the message too; most users only read e.message.
          const message = resolution
            ? `Invalid JSON input. ${resolution}`
            : `Invalid JSON input.`;
          throw new LlmExeError(message, {
            code: "parser.parse_failed",
            context: {
              operation: "JsonParser.parse",
              parser: "json",
              reason: "invalid_json",
              expected: "JSON object or array",
              inputLength,
              ...(errorPosition !== undefined ? { errorPosition } : {}),
              ...(resolution !== undefined ? { resolution } : {}),
            },
            cause,
          });
        }
      }
    } else if (Array.isArray(text) || isPlainObject(text)) {
      parsed = text;
    } else {
      throw new LlmExeError(
        `Invalid input. Expected JSON string, plain object, or array. Received ${text === null ? "null" : typeof text}.`,
        {
          code: "parser.invalid_input",
          context: {
            operation: "JsonParser.parse",
            parser: "json",
            reason: "invalid_input_type",
            expected: "JSON string, plain object, or array",
            received: text === null ? "null" : typeof text,
          },
        },
      );
    }

    if (!Array.isArray(parsed) && !isPlainObject(parsed)) {
      throw new LlmExeError(`Invalid JSON root type.`, {
        code: "parser.parse_failed",
        context: {
          operation: "JsonParser.parse",
          parser: "json",
          reason: "invalid_json_root_type",
          expected: "JSON object or array",
          received: parsed === null ? "null" : typeof parsed,
          inputLength,
        },
      });
    }

    if (this.schema) {
      if (this.shouldValidateSchema) {
        const valid = validateParserSchema(this.schema, parsed as any);
        if (valid && valid.length) {
          throw new LlmExeError(valid[0].stack, {
            code: "parser.schema_validation_failed",
            context: {
              operation: "JsonParser.parse",
              parser: "json",
              reason: "schema_validation_failed",
              schemaErrors: valid.map((error) => error.stack),
            },
          });
        }
      }
      if (this.shouldValidateSchema) {
        return applyParserSchemaDefaultsAndFilter(
          this.schema,
          parsed,
        ) as JsonParserOutput<S>;
      }
      return enforceParserSchema(this.schema, parsed) as JsonParserOutput<S>;
    }
    return parsed as JsonParserOutput<S>;
  }
}
