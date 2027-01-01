import { OpenAiEmbeddingApiResponseOutput } from "@/types";
import { deepClone } from "@/utils/modules/deepClone";
import { BaseEmbeddingOutput } from "@/embedding/output/BaseEmbeddingOutput";
import { assertResponseShape } from "@/llm/output/_utils/assertResponseShape";

export function OpenAiEmbedding(
  result: OpenAiEmbeddingApiResponseOutput,
  config: { model?: string }
) {
  assertResponseShape(
    Array.isArray(result?.data) &&
      result.data.length > 0 &&
      result.data.every((item) => item?.embedding),
    result,
    {
      operation: "OpenAiEmbedding",
      provider: "openai.embedding",
      expected: "a data array with embeddings",
      code: "embedding.invalid_response_shape",
    }
  );

  const __result = deepClone(result);
  const model = __result.model || config.model || "openai.unknown";
  const created = new Date().getTime();

  const embedding = result.data.map((a) => a.embedding);

  const usage = {
    output_tokens: 0,
    input_tokens: result?.usage?.prompt_tokens,
    total_tokens: result?.usage?.total_tokens,
  };

  return BaseEmbeddingOutput({
    model,
    created,
    usage,
    embedding,
  });
}
