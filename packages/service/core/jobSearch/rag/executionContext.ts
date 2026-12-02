import { AsyncLocalStorage } from 'node:async_hooks';
import type { JobKnowledgeActor } from '@fastgpt/dal/redis/caches/jobKnowledge';

const actors = new AsyncLocalStorage<Readonly<JobKnowledgeActor> | undefined>();
/** 只有完成成员鉴权的入口可授予私有快照能力；不从访客可控制的 uid 推断登录身份。 */
export function runWithJobWorkflowActor<T>({
  actor,
  fn
}: {
  actor: JobKnowledgeActor | undefined;
  fn: () => T;
}): T {
  return actors.run(actor ? Object.freeze({ ...actor }) : undefined, fn);
}
/** 节点只读取请求级能力，不接受图内配置或阶段凭据声明的身份。 */
export function getJobWorkflowActor() {
  return actors.getStore();
}
