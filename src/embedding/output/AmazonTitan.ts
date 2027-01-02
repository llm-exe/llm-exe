import { AmazonTitanEmbeddingApiResponseOutput } from "@/types";
import { BaseEmbeddingOutput } from "@/embedding/output/BaseEmbeddingOutput";
import { deepClone } from "@/utils/modules/deepClone";
import { assertResponseShape } from "@/llm/output/_utils/assertResponseShape";

export function AmazonTitanEmbedding(
  result: AmazonTitanEmbeddingApiResponseOutput,
  config: { model?: string }
) {
  assertResponseShape(Array.isArray(result?.embedding), result, {
    operation: "AmazonTitanEmbedding",
    provider: "amazon.embedding",
    expected: "an embedding array",
    code: "embedding.invalid_response_shape",
  });

  const __result = deepClone(result);
  const model = config.model || "amazon.unknown";
  const created = new Date().getTime();
  const embedding = [__result.embedding];

  const usage = {
    output_tokens: 0,
    input_tokens: __result.inputTextTokenCount,
    total_tokens: __result.inputTextTokenCount,
  };
  return BaseEmbeddingOutput({
    model,
    created,
    usage,
    embedding,
  });
}
