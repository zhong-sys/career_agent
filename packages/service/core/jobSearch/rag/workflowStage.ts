import { createHmac, timingSafeEqual } from 'node:crypto';
import { z } from 'zod';
import { serviceEnv } from '../../../env';
import { UserError } from '@fastgpt/global/common/error/utils';
import {
  AskJobKnowledgeInputSchema,
  AskJobKnowledgeResultSchema
} from '@fastgpt/global/core/jobSearch/rag/type';
import { jobKnowledgeCache, type JobKnowledgeActor } from '@fastgpt/dal/redis/caches/jobKnowledge';
import {
  planJobKnowledge,
  retrieveJobKnowledge,
  answerJobKnowledge,
  type JobRagContext
} from './pipeline';

const StateSchema = z.object({
  version: z.literal(1),
  phase: z.enum(['planned', 'retrieved']),
  actor: z.object({ teamId: z.string(), tmbId: z.string() }),
  expiresAt: z.number(),
  input: AskJobKnowledgeInputSchema,
  base: AskJobKnowledgeResultSchema,
  evidenceIds: z.array(z.string()).max(4)
});
const stageSchema = z.enum(['plan', 'retrieve', 'answer']);
export const JobWorkflowParamsSchema = z.object({
  stage: stageSchema,
  knowledgeId: z.string().optional(),
  question: z.string().optional(),
  state: z.string().max(64000).optional()
});
export type JobWorkflowParams = z.infer<typeof JobWorkflowParamsSchema>;

/** 阶段签名与执行人绑定；节点不能用客户端编辑的分数、引用或岗位正文冒充上一步结果。 */
function sealState({
  context,
  actor,
  phase
}: {
  context: JobRagContext;
  actor: JobKnowledgeActor;
  phase: 'planned' | 'retrieved';
}) {
  const payload = Buffer.from(
    JSON.stringify(
      StateSchema.parse({
        version: 1,
        phase,
        actor,
        expiresAt: Date.now() + 5 * 60000,
        input: context.input,
        base: context.base,
        evidenceIds: context.evidence.map((chunk) => chunk.id)
      })
    )
  ).toString('base64url');
  const signature = createHmac('sha256', serviceEnv.INVOKE_TOKEN_SECRET)
    .update(`job-workflow:v1:${payload}`)
    .digest('base64url');
  return `${payload}.${signature}`;
}

/** 每次进入阶段均重新读取本人知识快照，签名状态不含向量或可替换的岗位事实。 */
async function restoreState({
  state,
  actor,
  phase
}: {
  state: string;
  actor: JobKnowledgeActor;
  phase: 'planned' | 'retrieved';
}): Promise<JobRagContext> {
  try {
    const [payload, signature, ...extra] = state.split('.');
    const expected = createHmac('sha256', serviceEnv.INVOKE_TOKEN_SECRET)
      .update(`job-workflow:v1:${payload}`)
      .digest();
    const actual = Buffer.from(signature ?? '', 'base64url');
    if (extra.length || actual.length !== expected.length || !timingSafeEqual(actual, expected))
      throw new Error('signature');
    const data = StateSchema.parse(JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')));
    if (
      data.phase !== phase ||
      data.expiresAt <= Date.now() ||
      data.actor.teamId !== actor.teamId ||
      data.actor.tmbId !== actor.tmbId ||
      data.input.knowledgeId !== data.base.knowledge.id
    )
      throw new Error('scope');
    const entry = await jobKnowledgeCache.get({ actor, id: data.input.knowledgeId });
    if (!entry) throw new Error('snapshot');
    const evidence = data.evidenceIds.map((id) => {
      const chunk = entry.chunks.find((chunk) => chunk.id === id);
      if (!chunk) throw new Error('chunk');
      return { ...chunk, text: chunk.text.slice(0, 400) };
    });
    return { entry, input: data.input, base: data.base, evidence };
  } catch {
    throw new UserError('工作流阶段凭据无效、已过期或不属于当前用户，请从规划节点重新运行');
  }
}

/** 三个可连接的原生节点阶段；权限始终来自运行身份，不接受节点内提供 teamId/tmbId。 */
export async function executeJobWorkflowStage({
  actor,
  params,
  signal
}: {
  actor: JobKnowledgeActor;
  params: JobWorkflowParams;
  signal: AbortSignal;
}) {
  signal.throwIfAborted();
  params = JobWorkflowParamsSchema.parse(params);
  if (params.stage === 'plan') {
    const input = AskJobKnowledgeInputSchema.parse({
      knowledgeId: params.knowledgeId,
      question: params.question
    });
    const context = await planJobKnowledge({ actor, input, signal });
    return {
      state: sealState({ context, actor, phase: 'planned' }),
      status: context.base.status,
      answer: '',
      result: undefined
    };
  }
  const context = await restoreState({
    actor,
    state: params.state ?? '',
    phase: params.stage === 'retrieve' ? 'planned' : 'retrieved'
  });
  signal.throwIfAborted();
  if (params.stage === 'retrieve') {
    await retrieveJobKnowledge({ context, signal });
    // 向量保存在原快照的受限状态区；节点连线只传签名凭据，避免大向量进入工作流日志。
    await jobKnowledgeCache.update({
      actor,
      id: context.entry.id,
      state: {
        vectors: context.entry.vectors,
        embeddingModel: context.entry.embeddingModel,
        turns: context.entry.turns
      }
    });
    return {
      state: sealState({ context, actor, phase: 'retrieved' }),
      status: context.base.status,
      answer: '',
      result: undefined
    };
  }
  const result = await answerJobKnowledge({ actor, context, signal });
  const answer = [
    result.answer,
    ...result.points.flatMap((point) =>
      point.citations.map(
        (citation) =>
          `> ${citation.quote}\n\n[${citation.title} · ${citation.company}](${citation.url})`
      )
    )
  ].join('\n\n');
  return { state: '', status: result.status, answer, result };
}
