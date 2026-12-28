import { BaseParser } from "../_base";
import { LlmExeError } from "@/errors";
import { isDebugEnabled } from "@/utils/modules/debug";

const BOOLEAN_VALUES = ["true", "false", "yes", "no", "y", "n", "1", "0"];
const TRUTHY_VALUES = new Set(["true", "yes", "y", "1"]);
const FALSY_VALUES = new Set(["false", "no", "n", "0"]);
const MAX_ERROR_INPUT_EXCERPT_LENGTH = 500;
// A hyphen, slash, apostrophe or "." between two word characters joins them
// into one word, so "n/a", "y-axis", "false-positive", "1.5" and "y'all"
// contain no token, while trailing punctuation as in "Yes." still ends one.
const BOOLEAN_TOKEN_PATTERN =
  /(?<![\p{L}\p{N}_]|[\p{L}\p{N}_][-\u2010\u2011/'\u2019.])(?:true|false|yes|no|y|n|1|0)(?![\p{L}\p{N}_]|[-\u2010\u2011/'\u2019.][\p{L}\p{N}_])/giu;

export type BooleanParserMatch = "exact" | "extract";

export interface BooleanParserOptions {
  match?: BooleanParserMatch;
}

/**
 * v3 parser contract:
 * Category: strict
 * Mode: exact
 *
 * Accepts only documented boolean literals after trim/lowercase.
 * Returns true/false only when input is recognized. Pass match: "extract" to
 * extract one documented boolean literal from surrounding text.
 * Throws LlmExeError(parser.parse_failed) for empty or unrecognized input. In
 * exact mode, input that contains a boolean word (true/false/yes/no) plus
 * other text throws with reason "not_exact" (with a resolution hint when
 * extract mode would succeed).
 * Invalid input types throw LlmExeError(parser.invalid_input).
 * Error context does not include input content unless LLM_EXE_DEBUG is enabled.
 *
 */
export class BooleanParser extends BaseParser<boolean> {
  private match: BooleanParserMatch;

  constructor(options?: BooleanParserOptions) {
    super("boolean");
    this.match = options?.match ?? "exact";
  }

  private getInputErrorContext(text: string) {
    const context: {
      inputLength: number;
      inputExcerpt?: string;
      inputExcerptTruncated?: boolean;
    } = {
      inputLength: text.length,
    };

    if (isDebugEnabled()) {
      const truncated = text.length > MAX_ERROR_INPUT_EXCERPT_LENGTH;
      context.inputExcerpt = truncated
        ? text.slice(0, MAX_ERROR_INPUT_EXCERPT_LENGTH)
        : text;
      context.inputExcerptTruncated = truncated;
    }

    return context;
  }

  parse(text: string, _attributes?: Record<string, any>) {
    if (typeof text !== "string") {
      throw new LlmExeError(
        `Invalid input. Expected string. Received ${text === null ? "null" : Array.isArray(text) ? "array" : typeof text}.`,
        {
          code: "parser.invalid_input",
          context: {
            operation: "BooleanParser.parse",
            parser: "boolean",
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

    const clean = text.toLowerCase().trim();
    if (!clean) {
      throw new LlmExeError(`No boolean value found in input.`, {
        code: "parser.parse_failed",
        context: {
          operation: "BooleanParser.parse",
          parser: "boolean",
          reason: "empty_input",
          expected: BOOLEAN_VALUES,
          ...this.getInputErrorContext(text),
        },
      });
    }

    if (TRUTHY_VALUES.has(clean)) {
      return true;
    }
    if (FALSY_VALUES.has(clean)) {
      return false;
    }

    const matches = Array.from(
      text.toLowerCase().matchAll(BOOLEAN_TOKEN_PATTERN),
    ).map((match) => match[0]);
    const values = Array.from(
      new Set(
        matches.map((match) => {
          if (TRUTHY_VALUES.has(match)) return true;
          return false;
        }),
      ),
    );

    if (this.match === "extract") {
      if (values.length === 1) {
        return values[0];
      }

      if (values.length > 1) {
        throw new LlmExeError(`Multiple boolean values found in input.`, {
          code: "parser.parse_failed",
          context: {
            operation: "BooleanParser.parse",
            parser: "boolean",
            reason: "ambiguous_boolean",
            expected: "one boolean value",
            match: this.match,
            matchCount: matches.length,
            ...this.getInputErrorContext(text),
          },
        });
      }
    }

    // Exact mode with a boolean word in the input (e.g. "Yes."): say so,
    // rather than "No boolean value found", and point to extract mode. Single
    // letters and digits alone ("Step 0 failed") don't count, because extract
    // mode would return a wrong answer for them.
    if (matches.some((match) => match.length > 1)) {
      // Only suggest extract mode when it would find exactly one value.
      const resolution =
        values.length === 1
          ? 'The input has text around the boolean. Use createParser("boolean", { match: "extract" }) to pull the boolean out of surrounding text.'
          : undefined;
      const message = resolution
        ? `Input is not an exact boolean value. ${resolution}`
        : `Input is not an exact boolean value.`;
      throw new LlmExeError(message, {
        code: "parser.parse_failed",
        context: {
          operation: "BooleanParser.parse",
          parser: "boolean",
          reason: "not_exact",
          expected: BOOLEAN_VALUES,
          match: this.match,
          matchCount: matches.length,
          ...(resolution !== undefined ? { resolution } : {}),
          ...this.getInputErrorContext(text),
        },
      });
    }

    throw new LlmExeError(`No boolean value found in input.`, {
      code: "parser.parse_failed",
      context: {
        operation: "BooleanParser.parse",
        parser: "boolean",
        reason: "unrecognized_boolean",
        expected: BOOLEAN_VALUES,
        match: this.match,
        ...this.getInputErrorContext(text),
      },
    });
  }
}
