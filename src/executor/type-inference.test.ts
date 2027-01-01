import { useLlm } from "@/llm";
import { createChatPrompt } from "@/prompt";
import { createParser, createCustomParser } from "@/parser";
import { createLlmExecutor, createLlmFunctionExecutor } from "@/executor";
import {
  BaseLlCall,
  BaseLlmCall,
  ExecutorHookFunction,
  IChatMessages,
  OutputResultContent,
} from "@/types";
import * as guards from "@/utils/guards";

/**
 * Compile-time guarantees for the chain CLAUDE.md calls non-negotiable:
 * prompt input -> parser output -> executor return type.
 *
 * Runtime coverage cannot protect this. A regression that widens a generic to
 * `any`, or breaks the parser -> executor inference link, still returns the
 * correct values at runtime, so every behavioural test keeps passing while the
 * library's main value proposition is silently gone. These assertions fail at
 * `tsc` time instead.
 */

// Invariant equality — `Equal<any, string>` is false, so widening to `any`
// (the most likely regression) is caught rather than silently accepted.
type Equal<X, Y> =
  (<T>() => T extends X ? 1 : 2) extends <T>() => T extends Y ? 1 : 2
    ? true
    : false;

/**
 * Only accepts `true`. Called in value position so `noUnusedLocals` does not
 * flag the assertions the way a bare `type _X = ...` alias would.
 */
function assertType<_T extends true>(): void {}

/** Fails to compile if `T` is (or contains) `any`. */
type IsNotAny<T> = 0 extends 1 & T ? false : true;

const llm = useLlm("openai.chat-mock.v1", { model: "something" });

describe("end-to-end type inference", () => {
  it("infers the executor return type from the parser", async () => {
    const executor = createLlmExecutor({
      llm,
      prompt: createChatPrompt<{ text: string }>("- alpha\n- beta\n- {{text}}"),
      parser: createParser("listToArray"),
    });

    // Asserted on the signature rather than a call: the mock provider echoes a
    // fixed single-line string, which listToArray rejects at runtime. The
    // inference link being tested here is static either way.
    type Result = Awaited<ReturnType<typeof executor.execute>>;

    assertType<IsNotAny<Result>>();
    assertType<Equal<Result, string[]>>();

    expect(typeof executor.execute).toBe("function");
  });

  it("threads a custom parser's generic through to the executor", async () => {
    type Sentiment = { score: number; label: string };

    const executor = createLlmExecutor({
      llm,
      prompt: createChatPrompt<{ review: string }>("Rate: {{review}}"),
      parser: createCustomParser<Sentiment>("sentiment", () => ({
        score: 1,
        label: "positive",
      })),
    });

    const result = await executor.execute({ review: "great" });

    assertType<IsNotAny<typeof result>>();
    assertType<Equal<typeof result, Sentiment>>();

    // Property access compiles only because the generic survived the chain.
    expect(result.label).toBe("positive");
    expect(result.score).toBe(1);
  });

  it("keeps distinct parsers from collapsing to a single type", async () => {
    const asString = createLlmExecutor({
      llm,
      prompt: createChatPrompt("Say something."),
      parser: createParser("string"),
    });
    const asNumber = createLlmExecutor({
      llm,
      prompt: createChatPrompt("Count something."),
      parser: createParser("number"),
    });
    const asBoolean = createLlmExecutor({
      llm,
      prompt: createChatPrompt("Decide something."),
      parser: createParser("boolean"),
    });

    type S = Awaited<ReturnType<typeof asString.execute>>;
    type N = Awaited<ReturnType<typeof asNumber.execute>>;
    type B = Awaited<ReturnType<typeof asBoolean.execute>>;

    assertType<Equal<S, string>>();
    assertType<Equal<N, number>>();
    assertType<Equal<B, boolean>>();

    // Distinct parsers must not resolve to the same type.
    assertType<Equal<Equal<S, N>, false>>();

    expect(typeof (await asString.execute({}))).toBe("string");
  });

  it("infers string when no parser is passed (#1025)", async () => {
    const executor = createLlmExecutor({
      llm,
      prompt: createChatPrompt<{ input: string }>("Echo {{input}}"),
    });

    const result = await executor.execute({ input: "a" });

    assertType<IsNotAny<typeof result>>();
    assertType<Equal<typeof result, string>>();

    // @ts-expect-error - default parser output is string, not an object
    const _bad: { nope: 1 } = await executor.execute({ input: "a" });

    executor.on("onSuccess", (exec) => {
      assertType<IsNotAny<typeof exec.output>>();
      assertType<Equal<typeof exec.output, string>>();
    });

    expect(typeof result).toBe("string");
    expect(typeof _bad).toBe("string");
  });

  it("does not infer any for createLlmFunctionExecutor without a parser (#1025)", () => {
    const executor = createLlmFunctionExecutor({
      llm,
      prompt: createChatPrompt<{ input: string }>("Echo {{input}}"),
    });

    type Result = Awaited<ReturnType<typeof executor.execute>>;

    assertType<IsNotAny<Result>>();

    expect(typeof executor.execute).toBe("function");
  });

  it("type-checks prompt input against the prompt generic", async () => {
    const executor = createLlmExecutor({
      llm,
      prompt: createChatPrompt<{ name: string; age: number }>(
        "{{name}} is {{age}}",
      ),
      parser: createParser("string"),
    });

    type Input = Parameters<typeof executor.execute>[0];

    assertType<IsNotAny<Input>>();
    assertType<Equal<Input["name"], string>>();
    assertType<Equal<Input["age"], number>>();

    // @ts-expect-error - `age` must be a number, not a string.
    await executor.execute({ name: "ada", age: "36" });

    // @ts-expect-error - `name` is required.
    await executor.execute({ age: 36 });

    await expect(executor.execute({ name: "ada", age: 36 })).resolves.toEqual(
      expect.any(String),
    );
  });

  it("preserves inference when one executor's output feeds another", async () => {
    const first = createLlmExecutor({
      llm,
      prompt: createChatPrompt<{ text: string }>("Extract from: {{text}}"),
      parser: createCustomParser<string[]>("splitter", (raw) =>
        String(raw).split(" "),
      ),
    });

    const items = await first.execute({ text: "a, b, c" });

    const second = createLlmExecutor({
      llm,
      prompt: createChatPrompt<{ joined: string }>("Rank: {{joined}}"),
      parser: createParser("string"),
    });

    // Compiles only because `items` is known to be string[].
    const ranked = await second.execute({ joined: items.join(", ") });

    assertType<Equal<typeof ranked, string>>();

    expect(typeof ranked).toBe("string");
  });
});

/**
 * `.on()` / `.once()` / `.off()` used to accept `ListenerFunction`
 * (`(...args: any[]) => void`), which made the execution metadata `any` on that
 * path while the `hooks` option inferred it correctly. Without the fix these
 * assertions fail at `tsc` time (the `Equal<..., any>` checks resolve to
 * `false`, and the `@ts-expect-error` below becomes unused), so this is the
 * regression guard for the two registration paths staying in sync.
 */
describe("hook registration type inference", () => {
  const executor = createLlmExecutor({
    llm,
    prompt: createChatPrompt<{ text: string }>("Summarize: {{text}}"),
    parser: createParser("listToArray"),
  });

  type OnHook = Parameters<typeof executor.on>[1];
  type OnceHook = Parameters<typeof executor.once>[1];
  type OffHook = Parameters<typeof executor.off>[1];
  type Metadata = Parameters<OnHook>[0];

  it("types the metadata a hook registered with .on() receives", () => {
    assertType<IsNotAny<Metadata>>();
    assertType<Equal<Metadata["input"], { text: string }>>();
    assertType<Equal<NonNullable<Metadata["output"]>, string[]>>();
    assertType<Equal<NonNullable<Metadata["handlerOutput"]>, BaseLlmCall>>();
    assertType<IsNotAny<NonNullable<Metadata["handlerInput"]>>>();

    // The payoff from `handlerOutput` being pinned: usage is reachable with
    // types rather than through `any`.
    type Usage = ReturnType<
      NonNullable<Metadata["handlerOutput"]>["getResult"]
    >["usage"];
    assertType<IsNotAny<Usage>>();

    type Refusal = ReturnType<
      NonNullable<Metadata["handlerOutput"]>["getResult"]
    >["refusal"];
    assertType<Equal<Refusal, string | undefined>>();

    // The second argument is the executor's own identity metadata.
    assertType<Equal<Parameters<OnHook>[1]["name"], string>>();

    expect(typeof executor.on).toBe("function");
  });

  it("keeps the deprecated BaseLlCall alias equal to BaseLlmCall", () => {
    assertType<Equal<BaseLlCall, BaseLlmCall>>();
    assertType<IsNotAny<BaseLlCall>>();
    expect(true).toBe(true);
  });

  it("uses one signature across .on(), .once() and .off()", () => {
    assertType<Equal<OnHook, OnceHook>>();
    assertType<Equal<OnHook, OffHook>>();

    expect(typeof executor.once).toBe("function");
  });

  it("infers metadata inside an inline .on() callback", async () => {
    const stringExecutor = createLlmExecutor({
      llm,
      prompt: createChatPrompt<{ text: string }>("Say: {{text}}"),
      parser: createParser("string"),
    });

    const seen: { input: string; output: string }[] = [];

    stringExecutor.on("onComplete", (exec, executorMetadata) => {
      // Nothing is annotated here — this only compiles via contextual typing
      // from the `.on()` signature.
      assertType<Equal<typeof exec.input, { text: string }>>();
      assertType<Equal<NonNullable<typeof exec.output>, string>>();
      assertType<Equal<typeof executorMetadata.name, string>>();

      // @ts-expect-error - a typo'd property is now a compile error.
      const typo = exec.hanlderOutput;
      expect(typo).toBeUndefined();

      seen.push({ input: exec.input.text, output: exec.output ?? "" });
    });

    await stringExecutor.execute({ text: "hello" });

    expect(seen).toHaveLength(1);
    expect(seen[0].input).toBe("hello");
    expect(typeof seen[0].output).toBe("string");
  });

  it("accepts the same callback shape through both registration paths", () => {
    const hooked = createLlmExecutor(
      {
        llm,
        prompt: createChatPrompt<{ text: string }>("Say: {{text}}"),
        parser: createParser("string"),
      },
      {
        hooks: {
          onComplete: (exec) => {
            assertType<Equal<typeof exec.input, { text: string }>>();
          },
        },
      },
    );

    hooked.on("onComplete", (exec) => {
      assertType<Equal<typeof exec.input, { text: string }>>();
    });

    expect(hooked.hooks.onComplete).toHaveLength(2);
  });
});

/**
 * Hook payloads are typed per event (#868): `output` is required in
 * `onSuccess`, `error` is required in `onError`, and `onComplete` keeps the
 * all-optional shape because it fires on both paths.
 */
describe("per-event hook metadata", () => {
  const prompt = createChatPrompt<{ text: string }>("Say: {{text}}");

  it("types output as required in onSuccess", async () => {
    const executor = createLlmExecutor({
      llm,
      prompt,
      parser: createParser("string"),
    });

    const outputs: string[] = [];
    executor.on("onSuccess", (exec) => {
      assertType<Equal<typeof exec.output, string>>();
      // No `!` or guard needed.
      const output: string = exec.output;
      outputs.push(output);
    });

    await executor.execute({ text: "hello" });
    expect(outputs).toHaveLength(1);
    expect(typeof outputs[0]).toBe("string");
  });

  it("types error as required in onError", async () => {
    const executor = createLlmExecutor({
      llm,
      prompt,
      parser: createCustomParser<string>("boom", () => {
        throw new Error("parse failed");
      }),
    });

    const messages: string[] = [];
    executor.once("onError", (exec) => {
      assertType<Equal<typeof exec.error, Error>>();
      // Only set for LlmExeError, so it stays optional.
      assertType<Equal<typeof exec.errorCode, string | undefined>>();
      const error: Error = exec.error;
      messages.push(error.message);
    });

    await expect(executor.execute({ text: "hello" })).rejects.toThrow(
      "parse failed",
    );
    expect(messages).toEqual(["parse failed"]);
  });

  it("keeps onComplete metadata optional", () => {
    const executor = createLlmExecutor({
      llm,
      prompt,
      parser: createParser("string"),
    });

    executor.on("onComplete", (exec) => {
      assertType<Equal<typeof exec.output, string | undefined>>();
      assertType<Equal<typeof exec.error, Error | undefined>>();
      // @ts-expect-error - output is not guaranteed on completion.
      const output: string = exec.output;
      expect(output).toBeDefined();
    });

    expect(executor.hooks.onComplete).toHaveLength(1);
  });

  it("narrows the hooks option per event too", () => {
    const executor = createLlmExecutor(
      { llm, prompt, parser: createParser("string") },
      {
        hooks: {
          onSuccess: (exec) => {
            assertType<Equal<typeof exec.output, string>>();
          },
          onError: [
            (exec) => {
              assertType<Equal<typeof exec.error, Error>>();
            },
          ],
        },
      },
    );

    expect(executor.hooks.onSuccess).toHaveLength(1);
    expect(executor.hooks.onError).toHaveLength(1);
  });

  it("still accepts a broadly-typed callback for every event", () => {
    const executor = createLlmExecutor({
      llm,
      prompt,
      parser: createParser("string"),
    });

    const broad: ExecutorHookFunction<{ text: string }, string> = () => {};
    executor.on("onSuccess", broad);
    executor.on("onError", broad);
    executor.on("onComplete", broad);
    executor.off("onSuccess", broad);

    expect(executor.hooks.onSuccess).toHaveLength(0);
    expect(executor.hooks.onError).toHaveLength(1);
  });

  it("rejects a success-typed callback on onComplete", () => {
    const executor = createLlmExecutor({
      llm,
      prompt,
      parser: createParser("string"),
    });

    const onSuccess = (exec: { output: string }) => exec.output;
    executor.on("onSuccess", onSuccess);
    // @ts-expect-error - onComplete may fire without an output.
    executor.on("onComplete", onSuccess);

    expect(executor.hooks.onSuccess).toHaveLength(1);
  });
});

describe("type inference: llm.call arguments (#1051)", () => {
  const llm = useLlm("openai.chat-mock.v1", { mockResponse: "ok" });
  const prompt = createChatPrompt<{ input: string }>("Say {{input}}");

  it("rejects a prompt object passed without .format()", async () => {
    const callLlm = () =>
      // @ts-expect-error - pass prompt.format({...}), not the prompt object.
      llm.call(prompt);
    expect(typeof callLlm).toBe("function");
  });

  it("accepts formatted messages and strings", async () => {
    const out = await llm.call(prompt.format({ input: "Hi" }));
    expect(out.getResultText()).toBe("ok");
    const fromString = await llm.call("Hi");
    expect(fromString.getResultText()).toBe("ok");
    assertType<Equal<typeof out, BaseLlmCall>>();
  });

  it("types the call parameters without any", () => {
    type Messages = Parameters<typeof llm.call>[0];
    assertType<Equal<Messages, string | IChatMessages>>();
  });
});

describe("type inference: hasFunctionCall / hasToolCall narrowing (#1075)", () => {
  const prompt = createChatPrompt<{ input: string }>("Say {{input}}");
  const options = { functions: [], functionCall: "auto" as const };
  const toolCall: OutputResultContent = {
    type: "function_use",
    functionId: "call-1",
    name: "getWeather",
    input: {},
  };
  const text: OutputResultContent = { type: "text", text: "Hi" };

  it("narrows both branches for a number parser", async () => {
    const result = await createLlmFunctionExecutor({
      llm: useLlm("openai.chat-mock.v1", { mockResponse: "42" }),
      prompt,
      parser: createParser("number"),
    }).execute({ input: "Hi" }, options);

    if (guards.hasFunctionCall(result)) {
      assertType<Equal<typeof result, OutputResultContent[]>>();
      throw new Error("expected the text path");
    } else {
      assertType<Equal<typeof result, number>>();
      expect(result).toBe(42);
    }
  });

  it("narrows both branches for the default string parser", async () => {
    const result = await createLlmFunctionExecutor({
      llm: useLlm("openai.chat-mock.v1", { mockResponse: "hello" }),
      prompt,
    }).execute({ input: "Hi" }, options);

    if (guards.hasToolCall(result)) {
      assertType<Equal<typeof result, OutputResultContent[]>>();
      throw new Error("expected the text path");
    } else {
      assertType<Equal<typeof result, string>>();
      expect(result).toBe("hello");
    }
  });

  it("narrows both branches for a parser that also returns an array", async () => {
    const result = await createLlmFunctionExecutor({
      llm: useLlm("openai.chat-mock.v1", { mockResponse: "- a\n- b" }),
      prompt,
      parser: createParser("listToArray"),
    }).execute({ input: "Hi" }, options);

    if (guards.hasFunctionCall(result)) {
      assertType<Equal<typeof result, OutputResultContent[]>>();
      throw new Error("expected the text path");
    } else {
      assertType<Equal<typeof result, string[]>>();
      expect(result).toEqual(["a", "b"]);
    }
  });

  it("does not claim that every item is a function call", () => {
    const names: string[] = [];
    const collect = (result: string | OutputResultContent[]) => {
      if (guards.hasFunctionCall(result)) {
        for (const item of result) {
          assertType<Equal<typeof item, OutputResultContent>>();
          if (guards.isFunctionCall(item)) {
            names.push(item.name);
          }
        }
      }
    };

    collect([text, toolCall]);
    collect("plain text");
    expect(names).toEqual(["getWeather"]);
  });

  it("keeps the else branch usable when the input is already a content array", () => {
    const countText = (content: OutputResultContent[]) => {
      if (guards.hasFunctionCall(content)) {
        return 0;
      }
      assertType<Equal<typeof content, OutputResultContent[]>>();
      return content.length;
    };
    const countOptional = (content?: OutputResultContent[]) => {
      if (guards.hasToolCall(content)) {
        return 0;
      }
      assertType<Equal<typeof content, OutputResultContent[] | undefined>>();
      return content?.length;
    };

    expect(countText([text])).toBe(1);
    expect(countText([text, toolCall])).toBe(0);
    expect(countOptional([text])).toBe(1);
    expect(countOptional()).toBeUndefined();
  });
});
