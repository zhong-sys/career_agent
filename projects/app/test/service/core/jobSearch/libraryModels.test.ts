import { beforeEach, expect, it, vi } from 'vitest';
import { jobLibraryModels } from '@/service/core/jobSearch/library/models';
import { createModel } from '@fastgpt/service/core/ai/model/service';
const state = vi.hoisted(() => ({ models: [] as any[] }));
vi.mock('@fastgpt/service/env', () => ({
  serviceEnv: {
    JOB_SEARCH_MODEL_BASE_URL: 'http://127.0.0.1:1235/v1',
    JOB_SEARCH_MODEL_NAME: 'local-chat',
    JOB_SEARCH_EMBEDDING_MODEL: 'local-embed'
  }
}));
vi.mock('@fastgpt/service/core/ai/model/catalog/service', () => ({
  getTeamModelHandle: async () => ({ getSystemModels: () => state.models })
}));
vi.mock('@fastgpt/service/core/ai/model/service', () => ({ createModel: vi.fn() }));
vi.mock('@fastgpt/dal/redis/caches/lease', () => ({
  LeaseCache: class {
    withConcurrency({ fn }: any) {
      return fn({ assertValid() {} });
    }
  }
}));
const actor = { teamId: 'team', tmbId: 'member', isRoot: true };
beforeEach(() => {
  vi.resetAllMocks();
  state.models = [];
  vi.mocked(createModel).mockImplementation(async ({ modelData }: any) => {
    state.models.push({ ...modelData, modelId: `id-${modelData.type}` });
    return {} as any;
  });
});
it('status reads do not mutate the native catalog', async () => {
  expect(await jobLibraryModels({ actor })).toMatchObject({ ready: false, canInitialize: true });
  expect(createModel).not.toHaveBeenCalled();
});
it('only a trusted root actor can initialize local models', async () => {
  await expect(
    jobLibraryModels({ actor: { ...actor, isRoot: false }, initialize: true })
  ).rejects.toThrow('仅系统管理员');
  expect(createModel).not.toHaveBeenCalled();
});
it('registers both full endpoints and is idempotent without modifying defaults', async () => {
  expect(await jobLibraryModels({ actor, initialize: true })).toMatchObject({
    ready: true,
    agentModelId: 'id-llm',
    vectorModelId: 'id-embedding'
  });
  expect(state.models.map((model) => model.requestUrl)).toEqual([
    'http://127.0.0.1:1235/v1/chat/completions',
    'http://127.0.0.1:1235/v1/embeddings'
  ]);
  await jobLibraryModels({ actor, initialize: true });
  expect(createModel).toHaveBeenCalledTimes(2);
});
it('refuses conflicting configurations and never overwrites or re-enables an existing model', async () => {
  state.models = [
    {
      model: 'local-chat',
      type: 'llm',
      requestUrl: 'http://127.0.0.1:9999/v1/chat/completions',
      isActive: true
    }
  ];
  await expect(jobLibraryModels({ actor, initialize: true })).rejects.toThrow(
    '已有同名模型配置不同'
  );
  expect(createModel).not.toHaveBeenCalled();
  state.models[0].requestUrl = 'http://127.0.0.1:1235/v1/chat/completions';
  state.models[0].isActive = false;
  expect((await jobLibraryModels({ actor, initialize: true })).ready).toBe(false);
  expect(createModel).toHaveBeenCalledTimes(1);
});
