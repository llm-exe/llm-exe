# llm-exe examples

Runnable examples of common llm-exe patterns. Each `*.ts` file exports a function, and most have a matching `*.test.ts` that calls it. Some of these files also feed the code samples on [llm-exe.com](https://llm-exe.com).

The examples import `llm-exe` from the parent directory (`"llm-exe": ".."` in `examples/package.json`). That resolves to the built package in `dist/`, not to `src/`, so rebuild after changing the source or the examples run the old build.

## API keys

Most examples call real providers, so they need API keys. Create a `.env` file in the **repository root** (not in `examples/`). The npm scripts load it with `eval $(cat .env)`, so write one `KEY=value` per line with no `export`, no quotes, no spaces, and no `#` comments. A comment line anywhere in the file makes the script run nothing and still exit with success:

```bash
OPENAI_API_KEY=sk-...
ANTHROPIC_API_KEY=sk-ant-...
```

| Variable | Needed by |
| --- | --- |
| `OPENAI_API_KEY` | Most examples (`openai.gpt-6-luna`, `openai.chat.v1`) |
| `ANTHROPIC_API_KEY` | Examples using `anthropic.*` models |
| `XAI_API_KEY` | Examples using `xai.*` models |

`.env` is gitignored. Never commit real keys.

## Running examples

From the repository root:

```bash
npm install
npm run build:package          # the examples import the built dist/, not src/
(cd examples && npm install)   # links llm-exe into examples/node_modules

# Run every example test (calls real providers, so it costs tokens)
npm run test-examples

# Run a single example test (examples/helloWorld.test.ts)
npm run test-one

# Run the self-refinement chain script (examples/chains/self-refinement/usage.ts)
npm run run-one
```

Skip the build or the `examples/` install and every example fails with `Cannot find module 'llm-exe'`.

To run a different test file, pass its path to Jest with the examples config:

```bash
eval $(cat .env) npx jest --config jest.config.examples.ts examples/intentBot.test.ts
```

## Running offline with the mock provider

`openai.chat-mock.v1` makes no network call and needs no API key. Pass `mockResponse` to choose the exact text it returns, so typed parsers like `json`, `number` and `listToArray` work:

```ts
import { useLlm, createChatPrompt, createParser, createLlmExecutor } from "llm-exe";

const llm = useLlm("openai.chat-mock.v1", {
  model: "mock",
  mockResponse: '{ "intent": "refund" }',
});

const executor = createLlmExecutor({
  llm,
  prompt: createChatPrompt<{ input: string }>("Classify: {{input}}"),
  parser: createParser("json"),
});

const result = await executor.execute({ input: "I want my money back" });
// { intent: "refund" }
```

Without `mockResponse`, the mock returns `Hello world from LLM! The input was <messages JSON>`, which only the `string` parser handles reliably.

To try an example offline, swap its `useLlm("openai.gpt-6-luna")` call for the mock as shown above.
