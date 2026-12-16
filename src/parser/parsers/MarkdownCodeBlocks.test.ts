import { BaseParser, MarkdownCodeBlocksParser } from "@/parser";
import { LlmExeError } from "@/errors";

/**
 * Tests the MarkdownCodeBlock class
 */
describe("llm-exe:parser/MarkdownCodeBlocks", () => {
  it("creates class with expected properties", () => {
    const parser = new MarkdownCodeBlocksParser();
    expect(parser).toBeInstanceOf(BaseParser);
    expect(parser).toBeInstanceOf(MarkdownCodeBlocksParser);
    expect(parser).toHaveProperty("name");
    expect(parser.name).toEqual("markdownCodeBlocks");
  });

  it("parses simple string correctly", () => {
    const parser = new MarkdownCodeBlocksParser();
    const code = `const input = "test";\n`;
    const language = `typescript`;
    const markdown = `\`\`\`${language}\n${code}\`\`\``;

    expect(parser.parse(`${markdown}\n\n${markdown}`)).toEqual([
      { code, language },
      { code, language },
    ]);
  });

  it("returns correct structure if nothing found", () => {
    const parser = new MarkdownCodeBlocksParser();
    const markdown = `nothing here`;
    expect(parser.parse(markdown)).toEqual([]);
  });

  it("does not unwrap stringified JSON input", () => {
    const parser = new MarkdownCodeBlocksParser();
    const code = `const data = { x: 1 };
`;
    const language = `javascript`;
    const markdown = `\`\`\`${language}\n${code}\`\`\``;

    const jsonInput = JSON.stringify({ result: markdown });

    expect(parser.parse(jsonInput)).toEqual([]);
  });

  it("does not unwrap stringified JSON with multiple code blocks", () => {
    const parser = new MarkdownCodeBlocksParser();
    const code1 = `const x = 1;
`;
    const code2 = `const y = 2;
`;
    const markdown = `Here's code:\n\`\`\`js\n${code1}\`\`\`\n\nMore code:\n\`\`\`python\n${code2}\`\`\``;

    const jsonInput = JSON.stringify({ response: markdown });

    expect(parser.parse(jsonInput)).toEqual([]);
  });

  it("returns [] for empty string", () => {
    const parser = new MarkdownCodeBlocksParser();
    expect(parser.parse("")).toEqual([]);
  });

  it("parses an untyped fence with empty language", () => {
    const parser = new MarkdownCodeBlocksParser();
    expect(parser.parse("```\nplain\n```")).toEqual([
      { code: "plain\n", language: "" },
    ]);
  });

  it("captures an empty code block", () => {
    const parser = new MarkdownCodeBlocksParser();
    expect(parser.parse("```js\n```")).toEqual([{ language: "js", code: "" }]);
  });

  it("captures code blocks surrounded by prose without picking up the prose", () => {
    const parser = new MarkdownCodeBlocksParser();
    const markdown =
      "Here is some intro text.\n```ts\nconst x = 1;\n```\nAnd some trailing text.";
    expect(parser.parse(markdown)).toEqual([
      { language: "ts", code: "const x = 1;\n" },
    ]);
  });

  it("captures a code block at end-of-string only when closed", () => {
    const parser = new MarkdownCodeBlocksParser();
    const closed = "```js\nconst x = 1;\n```";
    expect(parser.parse(closed)).toEqual([
      { language: "js", code: "const x = 1;\n" },
    ]);
  });

  it("captures code blocks with content containing backticks (single, double)", () => {
    const parser = new MarkdownCodeBlocksParser();
    const markdown = "```md\nUse `inline` or ``backticks`` here\n```";
    expect(parser.parse(markdown)).toEqual([
      { language: "md", code: "Use `inline` or ``backticks`` here\n" },
    ]);
  });

  it("throws parser.parse_failed for malformed fences", () => {
    const parser = new MarkdownCodeBlocksParser();
    try {
      parser.parse("```ts\nconst x = 1;");
      throw new Error("Expected an error to be thrown");
    } catch (e) {
      expect(e).toBeInstanceOf(LlmExeError);
      expect((e as LlmExeError).code).toEqual("parser.parse_failed");
      expect((e as LlmExeError).context).toEqual({
        operation: "MarkdownCodeBlocksParser.parse",
        parser: "markdownCodeBlocks",
        reason: "malformed_code_block",
        inputLength: 18,
      });
    }
  });

  it("throws parser.parse_failed for invalid input type", () => {
    const parser = new MarkdownCodeBlocksParser();
    try {
      parser.parse(null as any);
      throw new Error("Expected an error to be thrown");
    } catch (e) {
      expect(e).toBeInstanceOf(LlmExeError);
      expect((e as LlmExeError).context).toEqual({
        operation: "MarkdownCodeBlocksParser.parse",
        parser: "markdownCodeBlocks",
        reason: "invalid_input_type",
        expected: "string",
        received: "null",
      });
    }
  });

  it("describes array invalid input type in parser context", () => {
    const parser = new MarkdownCodeBlocksParser();
    try {
      parser.parse([] as any);
      throw new Error("Expected an error to be thrown");
    } catch (e) {
      expect(e).toBeInstanceOf(LlmExeError);
      expect((e as LlmExeError).context).toMatchObject({
        reason: "invalid_input_type",
        received: "array",
      });
    }
  });

  it("describes object invalid input type in parser context", () => {
    const parser = new MarkdownCodeBlocksParser();
    try {
      parser.parse({} as any);
      throw new Error("Expected an error to be thrown");
    } catch (e) {
      expect(e).toBeInstanceOf(LlmExeError);
      expect((e as LlmExeError).context).toMatchObject({
        reason: "invalid_input_type",
        received: "object",
      });
    }
  });

  describe("CommonMark fences (#960)", () => {
    it.each([
      ["```c++\nint x = 1;\n```", "c++"],
      ["```c#\nint x = 1;\n```", "c#"],
      ["```objective-c\nx\n```", "objective-c"],
      ["```f#\nx\n```", "f#"],
      ['```js title="a.js"\nx\n```', "js"],
      ["```python \nx\n```", "python"],
      ["``` ts\nx\n```", "ts"],
    ])("reads the language from the info string in %p", (markdown, language) => {
      const parser = new MarkdownCodeBlocksParser();
      expect(parser.parse(markdown)).toEqual([
        { language, code: expect.any(String) },
      ]);
      expect(parser.parse(markdown)[0].code).not.toBe("");
    });

    it("accepts CRLF line endings and keeps them in the code", () => {
      const parser = new MarkdownCodeBlocksParser();
      expect(parser.parse("```python\r\nprint(1)\r\n```")).toEqual([
        { language: "python", code: "print(1)\r\n" },
      ]);
    });

    it("accepts tilde fences", () => {
      const parser = new MarkdownCodeBlocksParser();
      expect(parser.parse("~~~js\nx\n~~~")).toEqual([
        { language: "js", code: "x\n" },
      ]);
    });

    it("does not close a backtick block on a tilde fence", () => {
      const parser = new MarkdownCodeBlocksParser();
      expect(parser.parse("```md\n~~~\n```")).toEqual([
        { language: "md", code: "~~~\n" },
      ]);
    });

    it("ignores ``` inside a code line", () => {
      const parser = new MarkdownCodeBlocksParser();
      expect(parser.parse('```js\nconst fence = "```";\n```')).toEqual([
        { language: "js", code: 'const fence = "```";\n' },
      ]);
    });

    it("pairs a four-backtick fence with its own closer", () => {
      const parser = new MarkdownCodeBlocksParser();
      expect(parser.parse("````md\n```js\nx\n```\n````")).toEqual([
        { language: "md", code: "```js\nx\n```\n" },
      ]);
    });

    it("strips the opening fence's indentation from code lines", () => {
      const parser = new MarkdownCodeBlocksParser();
      const markdown =
        "1. Install:\n   ```bash\n   npm i\n     --save\n   ```\n2. Done";
      expect(parser.parse(markdown)).toEqual([
        { language: "bash", code: "npm i\n  --save\n" },
      ]);
    });

    it("returns [] for prose that mentions ```", () => {
      const parser = new MarkdownCodeBlocksParser();
      expect(parser.parse("Use ``` to open a code block.")).toEqual([]);
      expect(parser.parse("```inline``` at line start")).toEqual([]);
    });

    it("does not open a block on prose that ends in ~~~", () => {
      const parser = new MarkdownCodeBlocksParser();
      expect(parser.parse("Wait for it~~~")).toEqual([]);
      expect(parser.parse("Thanks so much~~~\nHere you go")).toEqual([]);
      expect(parser.parse("~~~js\nx\n~~~")).toEqual([
        { language: "js", code: "x\n" },
      ]);
    });

    it("does not open a block on an inline span that ends a line", () => {
      const parser = new MarkdownCodeBlocksParser();
      expect(parser.parse("End with a span ```x```")).toEqual([]);
      expect(parser.parse("End with a span ```x```\nmore prose")).toEqual([]);
      expect(
        parser.parse("Wrap inline code like ```x```\n```js\nconst a = 1;\n```")
      ).toEqual([{ language: "js", code: "const a = 1;\n" }]);
    });

    it("still accepts a glued opening fence after shorter inline code", () => {
      const parser = new MarkdownCodeBlocksParser();
      expect(parser.parse("Use `foo` then ```json\n{}\n```")).toEqual([
        { language: "json", code: "{}\n" },
      ]);
    });

    it("accepts a closing fence glued to the last code line", () => {
      const parser = new MarkdownCodeBlocksParser();
      const markdown = '```json\n{"a":1}```\n\nThen:\n```js\nx\n```';
      expect(parser.parse(markdown)).toEqual([
        { language: "json", code: '{"a":1}' },
        { language: "js", code: "x\n" },
      ]);
    });

    it("accepts an opening fence glued to the end of a prose line", () => {
      const parser = new MarkdownCodeBlocksParser();
      expect(parser.parse("Sure! ```json\n{}\n```")).toEqual([
        { language: "json", code: "{}\n" },
      ]);
      expect(parser.parse("Here it is:```c++\nint x;\n```")).toEqual([
        { language: "c++", code: "int x;\n" },
      ]);
    });

    it("scans a long run of backticks in linear time", () => {
      const parser = new MarkdownCodeBlocksParser();
      const started = Date.now();
      expect(parser.parse(`x ${"`".repeat(100000)} y`)).toEqual([]);
      expect(Date.now() - started).toBeLessThan(1000);
    });
  });
});
