import {
  BaseLlm,
  PromptInput,
  ParserOutput,
  CoreExecutorExecuteOptions,
  ExecutorWithLlmOptions,
  ExecutorExecutionMetadata,
  ExecutionContext,
  LlmExecutorHooks,
  LlmExecutorExecuteOptions,
  BaseLlmCall,
  OutputResult,
} from "@/types";
import { BaseParser, CustomParser, JsonParser, StringParser } from "@/parser";
import { BasePrompt } from "@/prompt";
import { BaseState } from "@/state";
import { BaseExecutor } from "./_base";
import { isPromise } from "@/utils/modules/isPromise";
import { isFunctionCall } from "@/utils/guards";
import { LlmExeError } from "@/errors";
import { attachResponseContext } from "./_responseContext";

/**
 * Core Executor With LLM
 */
export class LlmExecutor<
  Llm extends BaseLlm<any>,
  Prompt extends BasePrompt<Record<string, any>>,
  Parser extends BaseParser<any, any> = StringParser,
  State extends BaseState = BaseState,
> extends BaseExecutor<
  PromptInput<Prompt>,
  ParserOutput<Parser>,
  LlmExecutorHooks,
  BaseLlmCall,
  ReturnType<Prompt["format"]>
> {
  public llm;
  public prompt;
  public promptFn: any;
  public parser;

  constructor(
    llmConfiguration: ExecutorWithLlmOptions<Llm, Prompt, Parser, State>,
    options?: CoreExecutorExecuteOptions<
      PromptInput<Prompt>,
      ParserOutput<Parser>,
      BaseLlmCall,
      ReturnType<Prompt["format"]>,
      LlmExecutorHooks
    >
  ) {
    super(
      llmConfiguration.name || "anonymous-llm-executor",
      "llm-executor",
      options
    );

    this.llm = llmConfiguration.llm;
    this.parser = llmConfiguration?.parser || new StringParser();

    if (typeof llmConfiguration.prompt === "function") {
      this.prompt = undefined;
      this.promptFn = llmConfiguration.prompt;
    } else {
      this.prompt = llmConfiguration.prompt;
      this.promptFn = null;
    }
  }

  /**
   * Runs the executor against the configured LLM and prompt.
   *
   * `null` and `undefined` are rejected with `LlmExeError`
   * (`executor.invalid_input`) from `getHandlerInput`, so hooks fire: the declared
   * input type requires an object, and silently coercing missing input hides a
   * clear contract violation. Use `{}` for prompts that declare no template
   * variables. See issue #410.
   */
  async execute(
    _input: PromptInput<Prompt>,
    _options?: LlmExecutorExecuteOptions
  ): Promise<ParserOutput<Parser>> {
    if (this?.parser instanceof JsonParser && this.parser.schema) {
      // Copy rather than mutate: callers may share one options object
      // across executors (see #975).
      _options = { ..._options, jsonSchema: this.parser.schema };
    }
    return super.execute(_input, _options);
  }

  async handler(
    // Receives the formatted prompt from getHandlerInput, not the raw input.
    _input: ReturnType<Prompt["format"]>,
    _options?: LlmExecutorExecuteOptions,
    _context?: ExecutionContext<PromptInput<Prompt>, ParserOutput<Parser>>
  ) {
    const call = await this.llm.call(_input, _options, _context);
    return call;
  }

  async getHandlerInput(_input: PromptInput<Prompt>): Promise<any> {
    this.assertInputIsDefined(_input);
    if (this.prompt) {
      if (isPromise(this.prompt.formatAsync)) {
        return await this.prompt.formatAsync(_input);
      } else {
        return this.prompt.format(_input);
      }
    }

    if (this.promptFn) {
      const prompt = this.promptFn(_input);
      if (isPromise(prompt.formatAsync)) {
        return await prompt.formatAsync(_input);
      } else {
        return prompt.format(_input);
      }
    }
    throw new LlmExeError("Missing prompt", {
      code: "executor.missing_prompt",
      context: {
        operation: "LlmExecutor.getHandlerInput",
        executorName: this.name,
        executorType: this.type,
        traceId: this.getTraceId() ?? undefined,
        resolution:
          "Provide a prompt (or prompt factory) when constructing the LLM executor.",
      },
    });
  }

  getHandlerOutput(
    out: BaseLlmCall,
    _metadata: ExecutorExecutionMetadata<
      PromptInput<Prompt>,
      ParserOutput<Parser>
    >,
    _options?: LlmExecutorExecuteOptions,
    _context?: ExecutionContext<PromptInput<Prompt>, ParserOutput<Parser>>
  ): ParserOutput<Parser> {
    // depending on out parser type, and result obj (out)
    // we should use different methods here
    // The executor is the polymorphic dispatcher. Text parsers receive
    // getResultText(), while function-call parsers receive getResult().
    const parse = (
      this.parser as BaseParser<ParserOutput<Parser>, string | OutputResult>
    ).parse.bind(this.parser);
    // Pass the full ExecutionContext to the parser when available; otherwise
    // fall back to the execution metadata for back-compat.
    const parserArg = _context ?? _metadata;
    try {
      if (this.parser.target === "function_call") {
        const outToStr = out.getResult();
        return parse(outToStr, parserArg);
      } else {
        const outToStr = out.getResultText();
        if (outToStr === "") {
          this.assertNoUnhandledToolCall(out);
        }
        return parse(outToStr, parserArg);
      }
    } catch (error) {
      // We have a completed response here, so parser failures can carry the
      // usage and stop reason the standalone parser never sees.
      throw attachResponseContext(error, out);
    }
  }

  /**
   * Text parsers only see the response text, so a tool call without text would
   * reach them as "" and the call would be lost (issue #1077).
   *
   * Custom parsers are exempt: they receive the ExecutionContext and can read
   * the tool call from `execution.handlerOutput`.
   */
  private assertNoUnhandledToolCall(out: BaseLlmCall): void {
    if (this.parser instanceof CustomParser) return;

    const toolCalls = out.getResult().content.filter(isFunctionCall);
    if (toolCalls.length === 0) return;

    const names = toolCalls.map((call) => call.name).join(", ");
    throw new LlmExeError(
      `[llm-exe] Executor "${this.name}" received a tool call (${names}), ` +
        `which the "${this.parser.name}" parser cannot represent. ` +
        `Use createLlmFunctionExecutor to handle tool calls.`,
      {
        code: "parser.parse_failed",
        context: {
          operation: "LlmExecutor.getHandlerOutput",
          parser: this.parser.name,
          reason: "unhandled_tool_call",
          functionName: names,
          resolution:
            "Use createLlmFunctionExecutor instead of createLlmExecutor when passing functions.",
        },
      }
    );
  }

  metadata() {
    return {
      llm: this.llm.getMetadata(),
    };
  }
  getTraceId() {
    if (this.traceId) {
      return this.traceId;
    }
    return this.llm.getTraceId();
  }
}
