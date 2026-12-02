import { serviceEnv } from '@fastgpt/service/env';
import { getTeamModelHandle } from '@fastgpt/service/core/ai/model/catalog/service';
import { createModel } from '@fastgpt/service/core/ai/model/service';
import { CreateModelDataSchema } from '@fastgpt/global/openapi/core/ai/model/api';
import { JobLibrarySetupSchema } from '@fastgpt/global/core/jobSearch/library/type';
import { UserError } from '@fastgpt/global/common/error/utils';
import { LeaseCache } from '@fastgpt/dal/redis/caches/lease';

/** 只登记已配置的本地两个模型；不修改已有实例、默认模型、渠道或模型价格。 */
export async function jobLibraryModels({
  actor,
  initialize = false
}: {
  actor: { teamId: string; tmbId: string; isRoot: boolean };
  initialize?: boolean;
}) {
  if (initialize && !actor.isRoot) throw new UserError('仅系统管理员可登记本地知识库模型');
  const base = serviceEnv.JOB_SEARCH_MODEL_BASE_URL;
  const agentName = serviceEnv.JOB_SEARCH_MODEL_NAME;
  const vectorName = serviceEnv.JOB_SEARCH_EMBEDDING_MODEL;
  if (!base || !agentName || !vectorName)
    throw new UserError('请先配置现有本地模型与 Embedding 模型');
  const endpoint = new URL(base);
  if (!['127.0.0.1', 'localhost', '[::1]'].includes(endpoint.hostname))
    throw new UserError('此初始化仅支持本机模型地址');
  const specs = [
    CreateModelDataSchema.parse({
      model: agentName,
      name: '求职助手本地 Qwen',
      provider: 'Other',
      scope: 'system',
      type: 'llm',
      isActive: true,
      requestUrl: `${base.replace(/\/$/, '')}/chat/completions`,
      config: { maxContext: 4096, maxResponse: 1024, quoteMaxToken: 1800, maxTemperature: 1 }
    }),
    CreateModelDataSchema.parse({
      model: vectorName,
      name: '求职助手本地 Embedding',
      provider: 'Other',
      scope: 'system',
      type: 'embedding',
      isActive: true,
      requestUrl: `${base.replace(/\/$/, '')}/embeddings`,
      config: { defaultToken: 512, maxToken: 512, weight: 1, batchSize: 4 }
    })
  ];
  const inspect = async () => {
    const handle = await getTeamModelHandle({ teamId: actor.teamId });
    const models = specs.map((spec) =>
      handle.getSystemModels().find((model) => model.model === spec.model)
    );
    models.forEach((model, index) => {
      if (
        model &&
        (model.type !== specs[index].type || model.requestUrl !== specs[index].requestUrl)
      )
        throw new UserError('已有同名模型配置不同，请在模型管理中核对；未覆盖现有配置');
    });
    return models;
  };
  if (initialize)
    await new LeaseCache().withConcurrency({
      key: 'job-library:local-model-registration',
      label: 'job-library-local-models',
      concurrency: 1,
      ttlMs: 30000,
      renewIntervalMs: 10000,
      waitTimeoutMs: 10000,
      fn: async (context) => {
        const models = await inspect();
        for (let index = 0; index < specs.length; index++) {
          context.assertValid();
          if (!models[index])
            await createModel({
              modelData: specs[index],
              channelType: 'system',
              tmbId: actor.tmbId,
              teamId: actor.teamId
            });
        }
      }
    });
  const models = await inspect();
  return JobLibrarySetupSchema.parse({
    ready: models.every((model) => model?.isActive),
    canInitialize: actor.isRoot,
    agentModelId: models[0]?.modelId,
    vectorModelId: models[1]?.modelId
  });
}
