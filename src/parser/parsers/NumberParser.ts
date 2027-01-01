import { BaseParser } from "../_base";
import { isFinite } from "@/utils/modules/isFinite";
import { toNumber } from "@/utils/modules/toNumber";
import { LlmExeError } from "@/errors";

export type NumberParserMatch = "exact" | "extract";

export interface NumberParserOptions {
  match?: NumberParserMatch;
}

// A thousands group can't start right after "<digit>," or "10,20,300" would
// tokenize as 10 and 20,300 instead of three list items.
// When a unit or another dot follows a number, the pattern backtracks to a
// shorter prefix ("2.5GB" matches "2", "1,234k" matches "1", "4.0.1" matches
// "4.0"). Group 3 captures the cut-off ".<digit>" or ",<3 digits>" so
// findNumericTokens can reject that prefix.
// The sign can be a Unicode minus ("\u22125") and can come before a currency
// symbol ("-$5").
const NUMERIC_TOKEN_PATTERN =
  /(^|[^\w.])((?:[+\-\u2212]\p{Sc}?)?(?:(?:(?<!\d,)\d{1,3}(?:,\d{3})+|\d+)(?:\.\d+)?|\.\d+)(?:[eE][+-]?\d+)?)(?![\w])(?=(\.\d|,\d{3}(?!\d))?)/gu;
const EXACT_NUMERIC_PATTERN =
  /^[+-]?(?:(?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d+)?|\.\d+)(?:[eE][+-]?\d+)?$/;

// A truncated token still counts toward the number of values, so
// "took 1.5s for 3 items" stays ambiguous, but it is never returned on its own.
function findNumericTokens(text: string): string[] {
  const matches = Array.from(text.matchAll(NUMERIC_TOKEN_PATTERN));
  if (matches.length === 1 && matches[0][3] !== undefined) {
    return [];
  }
  return matches.map((match) =>
    match[2].replace("\u2212", "-").replace(/\p{Sc}/u, ""),
  );
}

/**
 * v3 parser contract:
 * Category: extractor
 * Mode: numeric token extraction
 *
 * Extracts one documented numeric token from text. Pass match: "exact" to
 * require the input to consist of exactly one numeric token (after trim) with
 * no surrounding prose.
 *
 * Throws LlmExeError(parser.parse_failed) for empty input, no numeric token,
 * multiple numeric tokens, invalid conversion. In exact mode, input that
 * contains a number plus other text throws with reason "not_exact" (with a
 * resolution hint when extract mode would succeed); input with no number
 * throws with reason "no_numeric_value". Invalid input type throws
 * LlmExeError(parser.invalid_input).
 */
export class NumberParser extends BaseParser<number> {
  private match: NumberParserMatch;

  constructor(options?: NumberParserOptions) {
    super("number");
    this.match = options?.match ?? "extract";
  }

  parse(text: string, _attributes?: Record<string, any>) {
    if (typeof text !== "string") {
      throw new LlmExeError(
        `Invalid input. Expected string. Received ${text === null ? "null" : Array.isArray(text) ? "array" : typeof text}.`,
        {
          code: "parser.invalid_input",
          context: {
            operation: "NumberParser.parse",
            parser: "number",
            reason: "invalid_input_type",
            expected: "string",
            received:
              text === null
                ? "null"
                : Array.isArray(text)
                  ? "array"
                  : typeof text,
          },
        },
      );
    }

    if (text.trim() === "") {
      throw new LlmExeError(`No numeric value found in input.`, {
        code: "parser.parse_failed",
        context: {
          operation: "NumberParser.parse",
          parser: "number",
          reason: "empty_input",
          expected: "number",
          inputLength: text.length,
        },
      });
    }

    if (this.match === "exact") {
      const trimmed = text.trim();
      if (!EXACT_NUMERIC_PATTERN.test(trimmed)) {
        // Tell "a number surrounded by other text" apart from "no number".
        const tokenCount = findNumericTokens(text).length;
        // Only suggest extract mode when it would find exactly one number.
        const resolution =
          tokenCount === 1
            ? 'The input has text around the number. Use createParser("number", { match: "extract" }) to pull the number out of surrounding text.'
            : undefined;
        // Surface the hint in the message too; most users only read e.message.
        const message = resolution
          ? `Input is not an exact numeric value. ${resolution}`
          : `Input is not an exact numeric value.`;
        throw new LlmExeError(message, {
          code: "parser.parse_failed",
          context: {
            operation: "NumberParser.parse",
            parser: "number",
            reason: tokenCount > 0 ? "not_exact" : "no_numeric_value",
            expected: "exact number",
            match: this.match,
            inputLength: text.length,
            ...(tokenCount > 0 ? { matchCount: tokenCount } : {}),
            ...(resolution !== undefined ? { resolution } : {}),
          },
        });
      }

      const value = toNumber(trimmed.replace(/,/g, ""));
      // A token like "1e400" passes the pattern but overflows to Infinity.
      if (!isFinite(value)) {
        throw new LlmExeError(`Invalid numeric value found in input.`, {
          code: "parser.parse_failed",
          context: {
            operation: "NumberParser.parse",
            parser: "number",
            reason: "invalid_number",
            expected: "finite number",
            match: this.match,
            inputLength: text.length,
          },
        });
      }
      return value;
    }

    const matches = findNumericTokens(text);

    if (matches.length === 0) {
      throw new LlmExeError(`No numeric value found in input.`, {
        code: "parser.parse_failed",
        context: {
          operation: "NumberParser.parse",
          parser: "number",
          reason: "no_numeric_value",
          expected: "number",
          match: this.match,
          inputLength: text.length,
        },
      });
    }

    if (matches.length > 1) {
      throw new LlmExeError(`Multiple numeric values found in input.`, {
        code: "parser.parse_failed",
        context: {
          operation: "NumberParser.parse",
          parser: "number",
          reason: "ambiguous_number",
          expected: "one numeric value",
          match: this.match,
          inputLength: text.length,
          matchCount: matches.length,
        },
      });
    }

    const value = toNumber(matches[0].replace(/,/g, ""));
    // A token like "1e400" passes the pattern but overflows to Infinity.
    if (!isFinite(value)) {
      throw new LlmExeError(`Invalid numeric value found in input.`, {
        code: "parser.parse_failed",
        context: {
          operation: "NumberParser.parse",
          parser: "number",
          reason: "invalid_number",
          expected: "finite number",
          match: this.match,
          inputLength: text.length,
        },
      });
    }

    return value;
  }
}
