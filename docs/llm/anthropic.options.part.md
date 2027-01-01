| Option          | Type    | Default           | Description                                                                      |
| --------------- | ------- | ----------------- | -------------------------------------------------------------------------------- |
| anthropicApiKey | string  | undefined         | API key for Anthropic. Optionally can be set using process.env.ANTHROPIC_API_KEY |
| model           | string  | —                 | The model to use. Must be specified when using `anthropic.chat.v1`.              |
| temperature     | number  | undefined         | Maps to temperature. See Anthropic Docs                                          |
| maxTokens       | number  | 4096              | Maps to max_tokens. Raised to 65536 when unset on the escalated effort path (Opus 4.7 / 4.8 high). See the effort note below. |
| effort          | string  | undefined         | Maps to reasoning effort / thinking. See the effort note below.                  |
| topP            | number  | undefined         | Maps to top_p. See Anthropic Docs                                                |
| topK            | number  | undefined         | Maps to top_k. See Anthropic Docs                                                |
| stopSequences   | array   | undefined         | Maps to stop_sequences. See Anthropic Docs                                       |
| stream          | boolean | undefined         | Note: Not supported yet.                                                         |
| metadata        | object  | undefined         | Maps to metadata. See Anthropic Docs                                             |
| serviceTier     | string  | undefined         | Maps to service_tier. See Anthropic Docs                                         |

> [!NOTE]
> **Sampling parameter restrictions:** `claude-opus-4-7`, `claude-opus-4-8`, `claude-opus-5`, `claude-opus-5-5`, `claude-opus-5-6`, `claude-sonnet-5`, `claude-sonnet-5-5`, `claude-sonnet-5-6`, `claude-haiku-5-5`, `claude-fable-5`, `claude-fable-5-1`, and `claude-fable-5-2` reject requests that include `temperature`, `topP`, or `topK` — llm-exe silently drops these for those models. For other Claude 4.x models, `topP` is silently dropped when `temperature` is also set, because the Anthropic API does not allow both simultaneously.
>
> **`effort`:** Accepts `minimal`/`low`/`medium`/`high` (silently ignored on models that do not support reasoning, e.g. Claude 3.x). For the adaptive generation (Opus 4.6 / 4.7 / 4.8 / 5 / 5.5 / 5.6, Sonnet 4.6 / 5 / 5.5 / 5.6, Haiku 5.5, Fable 5 / 5.1 / 5.2) it sets `output_config.effort` and adaptive `thinking`; `high` escalates to `xhigh` on Opus 4.7 / 4.8, and in that escalated case, if you do not pass `maxTokens`, its default is raised from 4096 to 65536 so adaptive thinking is not truncated (an explicit `maxTokens` is always honored). For the 4.5 generation it sets extended-thinking `budget_tokens` and raises `max_tokens` above the budget.
>
> **How `effort` maps per model:** On the adaptive-thinking models (Opus 4.6 / 4.7 / 4.8 / 5 / 5.5 / 5.6, Sonnet 4.6 / 5 / 5.5 / 5.6, Haiku 5.5, Fable 5 / 5.1 / 5.2) llm-exe sends `thinking: { type: "adaptive" }` and maps `minimal`/`low` to `low`, `medium` to `medium`, and `high` to `high` (except Opus 4.7 / 4.8, where `high` escalates to `xhigh` as described above; Opus 5 is deliberately not escalated, since Anthropic recommends starting at `high` there, and neither are Opus 5.5 and 5.6). On the 4.5 generation (`claude-opus-4-5`, `claude-sonnet-4-5`, `claude-haiku-4-5`) it instead sends an explicit thinking budget of 1024 / 4096 / 10240 / 32768 tokens for `minimal` / `low` / `medium` / `high`, raising `maxTokens` above that budget when needed, since Anthropic counts thinking tokens against `max_tokens`. On any other model `effort` is ignored.
>
> **Default effort:** if you don't set `effort`, llm-exe sends none and the model uses its own default. That is `medium` on Opus 5.5 / 5.6, Sonnet 5.6, and Haiku 5.5, and `high` on the other models that support effort. Sonnet 5.6 therefore runs one level lower than Sonnet 5.5 when `effort` is unset, so its output may differ. Set `effort: "high"` to keep the previous level. See Anthropic's [effort docs](https://platform.claude.com/docs/en/build-with-claude/effort#default-effort-level) and [Sonnet 5.6 migration guide](https://platform.claude.com/docs/en/models/sonnet-5-6/migration-guide).
>
> **Thinking is always on for Opus 5.5 / 5.6 and Sonnet 5.6**, even when `effort` is unset, and thinking tokens count toward `maxTokens`. llm-exe's default of 4096 can run out before the model finishes its answer, so raise `maxTokens` for longer tasks.
>
> **Timeout on the escalated path:** the raised 65536 ceiling lets an `xhigh` run generate for much longer, and llm-exe does not stream, so the whole response must complete within `timeout` (default 30000ms). A long generation can exceed it, and a timeout aborts the request without retrying. The provider may already have started generating and can still bill for it. Raise `timeout` when using `effort: "high"` on Opus 4.7 / 4.8.
>
> Because `effort` enables thinking, and Anthropic disallows sampling parameters while thinking is active, llm-exe drops `temperature` and `topK`, and drops `topP` unless it is `>= 0.95`, whenever `effort` enables thinking — so the request stays valid.
>
> A forced `tool_choice` (`functionCall: "any"` or a named tool) is incompatible with **extended** thinking (the 4.5 `enabled` path); llm-exe throws a clear error rather than send a request the API rejects. Compatible models allow forced tool use with adaptive thinking, but Opus 5.5/5.6, Sonnet 5.5/5.6, Fable 5.1/5.2 and Mythos 5.1/5.2 reject forced tool use regardless of thinking. Use `functionCall: "auto"` and ask for the tool in the prompt instead.
>
> **Assistant prefills:** the 4.6+/5 generation (`claude-opus-4-6`, `claude-opus-4-7`, `claude-opus-4-8`, `claude-opus-5`, `claude-opus-5-5`, `claude-opus-5-6`, `claude-sonnet-4-6`, `claude-sonnet-5`, `claude-sonnet-5-5`, `claude-sonnet-5-6`, `claude-haiku-5-5`, `claude-fable-5`, `claude-fable-5-1`, `claude-fable-5-2`) rejects a prompt whose **last** message has the `assistant` role. If you end a prompt that way on one of these models, llm-exe logs a `console.warn` and still sends the request, which the Anthropic API answers with a 400 — drop the trailing assistant message, or use `claude-haiku-4-5`, which still supports prefills.

> [!WARNING]
> **Opus 5.6 requires 30-day data retention**, unless your organization is eligible to use it with zero data retention (ZDR). Opus 5.5 has no such requirement, so check this before you switch. On the Claude API, a request that doesn't meet the requirement returns a 400. The requirement also applies on cloud platforms, including Amazon Bedrock, where you might need to turn on data retention. See Anthropic's [Opus 5.6 migration guide](https://platform.claude.com/docs/en/models/opus-5-6/migration-guide).

Anthropic Docs: [link](https://docs.anthropic.com/en/api/messages)
