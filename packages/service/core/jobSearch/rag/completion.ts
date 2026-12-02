import { z } from 'zod';
import { serviceEnv as appEnv } from '../../../env';
const CompletionSchema = z.object({
  choices: z.array(z.object({ message: z.object({ content: z.string().max(16000) }) })).min(1)
});

/** RAG 内的结构化本地模型请求；不接收用户指定模型地址或工具执行代码。 */
export async function completeJobRag<T extends z.ZodType>({
  schema,
  name,
  messages,
  signal,
  timeoutMs,
  maxTokens
}: {
  schema: T;
  name: string;
  messages: { role: 'system' | 'user'; content: string }[];
  signal: AbortSignal;
  timeoutMs: number;
  maxTokens: number;
}): Promise<z.output<T>> {
  if (!appEnv.JOB_SEARCH_MODEL_BASE_URL || !appEnv.JOB_SEARCH_MODEL_NAME)
    throw new Error('JOB_MODEL_NOT_CONFIGURED');
  const response = await fetch(
    `${appEnv.JOB_SEARCH_MODEL_BASE_URL.replace(/\/$/, '')}/chat/completions`,
    {
      method: 'POST',
      redirect: 'error',
      signal: AbortSignal.any([signal, AbortSignal.timeout(timeoutMs)]),
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model: appEnv.JOB_SEARCH_MODEL_NAME,
        temperature: 0.1,
        max_tokens: maxTokens,
        response_format: {
          type: 'json_schema',
          json_schema: { name, strict: true, schema: z.toJSONSchema(schema) }
        },
        messages
      })
    }
  );
  if (!response.ok) {
    await response.body?.cancel();
    throw new Error('JOB_RAG_MODEL_HTTP_ERROR');
  }
  const data = CompletionSchema.parse(await response.json());
  return schema.parse(JSON.parse(data.choices[0].message.content));
}
