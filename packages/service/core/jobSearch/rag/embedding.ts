import { z } from 'zod';
import { serviceEnv as appEnv } from '../../../env';
import { JobEmbeddingVectorSchema } from '@fastgpt/global/core/jobSearch/rag/type';
const EmbeddingResponseSchema = z.object({
  data: z
    .array(
      z.object({
        index: z.number().int().nonnegative(),
        embedding: JobEmbeddingVectorSchema
      })
    )
    .max(16)
});

/** 调用现有本机 Embedding；校验条数、顺序、维度和非零性，不使用伪向量补失败数据。 */
export async function embedJobTexts({
  texts,
  kind,
  signal
}: {
  texts: string[];
  kind: 'query' | 'document';
  signal: AbortSignal;
}): Promise<number[][]> {
  if (!appEnv.JOB_SEARCH_MODEL_BASE_URL || !appEnv.JOB_SEARCH_EMBEDDING_MODEL)
    throw new Error('JOB_EMBEDDING_NOT_CONFIGURED');
  const vectors: number[][] = [];
  for (let offset = 0; offset < texts.length; offset += 16) {
    signal.throwIfAborted();
    const batch = texts.slice(offset, offset + 16);
    const prefix =
      appEnv.JOB_SEARCH_EMBEDDING_PREFIX === 'none'
        ? ''
        : kind === 'query'
          ? 'search_query: '
          : 'search_document: ';
    const response = await fetch(
      `${appEnv.JOB_SEARCH_MODEL_BASE_URL.replace(/\/$/, '')}/embeddings`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        redirect: 'error',
        signal: AbortSignal.any([signal, AbortSignal.timeout(30000)]),
        body: JSON.stringify({
          model: appEnv.JOB_SEARCH_EMBEDDING_MODEL,
          input: batch.map((text) => prefix + text)
        })
      }
    );
    if (!response.ok) {
      await response.body?.cancel();
      throw new Error('JOB_EMBEDDING_HTTP_ERROR');
    }
    const data = EmbeddingResponseSchema.parse(await response.json()).data.sort(
      (a, b) => a.index - b.index
    );
    if (
      data.length !== batch.length ||
      data.some(
        (item, index) => item.index !== index || !item.embedding.some((value) => value !== 0)
      )
    )
      throw new Error('JOB_EMBEDDING_INVALID');
    vectors.push(...data.map((item) => item.embedding));
  }
  if (vectors.some((vector) => vector.length !== vectors[0].length))
    throw new Error('JOB_EMBEDDING_DIMENSION');
  return vectors;
}
