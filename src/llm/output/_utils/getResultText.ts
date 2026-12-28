import { OutputResult } from "@/types";
import { isOutputResultContentText } from "@/utils/guards";

export function getResultText(result: OutputResult, index?: number): string {
  // options holds only the alternates: choice N lives at options[N - 1].
  const content =
    typeof index === "number" && index > 0
      ? result?.options?.[index - 1]
      : result?.content;

  if (!Array.isArray(content)) return "";

  return content
    .filter(isOutputResultContentText)
    .map((block) => block.text)
    .join("");
}
