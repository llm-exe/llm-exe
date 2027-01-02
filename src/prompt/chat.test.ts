import { LlmExeError } from "@/errors";
import { BasePrompt, ChatPrompt } from "@/prompt";
import { ChatPromptOptions, IChatMessages } from "@/types";
import { assert } from "@/utils/modules/assert";

/**
 * Tests the ChatPrompt class
 */
describe("llm-exe:prompt/ChatPrompt", () => {
  it("creates class with expected properties", () => {
    const prompt = new ChatPrompt();
    expect(prompt).toBeInstanceOf(BasePrompt);
    expect(prompt).toBeInstanceOf(ChatPrompt);
    expect(prompt).toHaveProperty("type");
    expect(prompt.type).toEqual("chat");

    expect(prompt).toHaveProperty("messages");
    expect(prompt.messages).toEqual([]);

    expect(prompt).toHaveProperty("partials");
    expect(prompt.partials).toEqual([]);

    expect(prompt).toHaveProperty("helpers");
    expect(prompt.helpers).toEqual([]);

    expect(prompt).toHaveProperty("type");
    expect(prompt).toHaveProperty("addToPrompt");
    expect(prompt).toHaveProperty("addSystemMessage");
    expect(prompt).toHaveProperty("format");
    expect(prompt).toHaveProperty("registerPartial");
    expect(prompt).toHaveProperty("registerHelpers");
    expect(prompt).toHaveProperty("validate");
  });
  it("parses object to string", () => {
    const prompt = new ChatPrompt("Hello");
    const format = prompt.format({});
    expect(format).toEqual([{ content: "Hello", role: "system" }]);
  });

  it("parses detailed user message", () => {
    const prompt = new ChatPrompt("", { allowUnsafeUserTemplate: true });
    prompt.addUserMessage([
      {
        type: "text",
        text: "Hello",
      },
    ]);
    const format = prompt.format({});
    expect(format).toEqual([
      { content: [{ text: "Hello", type: "text" }], role: "user" },
    ]);
  });

  it("parses detailed user message (async)", async () => {
    const prompt = new ChatPrompt("", { allowUnsafeUserTemplate: true });
    prompt.addUserMessage([
      {
        type: "text",
        text: "Hello",
      },
    ]);
    const format = await prompt.formatAsync({});
    expect(format).toEqual([
      { content: [{ text: "Hello", type: "text" }], role: "user" },
    ]);
  });

  it("parses detailed user message fallback", () => {
    const prompt = new ChatPrompt("", { allowUnsafeUserTemplate: true });
    prompt.addUserMessage([
      {
        type: "image",
        image_url: {
          url: "www.url.string",
        },
      },
    ]);
    const format = prompt.format({});
    expect(format).toEqual([
      {
        content: [{ type: "image", image_url: { url: "www.url.string" } }],
        role: "user",
      },
    ]);
  });

  it("parses detailed user message fallback (async)", async () => {
    const prompt = new ChatPrompt("", { allowUnsafeUserTemplate: true });
    prompt.addUserMessage([
      {
        type: "image",
        image_url: {
          url: "www.url.string",
        },
      },
    ]);
    const format = await prompt.formatAsync({});
    expect(format).toEqual([
      {
        content: [{ type: "image", image_url: { url: "www.url.string" } }],
        role: "user",
      },
    ]);
  });

  it("parses object to string", () => {
    const prompt = new ChatPrompt("Hello");
    prompt.addToPrompt("World", "system");
    const format = prompt.format({});
    expect(format).toEqual([
      { content: "Hello", role: "system" },
      { content: "World", role: "system" },
    ]);
  });
  it("parses object to string", () => {
    const prompt = new ChatPrompt("Hello");
    prompt.addSystemMessage("World");
    const format = prompt.format({});
    expect(format).toEqual([
      { content: "Hello", role: "system" },
      { content: "World", role: "system" },
    ]);
  });
  it("parses object to string", () => {
    const prompt = new ChatPrompt("Hello {{replaceWithWorld}}");
    const format = prompt.format({ replaceWithWorld: "World" });
    expect(format).toEqual([{ content: "Hello World", role: "system" }]);
  });

  it("parses object to string (async)", async () => {
    async function replaceWithWorld() {
      return new Promise((resolve) => {
        setTimeout(() => {
          resolve("World");
        }, 200);
      });
    }
    const prompt = new ChatPrompt("Hello {{replaceWithWorld}}");
    const format = await prompt.formatAsync({ replaceWithWorld });
    expect(format).toEqual([{ content: "Hello World", role: "system" }]);
  });

  it("does allow template rendering in user messages by default", () => {
    const prompt = new ChatPrompt();
    prompt.addUserMessage(`Hello {{replaceWithWorld}}`);
    const format = prompt.format({ replaceWithWorld: "World" });
    expect(format).toEqual([{ content: "Hello World", role: "user" }]);
  });

  it("does not allow template rendering in user messages if set", () => {
    const prompt = new ChatPrompt(undefined, {
      allowUnsafeUserTemplate: false,
    });
    prompt.addUserMessage(`Hello {{replaceWithWorld}}`);
    const format = prompt.format({ replaceWithWorld: "World" });
    expect(format).toEqual([
      { content: "Hello {{replaceWithWorld}}", role: "user" },
    ]);
  });

  it("does not allow template rendering in user messages (async)", async () => {
    const prompt = new ChatPrompt(undefined, {
      allowUnsafeUserTemplate: false,
    });
    async function replaceWithWorld() {
      return new Promise((resolve) => {
        setTimeout(() => {
          resolve("World");
        }, 200);
      });
    }
    prompt.addUserMessage(`Hello {{replaceWithWorld}}`);
    const format = await prompt.formatAsync({ replaceWithWorld });
    expect(format).toEqual([
      { content: "Hello {{replaceWithWorld}}", role: "user" },
    ]);
  });

  it("parses user message templates by default without allowUnsafeUserTemplate option", () => {
    const prompt = new ChatPrompt("");
    prompt.addUserMessage(`Hello {{replaceWithWorld}}`);
    const format = prompt.format({ replaceWithWorld: "World" });
    expect(format).toEqual([{ content: "Hello World", role: "user" }]);
  });

  it("does allow template rendering in user messages with allowUnsafeUserTemplate", () => {
    const prompt = new ChatPrompt("", { allowUnsafeUserTemplate: true });
    prompt.addUserMessage(`Hello {{replaceWithWorld}}`);
    const format = prompt.format({ replaceWithWorld: "World" });
    expect(format).toEqual([{ content: "Hello World", role: "user" }]);
  });

  it("does allow template rendering in user messages with allowUnsafeUserTemplate (async)", async () => {
    async function replaceWithWorld() {
      return new Promise((resolve) => {
        setTimeout(() => {
          resolve("World");
        }, 200);
      });
    }

    const prompt = new ChatPrompt("", { allowUnsafeUserTemplate: true });
    prompt.addUserMessage(`Hello {{replaceWithWorld}}`);
    const format = await prompt.formatAsync({ replaceWithWorld });
    expect(format).toEqual([{ content: "Hello World", role: "user" }]);
  });

  it("parses object to string", () => {
    const prompt = new ChatPrompt("Hello");
    prompt.addUserMessage("World");
    const format = prompt.format({});
    expect(format).toEqual([
      { content: "Hello", role: "system" },
      { content: "World", role: "user" },
    ]);
  });
  it("parses object to string", () => {
    const prompt = new ChatPrompt("Hello");
    prompt.addUserMessage("World", "Greg");
    const format = prompt.format({});
    expect(format).toEqual([
      { content: "Hello", role: "system" },
      { content: "World", role: "user", name: "Greg" },
    ]);
  });
  it("addAssistantMessage to add assistant message", () => {
    const prompt = new ChatPrompt("Hello");
    prompt.addAssistantMessage("World");
    const format = prompt.format({});
    expect(format).toEqual([
      { content: "Hello", role: "system" },
      { content: "World", role: "assistant" },
    ]);
  });
  // v3: validate() now takes input and asserts template variables are present.
  // Old shape-check semantics are equivalent to `prompt.messages.length > 0`.
  it("messages.length > 0 reports whether prompt has content (replaces v2 validate())", () => {
    const withContent = new ChatPrompt("Hello");
    expect(withContent.messages.length > 0).toEqual(true);
    const empty = new ChatPrompt();
    expect(empty.messages.length > 0).toEqual(false);
  });

  it("addToPrompt to add assistant message", () => {
    const prompt = new ChatPrompt("Hello");
    prompt.addToPrompt("World", "assistant");
    const format = prompt.format({});
    expect(format).toEqual([
      { content: "Hello", role: "system" },
      { content: "World", role: "assistant" },
    ]);
  });
  it("addToPrompt to add user message", () => {
    const prompt = new ChatPrompt("Hello");
    prompt.addToPrompt("World", "user");
    const format = prompt.format({});
    expect(format).toEqual([
      { content: "Hello", role: "system" },
      { content: "World", role: "user" },
    ]);
  });
  it("addToPrompt to add user message with name", () => {
    const prompt = new ChatPrompt("Hello");
    prompt.addToPrompt("World", "user", "Greg");
    const format = prompt.format({});
    expect(format).toEqual([
      { content: "Hello", role: "system" },
      { content: "World", role: "user", name: "Greg" },
    ]);
  });

  it("addToPrompt to add function message with name", () => {
    const prompt = new ChatPrompt("Hello");
    prompt.addToPrompt("Output", "function", "test_fn");
    const format = prompt.format({});
    expect(format).toEqual([
      { content: "Hello", role: "system" },
      { content: "Output", role: "function", name: "test_fn" },
    ]);
  });

  it("addToPrompt to add function message with name (async)", async () => {
    const prompt = new ChatPrompt("Hello");
    prompt.addToPrompt("Output", "function", "test_fn");
    const format = await prompt.formatAsync({});
    expect(format).toEqual([
      { content: "Hello", role: "system" },
      { content: "Output", role: "function", name: "test_fn" },
    ]);
  });

  it("addToPrompt to add function_call message with name", () => {
    const prompt = new ChatPrompt("Hello");
    prompt.addToPrompt("{}", "function_call", "test_fn");

    assert(prompt.messages[1].role === "function_call");

    const format = prompt.format({});
    expect(format).toEqual([
      { content: "Hello", role: "system" },
      {
        content: null,
        role: "function_call",
        function_call: {
          name: "test_fn",
          arguments: "{}",
        },
      },
    ]);
  });

  it("keeps a gemini call's signature, and adds no field when there is none", () => {
    const prompt = new ChatPrompt("Hello");
    prompt.addFromHistory([
      {
        content: null,
        role: "function_call",
        function_call: {
          name: "a",
          arguments: "{}",
          id: "1",
          thoughtSignature: "sig-1",
        },
      },
      {
        content: null,
        role: "function_call",
        function_call: { name: "b", arguments: "{}", id: "2" },
      },
    ]);

    const [, signed, unsigned] = prompt.format({}) as any[];
    expect(signed.function_call.thoughtSignature).toEqual("sig-1");
    expect(unsigned.function_call).not.toHaveProperty("thoughtSignature");
  });

  it("can add messages from history", () => {
    const prompt = new ChatPrompt("Hello");

    prompt.addFromHistory([
      { content: "Message user", role: "user" },
      { content: "Message assistant", role: "assistant" },
      { content: "Message system", role: "system" },
      {
        content: null,
        role: "function_call",
        function_call: { name: "test_fn", arguments: "{}", id: "123" },
      },
      {
        content: "Function Output",
        name: "test_fn",
        role: "function",
        id: "123",
      },
    ]);

    expect(prompt.format({})).toEqual([
      { content: "Hello", role: "system" },
      { content: "Message user", role: "user" },
      { content: "Message assistant", role: "assistant" },
      { content: "Message system", role: "system" },
      {
        content: null,
        role: "function_call",
        function_call: { name: "test_fn", arguments: "{}", id: "123" },
      },
      {
        content: "Function Output",
        name: "test_fn",
        role: "function",
        id: "123",
      },
    ]);
  });

  it("can add messages from history (async)", async () => {
    const prompt = new ChatPrompt("Hello");

    prompt.addFromHistory([
      { content: "Message user", role: "user" },
      { content: "Message assistant", role: "assistant" },
      { content: "Message system", role: "system" },
      {
        content: null,
        role: "function_call",
        function_call: { name: "test_fn", arguments: "{}", id: "123" },
      },
      {
        content: "Function Output",
        name: "test_fn",
        role: "function",
        id: "123",
      },
    ]);

    const formatted = await prompt.formatAsync({});

    expect(formatted).toEqual([
      { content: "Hello", role: "system" },
      { content: "Message user", role: "user" },
      { content: "Message assistant", role: "assistant" },
      { content: "Message system", role: "system" },
      {
        content: null,
        role: "function_call",
        function_call: { name: "test_fn", arguments: "{}", id: "123" },
      },
      {
        content: "Function Output",
        name: "test_fn",
        role: "function",
        id: "123",
      },
    ]);
  });

  it("keeps tool result ids when formatting a chat history placeholder", async () => {
    const prompt = new ChatPrompt("Hello").addChatHistoryPlaceholder("chat");
    const chat = [
      {
        role: "function_call",
        content: null,
        function_call: { name: "weather", arguments: "{}", id: "call_1" },
      },
      { role: "function", name: "weather", content: "sunny", id: "call_1" },
      { role: "function", name: "legacy", content: "no id" },
    ];

    expect(prompt.format({ chat }).slice(1)).toStrictEqual(chat);
    expect((await prompt.formatAsync({ chat })).slice(1)).toStrictEqual(chat);
  });

  it("can add messages from addChatHistoryPlaceholder", () => {
    const prompt = new ChatPrompt("Hello");

    prompt.addChatHistoryPlaceholder("myPlaceholder");

    expect(
      prompt.format({
        myPlaceholder: [
          { content: "Message user", role: "user" },
          { content: "Message assistant", role: "assistant" },
          { content: "Message system", role: "system" },
          {
            content: null,
            role: "function_call",
            function_call: { name: "test_fn", arguments: "{}" },
          },
          { content: "Function Output", name: "test_fn", role: "function" },
        ],
      })
    ).toEqual([
      { content: "Hello", role: "system" },
      { content: "Message user", role: "user" },
      { content: "Message assistant", role: "assistant" },
      { content: "Message system", role: "system" },
      {
        content: null,
        role: "function_call",
        function_call: { name: "test_fn", arguments: "{}" },
      },
      { content: "Function Output", name: "test_fn", role: "function" },
    ]);
  });

  it("can add messages from addChatHistoryPlaceholder (async)", async () => {
    const prompt = new ChatPrompt("Hello");

    prompt.addChatHistoryPlaceholder("myPlaceholder");

    const formatted = await prompt.formatAsync({
      myPlaceholder: [
        { content: "Message user", role: "user" },
        { content: "Message assistant", role: "assistant" },
        { content: "Message system", role: "system" },
        {
          content: null,
          role: "function_call",
          function_call: { name: "test_fn", arguments: "{}" },
        },
        { content: "Function Output", name: "test_fn", role: "function" },
      ],
    });
    expect(formatted).toEqual([
      { content: "Hello", role: "system" },
      { content: "Message user", role: "user" },
      { content: "Message assistant", role: "assistant" },
      { content: "Message system", role: "system" },
      {
        content: null,
        role: "function_call",
        function_call: { name: "test_fn", arguments: "{}" },
      },
      { content: "Function Output", name: "test_fn", role: "function" },
    ]);
  });

  describe("addChatHistoryPlaceholder with a non-array value", () => {
    const originalDebug = process.env.LLM_EXE_DEBUG;
    let debugSpy: jest.SpyInstance;

    beforeEach(() => {
      process.env.LLM_EXE_DEBUG = "true";
      debugSpy = jest.spyOn(console, "debug").mockImplementation(() => {});
    });

    afterEach(() => {
      debugSpy.mockRestore();
      if (originalDebug === undefined) {
        delete process.env.LLM_EXE_DEBUG;
      } else {
        process.env.LLM_EXE_DEBUG = originalDebug;
      }
    });

    it("skips the placeholder and reports it via debug (format)", () => {
      const prompt = new ChatPrompt<{ chat: string }>("sys");
      prompt.addChatHistoryPlaceholder("chat");
      expect(prompt.format({ chat: "oops" })).toEqual([
        { role: "system", content: "sys" },
      ]);
      expect(debugSpy).toHaveBeenCalledTimes(1);
      expect(String(debugSpy.mock.calls[0][0])).toContain(
        'value for key "chat" is string, expected an array of chat messages'
      );
    });

    it("skips the placeholder and reports it via debug (formatAsync)", async () => {
      const prompt = new ChatPrompt<{ chat: number }>("sys");
      prompt.addChatHistoryPlaceholder("chat");
      expect(await prompt.formatAsync({ chat: 5 })).toEqual([
        { role: "system", content: "sys" },
      ]);
      expect(debugSpy).toHaveBeenCalledTimes(1);
      expect(String(debugSpy.mock.calls[0][0])).toContain(
        'value for key "chat" is number'
      );
    });

    it("does not report missing or array values", async () => {
      const prompt = new ChatPrompt<{ chat?: any }>("sys");
      prompt.addChatHistoryPlaceholder("chat");
      prompt.format({});
      prompt.format({ chat: null });
      await prompt.formatAsync({ chat: [] });
      expect(debugSpy).not.toHaveBeenCalled();
    });

    it("does not log when debug is disabled", () => {
      delete process.env.LLM_EXE_DEBUG;
      const prompt = new ChatPrompt<{ chat: string }>("sys");
      prompt.addChatHistoryPlaceholder("chat");
      prompt.format({ chat: "oops" });
      expect(debugSpy).not.toHaveBeenCalled();
    });
  });

  it("can add messages from addChatHistoryPlaceholder with user", () => {
    const prompt = new ChatPrompt("Hello");

    prompt.addChatHistoryPlaceholder("myPlaceholder", { user: "NotGreg" });

    expect(
      prompt.format({
        myPlaceholder: [
          { content: "Message user", role: "user", name: "Greg" },
          { content: "Message assistant", role: "assistant" },
        ],
      })
    ).toEqual([
      { content: "Hello", role: "system" },
      { content: "Message user", role: "user", name: "NotGreg" },
      { content: "Message assistant", role: "assistant" },
    ]);
  });

  it("can add messages from addChatHistoryPlaceholder with user (async)", async () => {
    const prompt = new ChatPrompt("Hello");

    prompt.addChatHistoryPlaceholder("myPlaceholder", { user: "NotGreg" });
    const formatted = await prompt.formatAsync({
      myPlaceholder: [
        { content: "Message user", role: "user", name: "Greg" },
        { content: "Message assistant", role: "assistant" },
      ],
    });

    expect(formatted).toEqual([
      { content: "Hello", role: "system" },
      { content: "Message user", role: "user", name: "NotGreg" },
      { content: "Message assistant", role: "assistant" },
    ]);
  });

  it("can add messages from addChatHistoryPlaceholder with options", () => {
    const prompt = new ChatPrompt("Hello");

    prompt.addChatHistoryPlaceholder("myPlaceholder", {
      assistant: "Support",
      user: "Customer",
    });

    expect(prompt.messages).toEqual([
      { role: "system", content: "Hello" },
      {
        role: "placeholder",
        content:
          "{{> DialogueHistory key='myPlaceholder' assistant='Support' user='Customer'}}",
      },
    ]);
  });

  it("can add user messages from addMessagePlaceholder defaults to user", () => {
    const prompt = new ChatPrompt("Hello");
    prompt.addMessagePlaceholder("Some Plain Text");
    expect(prompt.format({})).toEqual([
      { content: "Hello", role: "system" },
      { content: "Some Plain Text", role: "user" },
    ]);
  });

  it("can add user messages from addMessagePlaceholder defaults to user (async)", async () => {
    const prompt = new ChatPrompt("Hello");
    prompt.addMessagePlaceholder("Some Plain Text");
    const formatted = await prompt.formatAsync({});
    expect(formatted).toEqual([
      { content: "Hello", role: "system" },
      { content: "Some Plain Text", role: "user" },
    ]);
  });

  it("can add user messages from addMessagePlaceholder", () => {
    const prompt = new ChatPrompt("Hello");
    prompt.addMessagePlaceholder("Some Plain Text", "user");
    expect(prompt.format({})).toEqual([
      { content: "Hello", role: "system" },
      { content: "Some Plain Text", role: "user" },
    ]);
  });

  it("can add user messages from addMessagePlaceholder (async)", async () => {
    const prompt = new ChatPrompt("Hello");
    prompt.addMessagePlaceholder("Some Plain Text", "user");
    const formatted = await prompt.formatAsync({});
    expect(formatted).toEqual([
      { content: "Hello", role: "system" },
      { content: "Some Plain Text", role: "user" },
    ]);
  });

  it("can add user messages  with name from addMessagePlaceholder", () => {
    const prompt = new ChatPrompt("Hello");
    prompt.addMessagePlaceholder("Some Plain Text", "user", "Greg");
    expect(prompt.format({})).toEqual([
      { content: "Hello", role: "system" },
      { content: "Some Plain Text", role: "user", name: "Greg" },
    ]);
  });

  it("can add user messages  with name from addMessagePlaceholder (async)", async () => {
    const prompt = new ChatPrompt("Hello");
    prompt.addMessagePlaceholder("Some Plain Text", "user", "Greg");
    const formatted = await prompt.formatAsync({});
    expect(formatted).toEqual([
      { content: "Hello", role: "system" },
      { content: "Some Plain Text", role: "user", name: "Greg" },
    ]);
  });

  it("can add user messages from addMessagePlaceholder and they get replaced", () => {
    const prompt = new ChatPrompt("Hello");
    prompt.addMessagePlaceholder("{{userInput}}", "user");
    expect(prompt.format({ userInput: "Some Plain Text" })).toEqual([
      { content: "Hello", role: "system" },
      { content: "Some Plain Text", role: "user" },
    ]);
  });

  it("can add user messages from addMessagePlaceholder and they get replaced (async)", async () => {
    const prompt = new ChatPrompt("Hello");
    prompt.addMessagePlaceholder("{{userInput}}", "user");
    const formatted = await prompt.formatAsync({
      userInput: "Some Plain Text",
    });
    expect(formatted).toEqual([
      { content: "Hello", role: "system" },
      { content: "Some Plain Text", role: "user" },
    ]);
  });

  it("can add assistant messages from addMessagePlaceholder", () => {
    const prompt = new ChatPrompt("Hello");
    prompt.addMessagePlaceholder("Some Plain Text", "assistant");
    expect(prompt.format({})).toEqual([
      { content: "Hello", role: "system" },
      { content: "Some Plain Text", role: "assistant" },
    ]);
  });
  it("can add system messages from addMessagePlaceholder", () => {
    const prompt = new ChatPrompt("Hello");
    prompt.addMessagePlaceholder("Some Plain Text", "system");
    expect(prompt.format({})).toEqual([
      { content: "Hello", role: "system" },
      { content: "Some Plain Text", role: "system" },
    ]);
  });

  it("can add custom user name to messages from addMessagePlaceholder", () => {
    const prompt = new ChatPrompt("Hello");
    prompt.addMessagePlaceholder("Some Plain Text", "user", "Greg");
    expect(prompt.format({})).toEqual([
      { content: "Hello", role: "system" },
      { content: "Some Plain Text", role: "user", name: "Greg" },
    ]);
  });

  it("handles user message with null content", () => {
    const prompt = new ChatPrompt("Hello");
    prompt.addFromHistory([
      // @ts-expect-error Testing invalid type - user role should not have null content
      { content: null, role: "user" },
    ]);
    expect(prompt.format({})).toEqual([
      { content: "Hello", role: "system" },
      { content: null, role: "user" },
    ]);
  });

  it("handles assistant message with null content", () => {
    const prompt = new ChatPrompt("Hello");
    prompt.addFromHistory([
      // @ts-expect-error Testing invalid type - assistant role should not have null content
      { content: null, role: "assistant" },
    ]);
    expect(prompt.format({})).toEqual([
      { content: "Hello", role: "system" },
      { content: null, role: "assistant" },
    ]);
  });

  it("handles system message with null content", () => {
    const prompt = new ChatPrompt("Hello");
    prompt.addFromHistory([
      // @ts-expect-error Testing invalid type - system role should not have null content
      { content: null, role: "system" },
    ]);
    expect(prompt.format({})).toEqual([
      { content: "Hello", role: "system" },
      { content: null, role: "system" },
    ]);
  });

  it("handles user message with null content (async)", async () => {
    const prompt = new ChatPrompt("Hello");
    prompt.addFromHistory([
      // @ts-expect-error Testing invalid type - user role should not have null content
      { content: null, role: "user" },
    ]);
    const formatted = await prompt.formatAsync({});
    expect(formatted).toEqual([
      { content: "Hello", role: "system" },
      { content: null, role: "user" },
    ]);
  });

  it("handles assistant message with null content (async)", async () => {
    const prompt = new ChatPrompt("Hello");
    prompt.addFromHistory([
      // @ts-expect-error Testing invalid type - assistant role should not have null content
      { content: null, role: "assistant" },
    ]);
    const formatted = await prompt.formatAsync({});
    expect(formatted).toEqual([
      { content: "Hello", role: "system" },
      { content: null, role: "assistant" },
    ]);
  });

  it("handles system message with null content (async)", async () => {
    const prompt = new ChatPrompt("Hello");
    prompt.addFromHistory([
      // @ts-expect-error Testing invalid type - system role should not have null content
      { content: null, role: "system" },
    ]);
    const formatted = await prompt.formatAsync({});
    expect(formatted).toEqual([
      { content: "Hello", role: "system" },
      { content: null, role: "system" },
    ]);
  });

  it("handles user message with undefined content", () => {
    const prompt = new ChatPrompt("Hello");
    prompt.addFromHistory([
      { role: "user" } as any,
    ]);
    expect(prompt.format({})).toEqual([
      { content: "Hello", role: "system" },
      { content: null, role: "user" },
    ]);
  });

  it("handles user message with undefined content (async)", async () => {
    const prompt = new ChatPrompt("Hello");
    prompt.addFromHistory([
      { role: "user" } as any,
    ]);
    const formatted = await prompt.formatAsync({});
    expect(formatted).toEqual([
      { content: "Hello", role: "system" },
      { content: null, role: "user" },
    ]);
  });

  it("handles user message with empty string content", () => {
    const prompt = new ChatPrompt("Hello");
    prompt.addFromHistory([
      { content: "", role: "user" },
    ]);
    expect(prompt.format({})).toEqual([
      { content: "Hello", role: "system" },
      { content: null, role: "user" },
    ]);
  });

  it("handles user message with empty string content (async)", async () => {
    const prompt = new ChatPrompt("Hello");
    prompt.addFromHistory([
      { content: "", role: "user" },
    ]);
    const formatted = await prompt.formatAsync({});
    expect(formatted).toEqual([
      { content: "Hello", role: "system" },
      { content: null, role: "user" },
    ]);
  });

  it("handles user message with allowUnsafeUserTemplate false and null content", () => {
    const prompt = new ChatPrompt("Hello", { allowUnsafeUserTemplate: false });
    prompt.addFromHistory([
      // @ts-expect-error Testing invalid type - user role should not have null content
      { content: null, role: "user" },
    ]);
    expect(prompt.format({})).toEqual([
      { content: "Hello", role: "system" },
      { content: null, role: "user" },
    ]);
  });

  it("handles user message with allowUnsafeUserTemplate false and null content (async)", async () => {
    const prompt = new ChatPrompt("Hello", { allowUnsafeUserTemplate: false });
    prompt.addFromHistory([
      // @ts-expect-error Testing invalid type - user role should not have null content
      { content: null, role: "user" },
    ]);
    const formatted = await prompt.formatAsync({});
    expect(formatted).toEqual([
      { content: "Hello", role: "system" },
      { content: null, role: "user" },
    ]);
  });

  it("handles assistant message with function_call", () => {
    const prompt = new ChatPrompt("Hello");
    prompt.addFromHistory([
      { 
        role: "assistant", 
        content: "I'll help you with that",
        // @ts-expect-error Testing assistant with function_call
        function_call: { name: "test_function", arguments: "{}" }
      },
    ]);
    const result = prompt.format({});
    // When function_call exists but content is present, message is included with content only
    expect(result).toEqual([
      { content: "Hello", role: "system" },
      { content: "I'll help you with that", role: "assistant" },
    ]);
  });

  it("throws a descriptive error when format() is called without arguments", () => {
    const prompt = new ChatPrompt<{ name: string }>("Hello {{name}}");
    expect(() => (prompt as any).format()).toThrow(
      "format() requires an input object"
    );
  });

  it("throws a descriptive error when format() is called with null", () => {
    const prompt = new ChatPrompt<{ name: string }>("Hello {{name}}");
    expect(() => (prompt as any).format(null)).toThrow(
      "format() requires an input object"
    );
  });

  it("throws LlmExeError with prompt.missing_input when format() is called with null", () => {
    const prompt = new ChatPrompt<{ name: string }>("Hello {{name}}");
    try {
      (prompt as any).format(null);
      throw new Error("Expected an error to be thrown");
    } catch (e: any) {
      expect(e).toBeInstanceOf(LlmExeError);
      expect(e.code).toBe("prompt.missing_input");
      expect(e.category).toBe("prompt");
      expect(e.context.operation).toBe("BasePrompt.getReplacements");
      expect(e.context.promptType).toBe("chat");
      expect(e.context.expected).toBe("object");
      expect(e.context.received).toBe("null");
    }
  });

  it("handles assistant message with function_call but no content", () => {
    const prompt = new ChatPrompt("Hello");
    prompt.addFromHistory([
      { 
        role: "assistant",
        content: null,
        // @ts-expect-error Testing assistant with function_call and null content 
        function_call: { name: "test_function", arguments: "{}" }
      },
    ]);
    const result = prompt.format({});
    // When content is null, message is still added with null content
    expect(result).toEqual([
      { content: "Hello", role: "system" },
      { content: null, role: "assistant" },
    ]);
  });
  describe("function messages with content blocks", () => {
    const imageBlock = {
      type: "image_url",
      image_url: { url: "data:image/png;base64,iVBORw0KGgo=" },
    };

    it("templates text blocks and passes image blocks through (sync)", () => {
      const prompt = new ChatPrompt<{ label: string }>("System");
      prompt.addFunctionMessage(
        [{ type: "text", text: "Screenshot of {{label}}" }, imageBlock],
        "screenshot",
        "call_1"
      );
      const result = prompt.format({ label: "the homepage" });
      expect(result[1]).toEqual({
        role: "function",
        name: "screenshot",
        id: "call_1",
        content: [
          { type: "text", text: "Screenshot of the homepage" },
          imageBlock,
        ],
      });
    });

    it("templates text blocks and passes image blocks through (async)", async () => {
      const prompt = new ChatPrompt<{ label: string }>("System");
      prompt.addFunctionMessage(
        [{ type: "text", text: "Screenshot of {{label}}" }, imageBlock],
        "screenshot",
        "call_1"
      );
      const result = await prompt.formatAsync({ label: "the homepage" });
      expect(result[1]).toEqual({
        role: "function",
        name: "screenshot",
        id: "call_1",
        content: [
          { type: "text", text: "Screenshot of the homepage" },
          imageBlock,
        ],
      });
    });

    it("keeps string function content behavior unchanged", () => {
      const prompt = new ChatPrompt<{ label: string }>("System");
      prompt.addFunctionMessage("Result for {{label}}", "lookup", "call_2");
      expect(prompt.format({ label: "x" })[1]).toEqual({
        role: "function",
        name: "lookup",
        id: "call_2",
        content: "Result for x",
      });
    });

    it("round trips block content through addFromHistory", () => {
      const prompt = new ChatPrompt("System");
      prompt.addFromHistory([
        {
          role: "function",
          name: "screenshot",
          id: "call_3",
          content: [{ type: "text", text: "done" }, imageBlock],
        },
      ]);
      expect(prompt.format({})[1].content).toEqual([
        { type: "text", text: "done" },
        imageBlock,
      ]);
    });
  });
});

describe("tool results replayed by addFromHistory", () => {
  const formats: [string, (prompt: ChatPrompt<any>, input: any) => any][] = [
    ["format", (prompt, input) => prompt.format(input)],
    ["formatAsync", (prompt, input) => prompt.formatAsync(input)],
  ];

  function replay(content: any, options?: ChatPromptOptions) {
    return new ChatPrompt<{ apiNote: string }>(
      "Answer from the page.",
      options
    ).addFromHistory([
      { role: "function", name: "readPage", id: "call_1", content },
    ]);
  }

  describe.each(formats)("%s", (_name, format) => {
    it.each([
      ["a variable the input has", "Note: {{apiNote}}"],
      ["a variable the input doesn't have", "<p>{{ message }}</p>"],
      ["a block helper", "{{#if apiNote}}yes{{/if}}"],
      ["a tag that never closes", "Write {{#if user}} to start a block"],
      ["an escaped tag", "Write \\{{apiNote}} to print it"],
    ])("sends %s as written", async (_case, content) => {
      const result = await format(replay(content), { apiNote: "private" });
      expect(result[1]).toEqual({
        role: "function",
        name: "readPage",
        id: "call_1",
        content,
      });
    });

    it("sends content blocks as written", async () => {
      const content = [
        { type: "text", text: "Note: {{apiNote}} {{#if" },
        { type: "image_url", image_url: { url: "https://example.com/a.png" } },
      ];
      const result = await format(replay(content), { apiNote: "private" });
      expect(result[1].content).toEqual(content);
    });

    it("sends an empty string for a result with no content", async () => {
      const result = await format(replay(null), { apiNote: "private" });
      expect(result[1].content).toBe("");
    });

    it("doesn't ask for variables a tool result mentions", async () => {
      const prompt = replay("<p>{{ message }}</p>", {
        validateInput: "strict",
      });
      const result = await format(prompt, { apiNote: "private" });
      expect(result[1].content).toBe("<p>{{ message }}</p>");
    });

    it("still renders a tool message added with addFunctionMessage", async () => {
      const prompt = replay("Raw: {{apiNote}}").addFunctionMessage(
        "Written: {{apiNote}}",
        "readPage",
        "call_2"
      );
      const result = await format(prompt, { apiNote: "ok" });
      expect(result.map((message: any) => message.content)).toEqual([
        "Answer from the page.",
        "Raw: {{apiNote}}",
        "Written: ok",
      ]);
    });
  });
});

describe("allowUnsafeAssistantTemplate option (#389)", () => {
  type Input = { ticket: { id: string }; history: IChatMessages };

  const formats: [
    string,
    (prompt: ChatPrompt<Input>, input: Input) => Promise<IChatMessages>,
  ][] = [
    ["format", async (prompt, input) => prompt.format(input)],
    ["formatAsync", (prompt, input) => prompt.formatAsync(input)],
  ];

  const reply = "I looked at {{ticket.id}}";
  const input: Input = {
    ticket: { id: "T-1" },
    history: [{ role: "assistant", content: reply }],
  };
  const adders: [string, (prompt: ChatPrompt<Input>) => ChatPrompt<Input>][] = [
    ["addAssistantMessage", (prompt) => prompt.addAssistantMessage(reply)],
    ["addToPrompt", (prompt) => prompt.addToPrompt(reply, "assistant")],
    [
      "addFromHistory",
      (prompt) => prompt.addFromHistory([{ role: "assistant", content: reply }]),
    ],
  ];

  describe.each(formats)("%s", (_name, format) => {
    describe.each(adders)("assistant message from %s", (_adder, add) => {
      it.each<[string, ChatPromptOptions | undefined]>([
        ["by default", undefined],
        ["when true", { allowUnsafeAssistantTemplate: true }],
      ])("is rendered %s", async (_case, options) => {
        const prompt = add(new ChatPrompt<Input>(undefined, options));
        expect(await format(prompt, input)).toEqual([
          { role: "assistant", content: "I looked at T-1" },
        ]);
      });

      it("is sent as written when false", async () => {
        const prompt = add(
          new ChatPrompt<Input>(undefined, {
            allowUnsafeAssistantTemplate: false,
          })
        );
        expect(await format(prompt, input)).toEqual([
          { role: "assistant", content: reply },
        ]);
      });
    });

    it.each([
      ["a block helper", "{{#if ticket}}yes{{/if}}"],
      ["a tag that never closes", "Write {{#if user}} to start a block"],
      ["an escaped tag", "Write \\{{ticket.id}} to print it"],
      ["doubled backslashes", '{"note":"\\\\{{ticket.id}}"}'],
    ])("sends %s as written when false", async (_case, content) => {
      const prompt = new ChatPrompt<Input>(undefined, {
        allowUnsafeAssistantTemplate: false,
      }).addAssistantMessage(content);
      expect(await format(prompt, input)).toEqual([
        { role: "assistant", content },
      ]);
    });

    it("only changes assistant messages when false", async () => {
      const prompt = new ChatPrompt<Input>("System {{ticket.id}}", {
        allowUnsafeAssistantTemplate: false,
      })
        .addUserMessage("User {{ticket.id}}")
        .addAssistantMessage("Assistant {{ticket.id}}")
        .addFunctionMessage("Tool {{ticket.id}}", "lookup", "call_1");
      const result = await format(prompt, input);
      expect(result.map((message) => message.content)).toEqual([
        "System T-1",
        "User T-1",
        "Assistant {{ticket.id}}",
        "Tool T-1",
      ]);
    });

    it("is independent of allowUnsafeUserTemplate", async () => {
      const prompt = new ChatPrompt<Input>(undefined, {
        allowUnsafeUserTemplate: false,
      })
        .addUserMessage("User {{ticket.id}}")
        .addAssistantMessage("Assistant {{ticket.id}}");
      const result = await format(prompt, input);
      expect(result.map((message) => message.content)).toEqual([
        "User {{ticket.id}}",
        "Assistant T-1",
      ]);
    });

    it.each([true, false])(
      "sends placeholder history and tool call arguments as written when %s",
      async (allowUnsafeAssistantTemplate) => {
        const prompt = new ChatPrompt<Input>(undefined, {
          allowUnsafeAssistantTemplate,
        })
          .addChatHistoryPlaceholder("history")
          .addFunctionCallMessage({
            name: "lookup",
            arguments: '{"q":"{{ticket.id}}"}',
          });
        expect(await format(prompt, input)).toEqual([
          { role: "assistant", content: reply },
          {
            role: "function_call",
            content: null,
            function_call: {
              name: "lookup",
              arguments: '{"q":"{{ticket.id}}"}',
            },
          },
        ]);
      }
    );

    it("still runs prompt filters when false", async () => {
      const prompt = new ChatPrompt<Input>(undefined, {
        allowUnsafeAssistantTemplate: false,
        preFilters: [(text) => `pre ${text}`],
        postFilters: [(text) => `${text} post`],
      }).addAssistantMessage(reply);
      expect(await format(prompt, input)).toEqual([
        { role: "assistant", content: `pre ${reply} post` },
      ]);
    });

    it("sends null for an assistant message with no content when false", async () => {
      const prompt = new ChatPrompt<Input>(undefined, {
        allowUnsafeAssistantTemplate: false,
      }).addAssistantMessage("");
      expect(await format(prompt, input)).toEqual([
        { role: "assistant", content: null },
      ]);
    });

    it.each([
      ["variables", "Use {{customer.name}}"],
      ["helpers", "Use {{formatName ticket.id}}"],
    ])("doesn't ask for %s a literal assistant message mentions", async (_case, content) => {
      const prompt = new ChatPrompt<Input>("Ticket {{ticket.id}}", {
        allowUnsafeAssistantTemplate: false,
        validateInput: "strict",
      }).addAssistantMessage(content);
      const result = await format(prompt, input);
      expect(result[1].content).toBe(content);
    });

    it("still asks for variables a rendered assistant message mentions", async () => {
      const prompt = new ChatPrompt<Input>(undefined, {
        validateInput: "strict",
      }).addAssistantMessage("Use {{customer.name}}");
      await expect(format(prompt, input)).rejects.toMatchObject({
        code: "prompt.missing_template_variable",
        context: { missingVariables: ["customer.name"] },
      });
    });
  });
});

describe("validateInput with allowUnsafeUserTemplate", () => {
  const userMessage = "Use {{customer.name}} and {{formatName ticket}}";

  it("doesn't check a user message that is sent as written", () => {
    const prompt = new ChatPrompt<{ ticket: string }>("Ticket {{ticket}}", {
      allowUnsafeUserTemplate: false,
      validateInput: "strict",
    }).addUserMessage(userMessage);

    expect(prompt.format({ ticket: "T-1" })).toEqual([
      { role: "system", content: "Ticket T-1" },
      { role: "user", content: userMessage },
    ]);
  });

  it("still checks a user message that is rendered", () => {
    const prompt = new ChatPrompt<{ ticket: string }>("Ticket {{ticket}}", {
      validateInput: "strict",
    }).addUserMessage("Use {{customer.name}}");

    expect(() => prompt.format({ ticket: "T-1" })).toThrow(
      expect.objectContaining({ code: "prompt.missing_template_variable" })
    );
  });
});

describe("ChatPrompt noEscape option (#961)", () => {
  const raw = `What's "<b>a</b>" & b < c`;
  const escaped = "What&#x27;s &quot;&lt;b&gt;a&lt;/b&gt;&quot; &amp; b &lt; c";

  it("defaults to HTML-escaping {{var}} (backwards compatible)", () => {
    const prompt = new ChatPrompt<{ q: string }>("Sys: {{q}}");
    prompt.addUserMessage("{{q}}");
    expect(prompt.noEscape).toBe(false);
    expect(prompt.format({ q: raw })).toEqual([
      { role: "system", content: `Sys: ${escaped}` },
      { role: "user", content: escaped },
    ]);
  });

  it("sends values unchanged in system, user, assistant and history messages", () => {
    const prompt = new ChatPrompt<{ q: string; h: any[] }>("Sys: {{q}}", {
      noEscape: true,
    });
    prompt.addUserMessage("{{q}}");
    prompt.addAssistantMessage("A: {{q}}");
    prompt.addChatHistoryPlaceholder("h");
    expect(prompt.noEscape).toBe(true);
    expect(
      prompt.format({ q: raw, h: [{ role: "user", content: `H: ${raw}` }] })
    ).toEqual([
      { role: "system", content: `Sys: ${raw}` },
      { role: "user", content: raw },
      { role: "assistant", content: `A: ${raw}` },
      { role: "user", content: `H: ${raw}` },
    ]);
  });

  it("formatAsync also respects noEscape", async () => {
    const prompt = new ChatPrompt<{ q: string }>("Sys: {{q}}", {
      noEscape: true,
    });
    prompt.addUserMessage("{{q}}");
    await expect(prompt.formatAsync({ q: raw })).resolves.toEqual([
      { role: "system", content: `Sys: ${raw}` },
      { role: "user", content: raw },
    ]);
  });
});
