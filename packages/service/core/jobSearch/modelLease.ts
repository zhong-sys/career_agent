import { LeaseCache, isRedisLeaseError } from '@fastgpt/dal/redis/caches/lease';
import { UserError } from '@fastgpt/global/common/error/utils';
const lease = new LeaseCache();

/** 搜索与 RAG 共用单并发模型额度，复用现有可续租 Redis Lease，取消/租约丢失传播到下游。 */
export async function withJobModelLease<T>({
  signal,
  fn
}: {
  signal: AbortSignal;
  fn: (signal: AbortSignal) => Promise<T>;
}): Promise<T> {
  try {
    return await lease.withConcurrency({
      key: 'job-search:local-model',
      label: 'job-search-local-model',
      ttlMs: 30000,
      renewIntervalMs: 10000,
      concurrency: 1,
      waitTimeoutMs: 15000,
      signal,
      fn: async (context) => {
        const result = await fn(context.signal);
        context.assertValid();
        return result;
      }
    });
  } catch (error) {
    if (isRedisLeaseError(error))
      throw new UserError('本地模型任务繁忙或执行额度已失效，请稍后重试');
    throw error;
  }
}
