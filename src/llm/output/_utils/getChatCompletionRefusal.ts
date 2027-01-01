import { OutputOpenAIChatChoice, OutputResult } from "@/types";

/** The refusal text of an OpenAI-compatible choice, or no field without one. */
export function getChatCompletionRefusal(
  choice: OutputOpenAIChatChoice
): Pick<OutputResult, "refusal"> {
  const refusal = choice?.message?.refusal;
  return typeof refusal === "string" && refusal ? { refusal } : {};
}
