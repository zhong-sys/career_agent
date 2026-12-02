import { beforeEach, afterEach, describe, expect, it, vi } from 'vitest';
import { createJobSearchPlan } from '@/service/core/jobSearch/planner';

vi.mock('@fastgpt/service/env', async (importOriginal) => ({
  ...(await importOriginal()),
  serviceEnv: {
    JOB_SEARCH_MODEL_BASE_URL: 'http://127.0.0.1:1235/v1',
    JOB_SEARCH_MODEL_NAME: 'local-model'
  }
}));
beforeEach(() => vi.unstubAllGlobals());
afterEach(() => vi.unstubAllGlobals());
describe('local model search planning', () => {
  it('actually calls local inference and constrains output to keywords only', async () => {
    const fetcher = vi.fn().mockResolvedValue(
      Response.json({
        choices: [{ message: { content: JSON.stringify({ keywords: ['智能体', '大模型应用'] }) } }]
      })
    );
    vi.stubGlobal('fetch', fetcher);
    const input = { city: '苏州', keyword: 'agent', employmentType: 'all' as const };
    const result = await createJobSearchPlan(input, new AbortController().signal);
    expect(result).toMatchObject({ origin: 'model', keywords: ['agent', '智能体', '大模型应用'] });
    expect(input.city).toBe('苏州');
    const body = JSON.parse(fetcher.mock.calls[0][1].body);
    expect(body.model).toBe('local-model');
    expect(body.response_format.json_schema.name).toBe('job_search_plan');
    expect(body.response_format.json_schema.schema.properties).not.toHaveProperty('jobs');
  });
  it('reuses a previous plan for pagination without a new model call', async () => {
    const fetcher = vi.fn();
    vi.stubGlobal('fetch', fetcher);
    const result = await createJobSearchPlan(
      { city: '苏州', keyword: 'agent', page: 2, searchKeywords: ['Agent', '智能体'] },
      new AbortController().signal
    );
    expect(result.origin).toBe('reused');
    expect(fetcher).not.toHaveBeenCalled();
  });
  it('reports rule fallback when a model returns invalid planning data', async () => {
    vi.stubGlobal(
      'fetch',
      vi
        .fn()
        .mockResolvedValue(
          Response.json({ choices: [{ message: { content: '{"jobs":["invented"]}' } }] })
        )
    );
    const result = await createJobSearchPlan(
      { city: '苏州', keyword: 'agent' },
      new AbortController().signal
    );
    expect(result).toMatchObject({ origin: 'rules', keywords: ['agent', '智能体', '大模型应用'] });
  });
});
