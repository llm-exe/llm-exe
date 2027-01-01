import { assertResponseShape } from "./_utils/assertResponseShape";
import { getChatCompletionRefusal } from "./_utils/getChatCompletionRefusal";
import { getChatCompletionUsage } from "./_utils/getChatCompletionUsage";
import {
  XAiResponse,
  OutputOpenAIChatChoice,
  OutputResultContent,
  Config,
} from "@/types";
import { formatOptions } from "./_util";
import { parseToolArguments } from "./_utils/parseToolArguments";

function formatResult(result: OutputOpenAIChatChoice): OutputResultContent[] {
  const out: OutputResultContent[] = [];

  if (typeof result?.message?.content === "string") {
    out.push({
      type: "text",
      text: result.message.content,
    });
  }

  if (result?.message?.tool_calls) {
    for (const call of result.message.tool_calls) {
      // Skip malformed entries (null, or no `function`) and keep the valid ones.
      if (!call?.function) continue;
      out.push({
        functionId: call.id,
        type: "function_use",
        name: call.function.name,
        input: parseToolArguments(call.function.arguments),
      });
    }
  }

  return out;
}

export function OutputXAIChat(result: XAiResponse, _config?: Config<any>) {
  assertResponseShape(
    Array.isArray(result?.choices) && result.choices.length > 0,
    result,
    {
      operation: "OutputXAIChat",
      provider: _config?.provider ?? "xai.chat",
      expected: "a non-empty choices array",
    }
  );

  const id = result.id;
  const name =
    result.model || _config?.options.model?.default || "xai.unknown";
  const created = result.created;

  const [_content, ..._options] = result.choices;

  const stopReason = _content?.finish_reason;
  const content = formatResult(_content);
  const options = formatOptions(_options, formatResult);

  const usage = getChatCompletionUsage(result?.usage);

  return {
    id,
    name,
    created,
    usage,
    stopReason,
    content,
    options,
    ...getChatCompletionRefusal(_content),
  };
}
