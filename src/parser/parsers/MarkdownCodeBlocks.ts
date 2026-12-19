import { BaseParser } from "../_base";
import { LlmExeError } from "@/errors";

interface Fence {
  char: "`" | "~";
  length: number;
  indent: number;
}

// Lines are scanned by hand instead of with a regex so a long run of
// backticks can't trigger catastrophic backtracking.
function isBlank(char: string | undefined): boolean {
  return char === " " || char === "\t";
}

function countLeadingWhitespace(line: string): number {
  let i = 0;
  while (i < line.length && isBlank(line[i])) i++;
  return i;
}

function endBeforeTrailingWhitespace(line: string): number {
  let end = line.length;
  while (end > 0 && isBlank(line[end - 1])) end--;
  return end;
}

function parseOpeningFence(
  line: string,
): { fence: Fence; language: string } | null {
  const indent = countLeadingWhitespace(line);
  const char = line[indent];
  if (char !== "`" && char !== "~") return null;
  let end = indent;
  while (end < line.length && line[end] === char) end++;
  const length = end - indent;
  if (length < 3) return null;
  const info = line.slice(end).trim();
  // CommonMark: a backtick fence's info string can't contain a backtick, which
  // keeps an inline span like "```code``` at line start" from opening a block.
  if (char === "`" && info.includes("`")) return null;
  return { fence: { char, length, indent }, language: info.split(/\s/)[0] };
}

const GLUED_FENCE_LANGUAGE = /^[\w+#.-]*$/;

// LLMs sometimes glue the opening fence to prose ("Here it is: ```json").
// Accept that only for backticks (the old regex never matched tildes, and
// prose like "Wait for it~~~" is common), and only when the fence ends the
// line with at most a one-word language, so prose that mentions ``` or a
// stringified JSON body doesn't open a block.
function parseGluedOpeningFence(
  line: string,
): { fence: Fence; language: string } | null {
  const end = endBeforeTrailingWhitespace(line);
  let start = end;
  while (
    start > 0 &&
    line[start - 1] !== "`" &&
    line[start - 1] !== "~" &&
    !isBlank(line[start - 1])
  ) {
    start--;
  }
  const language = line.slice(start, end);
  const char = line[start - 1];
  if (char !== "`" || !GLUED_FENCE_LANGUAGE.test(language)) {
    return null;
  }
  let runStart = start - 1;
  while (runStart > 0 && line[runStart - 1] === char) runStart--;
  const length = start - runStart;
  if (length < 3) return null;
  // An earlier run of the same length means this run closes an inline span
  // ("wrap it like ```x```"), the way CommonMark pairs code spans.
  for (let i = 0; i < runStart; ) {
    if (line[i] !== char) {
      i++;
      continue;
    }
    const runBegin = i;
    while (i < runStart && line[i] === char) i++;
    if (i - runBegin === length) return null;
  }
  return { fence: { char, length, indent: 0 }, language };
}

// Returns the text before the closing fence, or null when the line doesn't
// close the block. A line that only holds the fence returns whitespace.
function matchClosingFence(line: string, fence: Fence): string | null {
  const end = endBeforeTrailingWhitespace(line);
  let start = end;
  while (start > 0 && line[start - 1] === fence.char) start--;
  if (end - start < fence.length) return null;
  return line.slice(0, start);
}

// CommonMark removes up to the opening fence's indentation from each code line,
// so a block nested in a list item keeps its own relative indentation.
function stripIndent(line: string, indent: number): string {
  return line.slice(Math.min(indent, countLeadingWhitespace(line)));
}

/**
 * v3 parser contract:
 * Category: collector
 * Mode: markdown fenced block collection
 *
 * Accepts text containing zero or more complete fenced code blocks.
 * Returns all complete blocks in source order.
 * Returns [] when no complete block exists.
 * Throws LlmExeError(parser.parse_failed) for invalid input type or malformed
 * fence structure. Does not unwrap stringified JSON.
 *
 * Fences follow CommonMark: a line starting with 3+ backticks or tildes opens
 * a block, `language` is the first word of the info string, and the block
 * closes at a line of the same character at least as long. Two non-CommonMark
 * forms that LLMs emit are also accepted: an opening backtick fence glued to
 * the end of a prose line ("Here it is: ```json") and a closing fence glued to
 * the end of the last code line ("}```").
 */
export class MarkdownCodeBlocksParser extends BaseParser<
  { language: string; code: string }[]
> {
  constructor() {
    super("markdownCodeBlocks");
  }
  parse(input: string, _attributes?: Record<string, any>) {
    if (typeof input !== "string") {
      throw new LlmExeError(
        `Invalid input. Expected string. Received ${input === null ? "null" : Array.isArray(input) ? "array" : typeof input}.`,
        {
          code: "parser.invalid_input",
          context: {
            operation: "MarkdownCodeBlocksParser.parse",
            parser: "markdownCodeBlocks",
            reason: "invalid_input_type",
            expected: "string",
            received: input === null ? "null" : Array.isArray(input) ? "array" : typeof input,
          },
        }
      );
    }

    const out: { code: string; language: string }[] = [];
    const lines = input.split("\n");
    let open: { fence: Fence; language: string; code: string } | null = null;

    for (let i = 0; i < lines.length; i++) {
      const rawLine = lines[i];
      const line = rawLine.endsWith("\r") ? rawLine.slice(0, -1) : rawLine;

      if (!open) {
        const opening = parseOpeningFence(line) ?? parseGluedOpeningFence(line);
        if (opening) {
          open = { ...opening, code: "" };
        }
        continue;
      }

      const beforeFence = matchClosingFence(line, open.fence);
      if (beforeFence !== null) {
        if (beforeFence.trim() !== "") {
          open.code += stripIndent(beforeFence, open.fence.indent);
        }
        out.push({ language: open.language, code: open.code });
        open = null;
        continue;
      }

      const lineEnding = i < lines.length - 1 ? "\n" : "";
      open.code += stripIndent(rawLine, open.fence.indent) + lineEnding;
    }

    if (open) {
      throw new LlmExeError(`Malformed markdown code block.`, {
        code: "parser.parse_failed",
        context: {
          operation: "MarkdownCodeBlocksParser.parse",
          parser: "markdownCodeBlocks",
          reason: "malformed_code_block",
          inputLength: input.length,
        },
      });
    }

    return out;
  }
}
